import { open, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { absolute, count, decode, empty, entries, finalize, finish, object, string, timestamp } from './common.js';
import type { Fields } from './common.js';
import type { ParseResult } from './types.js';

function message(result: ParseResult, row: Fields, sessionId: unknown, directory: unknown, toolCalls: number) {
  const tokens = object(row.tokens);
  if (row.role !== 'assistant' || !tokens) {
    result.stats.ignored++;
    return;
  }
  const cache = object(tokens.cache);
  const cwd = object(row.path)?.cwd;
  const event = finalize({
    provider: 'opencode', sessionId, repoPath: absolute(cwd) ? cwd : directory,
    timestamp: timestamp(object(row.time)?.created, true), model: row.modelID,
    role: null, branch: null, estimatedCostUsd: null, toolCalls,
    inputTokens: count(tokens.input), outputTokens: count(tokens.output),
    reasoningTokens: count(tokens.reasoning), cacheReadTokens: count(cache?.read),
    cacheWriteTokens: count(cache?.write),
  }, result.stats);
  if (event) result.events.push(event);
}

async function database(root: string, result: ParseResult, seen: Set<string>) {
  const files = await entries(root);
  const names = files.filter(file => file.isFile()).map(file => file.name);
  const name = names.includes('opencode.db') ? 'opencode.db'
    : names.filter(n => /^opencode-.*\.db$/.test(n)).sort()[0];
  if (!name) return;
  result.stats.files++;
  const path = join(root, name);
  try {
    // A read-only SQLite connection can still create or modify WAL sidecars.
    // Skipping the database avoids both mutations and stale immutable snapshots.
    const handle = await open(path, 'r');
    const header = Buffer.alloc(20);
    try {
      await handle.read(header);
    } finally {
      await handle.close();
    }
    const wal = header[18] === 2 || header[19] === 2;
    const sidecars = new Set([name + '-wal', name + '-shm', name + '-journal']);
    if (wal || files.some(entry => sidecars.has(entry.name))) {
      result.stats.unreadableFiles++;
      return;
    }
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const sessions = new Map<string, unknown>();
      const tools = new Map<string, number>();
      for (const row of db.prepare('SELECT id, directory FROM session').iterate()) {
        sessions.set(string(row.id), row.directory);
      }
      for (const row of db.prepare('SELECT message_id, data FROM part').iterate()) {
        const id = string(row.message_id);
        if (decode(row.data)?.type === 'tool') tools.set(id, (tools.get(id) ?? 0) + 1);
      }
      for (const row of db.prepare('SELECT id, session_id, data FROM message').iterate()) {
        const id = string(row.id);
        seen.add(id);
        const data = decode(row.data, result.stats);
        if (data) message(result, data, row.session_id, sessions.get(string(row.session_id)), tools.get(id) ?? 0);
      }
    } finally {
      db.close();
    }
  } catch {
    result.stats.unreadableFiles++;
  }
}

// Only use names obtained by listing actual directories. IDs in JSON are lookup keys.
async function legacyFiles(storage: string, kind: string) {
  const paths: string[] = [];
  if (!(await entries(storage)).some(e => e.name === kind && e.isDirectory())) return paths;
  const root = join(storage, kind);
  for (const group of await entries(root)) {
    if (!group.isDirectory()) continue;
    const dir = join(root, group.name);
    for (const entry of await entries(dir)) {
      if (entry.isFile() && entry.name.endsWith('.json')) paths.push(join(dir, entry.name));
    }
  }
  return paths.sort();
}

export async function parseOpenCode(dir: string): Promise<ParseResult> {
  const result = empty();
  const seen = new Set<string>();
  await database(dir, result, seen);
  if (!(await entries(dir)).some(e => e.name === 'storage' && e.isDirectory())) return finish(result);
  const storage = join(dir, 'storage');
  const sessions = new Map<string, unknown>();
  const tools = new Map<string, number>();
  for (const path of await legacyFiles(storage, 'session')) {
    const data = decode(await readFile(path, 'utf8').catch(() => undefined));
    if (data) sessions.set(basename(path, '.json'), data.directory);
  }
  for (const path of await legacyFiles(storage, 'part')) {
    const id = basename(dirname(path));
    const data = decode(await readFile(path, 'utf8').catch(() => undefined));
    if (data?.type === 'tool') tools.set(id, (tools.get(id) ?? 0) + 1);
  }
  for (const path of await legacyFiles(storage, 'message')) {
    result.stats.files++;
    const data = await readFile(path, 'utf8').catch(() => undefined);
    if (data === undefined) {
      result.stats.unreadableFiles++;
      continue;
    }
    const row = decode(data, result.stats);
    if (!row) continue;
    const id = string(row.id) || basename(path, '.json');
    if (seen.has(id)) {
      result.stats.duplicates++;
      continue;
    }
    const session = row.sessionID ?? basename(dirname(path));
    message(result, row, session, sessions.get(string(session)), tools.get(id) ?? 0);
  }
  return finish(result);
}
