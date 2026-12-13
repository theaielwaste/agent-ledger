import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { validateNormalizedEvent } from '../types/event.js';
import type { ParseResult, ParseStats } from './types.js';

export type Fields = Record<string, unknown>;

export function object(value: unknown): Fields | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value as Fields;
}

export function string(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export function absolute(value: unknown) {
  return /^(?:\/|[A-Za-z]:[\\/]|\\\\)/.test(string(value));
}

export function branch(value: unknown) {
  const name = string(value).trim();
  return name && name !== 'HEAD' ? name : null;
}

// NaN propagates through subtraction and is rejected by the event validator.
export function count(value: unknown): number {
  if (value === undefined) return 0;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}

export function timestamp(value: unknown, epoch = false) {
  if (typeof value === 'string') {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)$/.test(value)) return '';
    const local = value.slice(0, 19);
    const date = new Date(local + 'Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== local) return '';
  } else if (!epoch || typeof value !== 'number' || !Number.isSafeInteger(value)) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

export function empty(): ParseResult {
  return { events: [], stats: { files: 0, lines: 0, events: 0, ignored: 0, duplicates: 0,
    malformedJson: 0, invalidRecord: 0, unreadableFiles: 0 } };
}

export function finalize(fields: Fields, stats: ParseStats) {
  const checked = validateNormalizedEvent(fields);
  if (checked.ok) return checked.event;
  stats.invalidRecord++;
}

export function finish(result: ParseResult) {
  result.stats.events = result.events.length;
  result.events.sort((a, b) => a.timestamp < b.timestamp ? -1 : Number(a.timestamp > b.timestamp));
  return result;
}

export function decode(data: unknown, stats?: ParseStats) {
  if (stats) stats.lines++;
  try {
    const record = object(JSON.parse(string(data)));
    if (!record && stats) stats.ignored++;
    return record;
  } catch {
    if (stats) stats.malformedJson++;
  }
}

export async function entries(dir: string) {
  return readdir(dir, { withFileTypes: true }).catch(() => []);
}

export async function jsonLogs(root: string, codex = false) {
  const files: string[] = [];
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop()!;
    for (const entry of await entries(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && !(codex && entry.name === 'archived_sessions')) pending.push(path);
      if (entry.isFile() && entry.name.endsWith('.jsonl')) files.push(path);
    }
  }
  return files.sort();
}

export async function readLog(path: string, stats: ParseStats, visit: (record: Fields) => void) {
  stats.files++;
  const input = createReadStream(path);
  try {
    const lines = createInterface({ input, crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.trim()) continue;
      const record = decode(line, stats);
      if (record) visit(record);
    }
  } catch {
    stats.unreadableFiles++;
  } finally {
    input.destroy();
  }
}
