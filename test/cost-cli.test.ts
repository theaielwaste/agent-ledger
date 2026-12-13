import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import { run, type ProviderContext } from '../src/index.js';
import { context, event, fakeGh, git, repo, temp } from './git/helpers.js';

async function invoke(args: string[], ctx: ProviderContext = context()) {
  let stdout = '', stderr = '', writes = 0;
  const code = await run(args, {
    stdout: s => { writes++; stdout += s; },
    stderr: s => { stderr += s; },
  }, ctx);
  return { stdout, stderr, writes, code };
}

function setup() {
  const root = repo(), logs = temp();
  const row = event(root, 'fix/gamma', 27000);
  writeFileSync(join(logs, 'example.jsonl'), JSON.stringify({
    type: 'assistant', timestamp: row.timestamp, sessionId: row.sessionId, gitBranch: row.branch, cwd: root,
    message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } },
  }));
  return { root, logs, flags: ['--claude-dir', logs] };
}

const zeroWaste = `waste: events=0 tokens=0 usd=0.000000 pct=0.0
waste_rule abandoned-session events=0 sessions=0 tokens=0 usd=0.000000
waste_rule retry events=0 sessions=0 tokens=0 usd=0.000000
waste_rule cache-miss events=0 sessions=0 tokens=0 usd=0.000000
unpriced_models: [] more=0`;

it.each(['off', 'success', 'failure'])('prints one complete report with gh %s', async mode => {
  const { root, flags } = setup();
  const fake = fakeGh(mode === 'failure' ? 'exit 1' : undefined);
  const args = ['cost', ...flags];
  if (mode !== 'off') args.push('--with-gh');
  const result = await invoke(args, fake.context);
  const repoLabel = JSON.stringify(basename(root));
  const counts = 'events=1 tokens=2000 tool_calls=0 cost_usd=0.012000 unpriced=0 waste_events=0 waste_usd=0.000000';
  const gh = mode === 'off' ? 'gh: off' : 'gh: lookups=1 errors=' + (mode === 'failure' ? 1 : 0);
  expect(result).toEqual({ code: 0, writes: 1, stderr: '', stdout: [
    'cost: events=1 priced=1 unpriced=0 total_usd=0.012000 pricing_version=1 pricing_as_of=2026-12-13',
    'tokens: input=1000 output=1000 cache_read=0 cache_write=0 reasoning=0 tool_calls=0',
    zeroWaste,
    'tool "claude-code" ' + counts,
    'role "builder" ' + counts,
    'branch "fix/gamma" repo=' + repoLabel + ' ' + counts,
    'pr ' + (mode === 'success' ? '#9' : '(none)') + ' repo=' + repoLabel + ' ' + counts,
    gh, '',
  ].join('\n') });
  expect(existsSync(fake.marker)).toBe(mode !== 'off');
});

it('prints exactly eight lines for empty input', async () => {
  expect(await invoke(['cost'])).toEqual({ code: 0, writes: 1, stderr: '', stdout: [
    'cost: events=0 priced=0 unpriced=0 total_usd=0.000000 pricing_version=1 pricing_as_of=2026-12-13',
    'tokens: input=0 output=0 cache_read=0 cache_write=0 reasoning=0 tool_calls=0',
    zeroWaste, 'gh: off', '',
  ].join('\n') });
});

it('emits no partial report for a role configuration error', async () => {
  const { root, flags } = setup();
  const path = join(root, '.agent-ledger.json');
  writeFileSync(path, '{"version":2}');
  expect(await invoke(['cost', ...flags])).toEqual({ code: 2, stdout: '', writes: 0,
    stderr: 'agent-ledger: ' + path + ': version: expected 1\n' });
});

it('rejects bad options, missing values, invalid directories and extra positionals', async () => {
  for (const args of [['--bogus'], ['--codex-dir'], ['--opencode-dir', join(temp(), 'gone')], ['extra']]) {
    expect(await invoke(['cost', ...args])).toMatchObject({ code: 2, stdout: '', writes: 0,
      stderr: expect.stringMatching(/^agent-ledger: /) });
  }
});

it('preserves scan and attribute output', async () => {
  const { logs, flags } = setup(), ctx = context();
  expect((await invoke(['scan', ...flags], ctx)).stdout).toBe([
    'claude-code: dir=' + logs + ' status=ok files=1 lines=1 events=1 ignored=0 duplicates=0 malformed=0 invalid=0 unreadable=0',
    'codex-cli: dir=' + join(ctx.homedir, '.codex') + ' status=not-found',
    'opencode: dir=' + join(ctx.homedir, '.local/share/opencode') + ' status=not-found',
    'total: events=1', '',
  ].join('\n'));
  expect((await invoke(['attribute', ...flags], ctx)).stdout).toBe([
    'attribute: events=1 repos=1', 'git: repo=1 branch=1 commit=1 pr=0 unattributed=0',
    'roles: builder=1 unmatched=0', 'gh: off', '',
  ].join('\n'));
});

it('escapes controls, bidi marks and separators in cost labels', async () => {
  const root = join(temp(), 'repo\u0085\u202e');
  mkdirSync(root);
  git(root, ['init', '-q', '-b', 'main']);
  const logs = temp();
  const record = JSON.stringify({
    type: 'assistant', timestamp: '2026-02-01T07:30:00Z', sessionId: 'example', cwd: root,
    gitBranch: 'fix/\u009b\u202e\u2028\u2029x',
    message: { model: 'model\u009d\u2066\u2028\u2029y', usage: { input_tokens: 1 } },
  });
  writeFileSync(join(logs, 'labels.jsonl'), record.replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029'));
  const { code, stderr, stdout } = await invoke(['cost', '--claude-dir', logs]);
  expect(code).toBe(0);
  expect(stderr).toBe('');
  expect(stdout).toMatch(/^[\x20-\x7e\n]*$/);
  expect(stdout).toContain('\nbranch "fix/\\u009b\\u202e\\u2028\\u2029x" repo="repo\\u0085\\u202e" events=');
  expect(stdout).toContain('\nunpriced_models: ["model\\u009d\\u2066\\u2028\\u2029y"] more=0\n');
});
