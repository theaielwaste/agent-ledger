import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished } from 'vitest';
import { validateNormalizedEvent, type ParseResult, type Provider } from '../../src/index.js';

export function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function database(dir: string, name = 'opencode.db') {
  const db = new DatabaseSync(join(dir, name));
  try {
    db.exec(readFileSync('test/fixtures/opencode/opencode.sql', 'utf8'));
  } finally {
    db.close();
  }
}

export function check(result: ParseResult, provider: Provider, rows: unknown[][],
  [files, lines, events, ignored, duplicates, malformedJson, invalidRecord, unreadableFiles]: number[]) {
  expect(result.stats).toEqual({ files, lines, events, ignored, duplicates, malformedJson, invalidRecord, unreadableFiles });
  expect(result.events.map(e => {
    expect(validateNormalizedEvent(e).ok).toBe(true);
    expect(e.repoPath.startsWith('/')).toBe(true);
    expect(e).toMatchObject({ provider, role: null, estimatedCostUsd: null });
    return [e.sessionId, e.timestamp, e.repoPath, e.branch, e.model, e.inputTokens,
      e.outputTokens, e.cacheReadTokens, e.cacheWriteTokens, e.reasoningTokens, e.toolCalls];
  })).toEqual(rows);
}
