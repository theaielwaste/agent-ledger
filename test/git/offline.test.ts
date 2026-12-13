import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runGit } from '../../src/index.js';
import { context, git, repo, temp } from './helpers.js';

it('reads signed history without calling a repository-selected signature verifier', () => {
  const root = repo();
  const marker = join(root, 'verifier-called');
  const verifier = join(root, 'verifier');
  writeFileSync(verifier, '#!/bin/sh\n: > verifier-called\nexit 1\n', { mode: 0o700 });
  // A synthetic signature header is enough. No signing keys or real verifier are needed.
  const commit = git(root, ['cat-file', 'commit', 'HEAD']);
  const signed = commit.replace('\n\n', '\ngpgsig -----BEGIN PGP SIGNATURE-----\n ZGVtbw==\n -----END PGP SIGNATURE-----\n\n');
  expect(signed).toContain('\ngpgsig ');
  const hash = git(root, ['hash-object', '-t', 'commit', '-w', '--stdin'], signed).trim();
  git(root, ['config', 'log.showSignature', 'true']);
  git(root, ['config', 'gpg.program', verifier]);
  const result = runGit(['log', '--format=%H%x09%ct', '-n', '1', hash], root, context());
  expect(existsSync(marker)).toBe(false);
  expect(result).toEqual({ ok: true, stdout: hash + '\t1769936400\n' });
});

it('leaves missing objects absent even when a local promisor can supply them', () => {
  const root = repo(), remote = repo();
  const hash = git(remote, ['hash-object', '-w', '--stdin'], 'remote only').trim();
  git(remote, ['update-ref', 'refs/tags/remote-only', hash]);
  expect(git(remote, ['cat-file', '-t', hash])).toBe('blob\n');
  git(root, ['config', 'core.repositoryFormatVersion', '1']);
  git(root, ['config', 'extensions.partialClone', 'origin']);
  git(root, ['config', 'remote.origin.promisor', 'true']);
  git(root, ['config', 'remote.origin.url', remote]);
  git(root, ['config', 'core.sshCommand', 'untrusted-helper']);
  const ctx = context();
  expect(runGit(['cat-file', '-t', hash], root, ctx)).toEqual({ ok: false, reason: 'exit' });
  expect(runGit(['rev-parse', '--show-toplevel'], root, ctx)).toEqual({ ok: true, stdout: root + '\n' });
});

it.each(['log', 'rev-list', 'cat-file'])('pins offline settings for %s regardless of caller environment', command => {
  const bin = temp();
  writeFileSync(join(bin, 'git'), `#!/bin/sh
printf '%s\\n' "$GIT_NO_LAZY_FETCH" "\${GIT_ALLOW_PROTOCOL-unset}" "$@"
`, { mode: 0o700 });
  const ctx = context(bin);
  ctx.env.GIT_NO_LAZY_FETCH = '0';
  ctx.env.GIT_ALLOW_PROTOCOL = 'ssh';
  expect(runGit([command, 'HEAD'], temp(), ctx)).toEqual({ ok: true, stdout: [
    '1', '', '-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false',
    '-c', 'gpg.program=/nonexistent', '-c', 'core.sshCommand=false', command, 'HEAD', '',
  ].join('\n') });
});
