import { existsSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { run } from '../src/index.js';
import { context, fakeGh, repo, temp } from './git/helpers.js';
import { quote } from '../src/analysis/summary.js';

async function invoke(args: string[], ctx = context()) {
  const out: string[] = [];
  let err = '';
  const code = await run(args, { stdout: s => out.push(s), stderr: s => { err += s; } }, ctx);
  return { out, err, code };
}

it.each([
  ['scan --csv --json', "--json requires the 'report' command"],
  ['serve --csv', "--csv requires the 'report' command"],
  ['serve --port bad --html file', "--html requires the 'report' command"],
  ['cost --force', "--force requires the 'report' command"],
  ['cost --since bad --port 0', "--port requires the 'serve' command"],
  ...['since', 'until', 'repo', 'provider'].map(k => ['attribute --' + k + ' x', `--${k} requires the 'report' or 'serve' command`] as const),
  ['report --json --csv --html x', '--json and --csv cannot be combined'],
  ['report --csv --html x', '--html cannot be combined with --json or --csv'],
  ['report --force --since bad', '--force requires --html'],
  ['report --since bad --until bad', '--since: invalid date "bad" (use YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ)'],
  ['serve --until bad --port x', '--until: invalid date "bad" (use YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ)'],
  ['report --since 2026-02-02 --until 2026-02-01', '--since is after --until'],
  ['report --repo= --provider x', '--repo: value must not be empty'],
  ['serve --provider x --port x', '--provider: unknown provider "x" (use claude-code, codex-cli or opencode)'],
  ['report --html=', '--html: path must not be empty'],
] as const)('rejects %s without output', async (args, reason) => {
  expect(await invoke(args.split(' '))).toEqual({ out: [], err: 'agent-ledger: ' + reason + '\n', code: 2 });
});

it('validates before writing and refuses non-regular replacements', async () => {
  const root = temp(), path = join(root, 'page.html'), link = join(root, 'link');
  const args = ['report', '--html', path];
  expect((await invoke([...args, '--since', 'bad'])).code).toBe(2);
  expect(existsSync(path)).toBe(false);
  const first = await invoke(args);
  expect(first).toEqual({ out: [`html: wrote ${quote(path)} bytes=${statSync(path).size}\n`], err: '', code: 0 });
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect((await invoke(args)).err).toBe(`agent-ledger: --html: ${quote(path)} already exists (use --force to replace it)\n`);
  writeFileSync(path, 'preserve');
  symlinkSync(path, link);
  for (const file of [link, root]) {
    expect(await invoke(['report', '--html', file, '--force'])).toEqual({ code: 2, out: [],
      err: `agent-ledger: --html: refusing to replace ${quote(file)}: not a regular file\n` });
  }
  expect(readFileSync(path, 'utf8')).toBe('preserve');
  expect(await invoke([...args, '--force'])).toEqual(first);
  expect(readFileSync(path, 'utf8')).toMatch(/^<!doctype html>/);
  const dir = join(root, 'missing');
  expect((await invoke(['report', '--html', join(dir, 'x')])).err)
    .toBe(`agent-ledger: --html: directory does not exist: ${quote(dir)}\n`);
});

it('calls only the supplied fake gh when opted in and preserves older outputs', async () => {
  const logs = temp(), root = repo(), fake = fakeGh();
  writeFileSync(join(logs, 'row.jsonl'), JSON.stringify({
    type: 'assistant', timestamp: '2026-02-01T07:30:00Z', cwd: root, sessionId: 'example', gitBranch: 'fix/gamma',
    message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 1000, output_tokens: 1000 } },
  }));
  const flags = ['--claude-dir', logs];
  const old = ['scan', 'attribute', 'cost'].map(cmd => [cmd, ...flags]);
  const before = await Promise.all(old.map(args => invoke(args, fake.context)));
  for (const options of [[], ['--csv'], ['--json']]) {
    const result = await invoke(['report', ...flags, ...options], fake.context);
    expect(result.code).toBe(0);
    expect(result.out).toHaveLength(1);
  }
  expect(existsSync(fake.marker)).toBe(false);
  const result = await invoke(['report', ...flags, '--json', '--with-gh'], fake.context);
  expect(JSON.parse(result.out[0]!).gh).toEqual({ lookups: 1, errors: 0 });
  expect(existsSync(fake.marker)).toBe(true);
  expect(await Promise.all(old.map(args => invoke(args, fake.context)))).toEqual(before);
});
