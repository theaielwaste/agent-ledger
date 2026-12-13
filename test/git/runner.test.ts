import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { GIT_SUBCOMMANDS, runGh, runGit } from '../../src/index.js';
import { context, fakeGh, repo, temp } from './helpers.js';

it('allows only the fixed queries and refuses mutations before spawning', () => {
  expect(GIT_SUBCOMMANDS).toEqual(['rev-parse','log','for-each-ref','symbolic-ref','rev-list','merge-base','show-ref','cat-file']);
  const dir = temp();
  writeFileSync(join(dir, 'git'), '#!/bin/sh\necho called > marker\n', { mode: 0o700 });
  const ctx = context(dir);
  for (const args of [['status'], ['commit'], ['fetch'], ['log', '--output=x'], ['symbolic-ref', 'HEAD', 'refs/heads/x']]) {
    expect(runGit(args, dir, ctx)).toEqual({ ok: false, reason: 'not-allowed' });
  }
  expect(existsSync(join(dir, 'marker'))).toBe(false);
});

it('ignores a hostile caller GIT_DIR and global config', () => {
  const root = repo(), ctx = context();
  ctx.env.GIT_DIR = join(temp(), 'missing');
  ctx.env.GIT_CONFIG_GLOBAL = join(temp(), 'missing');
  expect(runGit(['rev-parse', '--show-toplevel'], root, ctx)).toEqual({ ok: true, stdout: root + '\n' });
});

it('terminates a stalled git process', () => {
  const dir = temp();
  writeFileSync(join(dir, 'git'), '#!/bin/sh\nexec sleep 2\n', { mode: 0o700 });
  expect(runGit(['log'], dir, context(dir), { timeoutMs: 20 })).toEqual({ ok: false, reason: 'timeout' });
});

it('guards gh arguments before spawning and caps output', () => {
  const fake = fakeGh('head -c 1100000 /dev/zero');
  const cwd = temp();
  for (const name of ['-x', 'bad name', 'a;ls', 'x'.repeat(201)]) {
    expect(runGh(name, cwd, fake.context)).toEqual({ ok: false, reason: 'not-allowed' });
  }
  expect(existsSync(fake.marker)).toBe(false);
  expect(runGh('feat/x', cwd, fake.context)).toEqual({ ok: false, reason: 'too-large' });
});
