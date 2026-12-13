import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { onTestFinished } from 'vitest';
import type { NormalizedEvent, ProviderContext } from '../../src/index.js';

export function temp() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ledger-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function context(bin?: string): ProviderContext {
  const PATH = bin ? bin + delimiter + process.env.PATH : process.env.PATH;
  return { env: { PATH }, platform: 'linux', homedir: temp() };
}

export function git(cwd: string, args: string[], input?: string) {
  return execFileSync('git', args, { cwd, input, encoding: 'utf8', env: {
    PATH: process.env.PATH, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1',
  } });
}

export function repo(history = readFileSync('test/fixtures/git/history.fi', 'utf8')) {
  const dir = temp();
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['fast-import', '--quiet'], history);
  git(dir, ['update-ref', '-d', 'refs/heads/feat/alpha']);
  return dir;
}

export function event(repoPath: string, branch: string | null, offset = 100): NormalizedEvent {
  return { provider: 'claude-code', sessionId: 'session', repoPath, branch, model: 'demo',
    timestamp: new Date((1769904000 + offset) * 1000).toISOString(), role: null, inputTokens: 1,
    outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, toolCalls: 0,
    estimatedCostUsd: null };
}

export function fakeGh(script = `case "$4" in
  fix/gamma) echo '[{"number":9,"createdAt":"2026-02-01T07:00:00Z","closedAt":"2026-02-01T09:00:00Z","mergedAt":"2026-02-01T09:00:00Z"}]' ;;
  *) echo '[]' ;;
esac`) {
  const dir = temp();
  const marker = join(dir, 'calls');
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\necho "$*" >> "' + marker + '"\n' + script + '\n', { mode: 0o700 });
  return { context: context(dir), marker };
}
