import { expect, it } from 'vitest';
import { run } from '../src/index.js';
import { context } from './git/helpers.js';

it.each(['', '-1', '0x10', '65536', '000000', 'abc'])('validates the port %s before listening', async port => {
  let stderr = '';
  const code = await run(['serve', '--port=' + port], { stdout: () => expect.fail(), stderr: s => { stderr += s; } }, context());
  expect(code).toBe(2);
  expect(stderr).toBe(`agent-ledger: --port: invalid port "${port}" (use 0-65535)\n`);
});

it('prints the actual port and exits on abort, even during stdout', async () => {
  let stdout = '';
  const ctrl = new AbortController();
  const code = await run(['serve', '--port', '0'], {
    stdout(s) { stdout += s; ctrl.abort(); }, stderr: s => expect.fail(s),
  }, context(), ctrl.signal);
  expect(code).toBe(0);
  expect(stdout).toMatch(/^serve: listening on http:\/\/127\.0\.0\.1:[1-9]\d*\/ \(press Ctrl-C to stop\)\n$/);
});
