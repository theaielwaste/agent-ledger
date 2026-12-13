import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { run, type ProviderContext } from '../src/index.js';
import { database, temp } from './parsers/helpers.js';

async function invoke(args: string[], homedir = temp(), env: ProviderContext['env'] = {}, platform = 'linux') {
  let stdout = '';
  let stderr = '';
  const code = await run(args, {
    stdout: s => { stdout += s; },
    stderr: s => { stderr += s; },
  }, { homedir, env, platform });
  return { code, stdout, stderr };
}

it('prints not-found for missing defaults in order', async () => {
  const home = temp();
  expect(await invoke(['scan'], home)).toEqual({ code: 0, stderr: '', stdout: [
    'claude-code: dir=' + join(home, '.config/claude') + ' status=not-found',
    'codex-cli: dir=' + join(home, '.codex') + ' status=not-found',
    'opencode: dir=' + join(home, '.local/share/opencode') + ' status=not-found',
    'total: events=0', '',
  ].join('\n') });
});

it('discovers home directories and prefers environment then explicit flags', async () => {
  const home = temp();
  for (const path of ['.claude/projects', '.codex/sessions', '.local/share/opencode']) {
    mkdirSync(join(home, path), { recursive: true });
  }
  const defaults = await invoke(['scan'], home);
  for (const path of ['.claude/projects', '.codex/sessions', '.local/share/opencode']) {
    expect(defaults.stdout).toContain(join(home, path) + ' status=ok files=0');
  }
  const env = { CLAUDE_CONFIG_DIR: 'test/fixtures/claude', CODEX_HOME: 'test/fixtures/codex',
    XDG_DATA_HOME: 'test/fixtures' };
  const found = await invoke(['scan'], home, env);
  expect(found.stdout).toContain(resolve('test/fixtures/opencode') + ' status=ok');
  expect(found.stdout).toContain('total: events=4');
  const explicit = await invoke(['scan', '--claude-dir', home, '--codex-dir', home,
    '--opencode-dir', 'test/fixtures/opencode-legacy'], home, env);
  expect(explicit.stdout).toContain('total: events=1');
});

it('uses macOS fallback when XDG is not-found', async () => {
  const home = temp();
  const path = join(home, 'Library/Application Support/opencode');
  mkdirSync(path, { recursive: true });
  expect((await invoke(['scan'], home, {}, 'darwin')).stdout).toContain(path + ' status=ok');
});

it.each(['test/fixtures/synthetic-events.json', 'test/fixtures/absent'])('rejects %s before output', async path => {
  expect(await invoke(['scan', '--claude-dir', 'test/fixtures/claude', '--codex-dir', path]))
    .toEqual({ code: 2, stdout: '', stderr: 'agent-ledger: --codex-dir: not a directory: ' + path + '\n' });
});

it('requires scan for overrides and rejects missing values and unknown options', async () => {
  expect(await invoke(['--claude-dir', 'x'])).toEqual({ code: 2, stdout: '',
    stderr: "agent-ledger: --claude-dir requires the 'scan' command\n" });
  for (const arg of ['--opencode-dir', '--bogus']) {
    expect(await invoke(['scan', arg])).toMatchObject({ code: 2, stdout: '', stderr: expect.stringContaining(arg) });
  }
});

function snapshot(dir: string) {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const path = join(dir, name);
    const info = statSync(path, { bigint: true });
    return [name, info.mtimeNs, info.isFile() ? createHash('sha256').update(readFileSync(path)).digest('hex') : null];
  });
}

it('is read-only across all fixture stores and prints exactly four summary lines', async () => {
  const dir = temp();
  cpSync('test/fixtures', dir, { recursive: true });
  const claude = join(dir, 'claude');
  const codex = join(dir, 'codex');
  const open = join(dir, 'opencode-legacy');
  database(open);
  const before = snapshot(dir);
  const result = await invoke(['scan', '--claude-dir', claude, '--codex-dir', codex, '--opencode-dir', open]);
  expect(snapshot(dir)).toEqual(before);
  expect(result).toEqual({ code: 0, stderr: '', stdout: [
    'claude-code: dir=' + join(claude, 'projects') + ' status=ok files=2 lines=12 events=2 ignored=3 duplicates=2 malformed=1 invalid=4 unreadable=0',
    'codex-cli: dir=' + join(codex, 'sessions') + ' status=ok files=2 lines=14 events=2 ignored=8 duplicates=1 malformed=1 invalid=2 unreadable=0',
    'opencode: dir=' + open + ' status=ok files=4 lines=10 events=3 ignored=3 duplicates=0 malformed=2 invalid=2 unreadable=0',
    'total: events=7', '',
  ].join('\n') });
});

it('keeps live WAL and shared memory files read-only and continues legacy discovery', async () => {
  const dir = temp();
  cpSync('test/fixtures/opencode-legacy', dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'opencode.db'));
  try {
    db.exec('PRAGMA journal_mode=WAL');
    db.exec(readFileSync('test/fixtures/opencode/opencode.sql', 'utf8'));
    const before = snapshot(dir);
    const result = await invoke(['scan', '--opencode-dir', dir]);
    expect(snapshot(dir)).toEqual(before);
    expect(result.stdout).toContain('files=4 lines=3 events=1 ignored=1 duplicates=0 malformed=1 invalid=0 unreadable=1');
  } finally {
    db.close();
  }
});
