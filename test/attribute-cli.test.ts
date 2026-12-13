import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run, type ProviderContext } from '../src/index.js';
import { context, event, fakeGh, repo, temp } from './git/helpers.js';

async function invoke(args: string[], ctx: ProviderContext = context()) {
  let stdout = '', stderr = '';
  const code = await run(args, { stdout: s => { stdout += s; }, stderr: s => { stderr += s; } }, ctx);
  return { code, stdout, stderr };
}

function setup() {
  const root = repo(), dir = temp();
  const events = [event(root, 'feat/alpha', 9000), event(root, 'feat/beta', 19000),
    event(root, 'fix/gamma', 27000), event(root, 'main', 0), event(root, null),
    event(root, 'feat/unknown'), event(join(temp(), 'gone'), 'docs/x')];
  writeFileSync(join(dir, 's.jsonl'), events.map(e => JSON.stringify({
    type: 'assistant', sessionId: e.sessionId, timestamp: e.timestamp, cwd: e.repoPath, gitBranch: e.branch,
    message: { model: e.model, usage: { input_tokens: 1 } },
  })).join('\n'));
  return { root, args: ['attribute', '--claude-dir', dir] };
}

it.each([false, true])('prints only the four counter lines with gh=%s', async enabled => {
  const { args } = setup();
  const fake = fakeGh();
  if (enabled) args.push('--with-gh');
  expect(await invoke(args, fake.context)).toEqual({ code: 0, stderr: '', stdout: [
    'attribute: events=7 repos=1',
    'git: repo=6 branch=5 commit=4 pr=' + (enabled ? 2 : 1) + ' unattributed=1',
    'roles: builder=4 docs=1 unmatched=2',
    enabled ? 'gh: lookups=3 errors=0' : 'gh: off', '',
  ].join('\n') });
  expect(existsSync(fake.marker)).toBe(enabled);
}, 10000);

it('returns config errors without partial output', async () => {
  const { root, args } = setup();
  const path = join(root, '.agent-ledger.json');
  writeFileSync(path, '{"extra":true}');
  expect(await invoke(args)).toEqual({ code: 2, stdout: '',
    stderr: 'agent-ledger: ' + path + ": config: unknown key 'extra'; version: required\n" });
});

it('rejects misplaced flags and extra positionals and documents network opt-in', async () => {
  for (const args of [['--with-gh'], ['scan', '--with-gh']]) {
    expect(await invoke(args)).toEqual({ code: 2, stdout: '', stderr: "agent-ledger: --with-gh requires the 'attribute' command\n" });
  }
  expect(await invoke(['attribute', 'more'])).toEqual({ code: 2, stdout: '',
    stderr: "agent-ledger: unknown command 'more'\nTry 'agent-ledger --help'.\n" });
  const { stdout } = await invoke(['--help']);
  expect(stdout).toContain('Runs locally and read-only. Makes no network calls.');
  expect(stdout).toContain("Only 'attribute --with-gh' and 'cost --with-gh' may use your own gh CLI to reach the network; it is off by default.");
});
