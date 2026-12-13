import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { parseCodexCli } from '../../src/index.js';
import { check, temp } from './helpers.js';

it('deduplicates totals without cache writes, counts calls and isolates sessions', async () => {
  check(await parseCodexCli('test/fixtures/codex'), 'codex-cli', [
    ['sess-codex-1','2026-01-02T00:00:05.000Z','/example/repo','main','example-codex-1',60,20,40,0,10,2],
    ['sess-codex-1','2026-01-02T00:00:10.000Z','/example/repo','main','example-codex-1',90,30,60,0,0,1],
  ], [2,14,2,8,1,1,2,0]);
});

it('deduplicates reordered totals, clamps overlap and retains state after invalid deltas', async () => {
  const dir = temp();
  const timestamp = '2026-01-02T00:00:00.000Z';
  const total = { input_tokens: 5, cached_input_tokens: 4, cache_write_input_tokens: 3,
    output_tokens: 1, reasoning_output_tokens: 2 };
  const usage = (total_token_usage: unknown) => ({ timestamp, type: 'event_msg',
    payload: { type: 'token_count', info: { total_token_usage } } });
  const lines = [
    { type: 'session_meta', payload: { id: 's', cwd: '/example' } },
    { type: 'turn_context', payload: { model: 'm', cwd: '/example/repo' } },
    usage(total), usage(Object.fromEntries(Object.entries(total).reverse())),
    { type: 'response_item', payload: { type: 'function_call' } },
    usage({ ...total, input_tokens: 2 }), usage({ ...total, input_tokens: 9 }),
  ].map(x => JSON.stringify(x)).join('\n');
  mkdirSync(join(dir, 'archived_sessions'));
  writeFileSync(join(dir, 'archived_sessions/a.jsonl'), lines);
  writeFileSync(join(dir, 'a.jsonl'), lines);
  check(await parseCodexCli(dir), 'codex-cli', [
    ['s',timestamp,'/example/repo',null,'m',0,0,4,3,2,0],
    ['s',timestamp,'/example/repo',null,'m',4,0,0,0,0,1],
  ], [1,7,2,3,1,0,1,0]);
});
