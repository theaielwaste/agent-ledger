import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { parseClaudeCode } from '../../src/index.js';
import { check, temp } from './helpers.js';

it('deduplicates fixtures and rejects whitespace IDs, whitespace models and relative paths', async () => {
  check(await parseClaudeCode('test/fixtures/claude'), 'claude-code', [
    ['sess-claude-1','2026-01-01T00:00:02.000Z','/example/repo','feature-x','example-claude-1',10,25,30,40,0,2],
    ['sess-claude-1','2026-01-01T00:00:03.000Z','/example/repo',null,'example-claude-1',1,2,0,0,0,0],
  ], [2,12,2,3,2,1,4,0]);
});

const row = { type: 'assistant', sessionId: 's', cwd: '/example', timestamp: '2026-01-02T01:00:00+01:00',
  requestId: 'r', message: { id: 'm', model: 'model', usage: { input_tokens: 1 } } };

it('deduplicates a sidechain before the main file and unions tool ids', async () => {
  const dir = temp();
  writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ ...row, isSidechain: true, requestId: 'other' }));
  const lines = [1, 2, 2].map((n, i) => JSON.stringify({ ...row, gitBranch: ' b' + i + ' ',
    message: { ...row.message, usage: { input_tokens: n }, content: [{ type: 'tool_use', id: String(i) }] } }));
  writeFileSync(join(dir, 'b.jsonl'), lines.join('\n'));
  check(await parseClaudeCode(dir), 'claude-code',
    [['s','2026-01-02T00:00:00.000Z','/example','b1','model',2,0,0,0,0,3]], [2,4,1,0,3,0,0,0]);
});

it.each([-1, 0.2, null, '3', Number.MAX_SAFE_INTEGER + 1])('rejects malformed token %s', async value => {
  const dir = temp();
  writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ ...row, message: { ...row.message,
    usage: { output_tokens: value } } }));
  expect((await parseClaudeCode(dir)).stats.invalidRecord).toBe(1);
});

it('counts binary and truncated lines as malformed and ignores non-objects and whitespace', async () => {
  const dir = temp();
  writeFileSync(join(dir, 'a.jsonl'), '\0\x01\n{"broken"\nnull\n[1]\n"x"\n  \n' + 'a'.repeat(5000000));
  check(await parseClaudeCode(dir), 'claude-code', [], [1,6,0,3,0,3,0,0]);
});

it('does not follow file, directory or projects symlinks', async () => {
  const dir = temp();
  mkdirSync(join(dir, 'empty'));
  const src = resolve('test/fixtures/claude/projects');
  symlinkSync(src, join(dir, 'projects'));
  symlinkSync(src, join(dir, 'other'));
  symlinkSync(join(src, '-example-repo/sess-claude-1.jsonl'), join(dir, 'a.jsonl'));
  check(await parseClaudeCode(dir), 'claude-code', [], [0,0,0,0,0,0,0,0]);
});

it('counts invalid calendar dates before dedupe and sorts normalized instants', async () => {
  const dir = temp();
  const times = ['2026-01-03T00:00:00Z', '2026-02-30T00:00:00Z', '2026-01-02T01:00:00+01:00'];
  writeFileSync(join(dir, 'a.jsonl'), times.map(timestamp =>
    JSON.stringify({ ...row, timestamp, requestId: undefined })).join('\n'));
  const result = await parseClaudeCode(dir);
  expect(result.stats.invalidRecord).toBe(1);
  expect(result.events.map(e => e.timestamp)).toEqual(['2026-01-02T00:00:00.000Z', '2026-01-03T00:00:00.000Z']);
});
