import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { attributeEvents, validateNormalizedEvent } from '../../src/index.js';
import { context, event, fakeGh, repo, temp } from './helpers.js';

const alpha1 = '1316427231d37980632bac67c54e2fd7a95d64f8';
const alpha2 = '51ddeaf57b976dcbf2f995935f6b66aeba841bc5';
const beta = '429aa702511268bf1583ac21225fcefb94c93b92';
const gamma = 'deef0f5d15c67f0cd31403bfa102d9b840331d54';
const main = '4ffbd5395486318cc803c143f60048a99ef92233';

it.each([false, true])('matches all twelve rows with gh=%s', withGh => {
  const r = repo(), plain = temp(), sub = join(r, 'sub');
  mkdirSync(sub);
  const rows = [
    [r,'feat/alpha',9000,alpha2,7,'builder',null],
    [r,'feat/alpha',500,alpha1,7,'builder',null],
    [r,'feat/alpha',12000,null,7,'builder','no-commit-after-event'],
    [r,'feat/alpha',20000,null,null,'builder','branch-ref-missing'],
    [r,'feat/beta',19000,beta,null,'builder',null],
    [r,'fix/gamma',27000,gamma,withGh ? 9 : null,'builder',null],
    [r,'main',0,main,null,null,null],
    [r,null,100,null,null,null,'no-branch'],
    [r,'feat/unknown',100,null,null,'builder','branch-ref-missing'],
    [join(plain, 'gone'),'docs/x',100,null,null,'docs','repo-not-found'],
    [plain,'feat/x',100,null,null,'builder','repo-not-found'],
    [sub,'fix/gamma',27000,gamma,withGh ? 9 : null,'builder',null],
  ] as const;
  const fake = fakeGh();
  const events = rows.map(([path, branch, offset]) => event(path, branch, offset));
  const { items, stats } = attributeEvents(events, { context: fake.context, withGh });
  expect(stats).toEqual({ events: 12, repos: 1, repo: 10, branch: 9, commit: 6, pr: withGh ? 5 : 3,
    unattributed: 2, roles: { builder: 9, docs: 1 }, unmatched: 2, ghLookups: withGh ? 4 : 0, ghErrors: 0 });
  expect(items).toHaveLength(12);
  rows.forEach(([, branch,, commit, pr, role, reason], i) => {
    const found = reason !== 'repo-not-found';
    expect(items[i]?.attribution).toEqual({
      repoRoot: found ? r : null, branch: found ? branch : null, commit,
      pr, prSource: pr === 7 ? 'merge-commit' : pr === 9 ? 'gh' : null,
      roleSource: role ? 'default' : null, reasons: reason ? [reason] : [],
    });
    expect(items[i]?.event.role).toBe(role);
    expect(validateNormalizedEvent(items[i]?.event).ok).toBe(true);
  });
  if (withGh) expect(readFileSync(fake.marker, 'utf8').trim().split('\n')).toHaveLength(4);
  else expect(existsSync(fake.marker)).toBe(false);
}, 15000);

it('resolves symlinked paths and rejects invalid branches without gh', () => {
  const root = repo(), alias = join(temp(), 'alias');
  symlinkSync(root, alias);
  const fake = fakeGh();
  const result = attributeEvents([event(alias, '--bad')], { context: fake.context, withGh: true });
  expect(result.items[0]?.attribution).toMatchObject({ repoRoot: root, reasons: ['invalid-branch-name'] });
  expect(existsSync(fake.marker)).toBe(false);
});

it.each(['exit 1', 'echo garbage', "echo '{}'", 'exec sleep 20'])('keeps local matches on gh failure %s', script => {
  const fake = fakeGh(script);
  const row = event(repo(), 'feat/beta', 19000);
  const result = attributeEvents([row, row], { context: fake.context, withGh: true });
  expect(result.stats).toMatchObject({ ghLookups: 1, ghErrors: 1, commit: 2, pr: 0 });
  for (const item of result.items) expect(item.attribution).toMatchObject({ commit: beta, reasons: ['gh-error'] });
}, 30000);

it('chooses earliest eligible PR end and smaller number on ties', () => {
  const fake = fakeGh(`echo '[null,{"number":0},{"number":5},{"number":4,"closedAt":"2026-02-01T09:00:00Z"},{"number":3,"mergedAt":"2026-02-01T09:00:00Z"}]'`);
  const r = repo();
  const result = attributeEvents([event(r, 'fix/gamma'), event(r, 'fix/gamma', 34000)], { context: fake.context, withGh: true });
  expect(result.items.map(i => i.attribution.pr)).toEqual([3, 5]);
});

it('degrades on a corrupt ref and a truncated git file', () => {
  const root = repo(), plain = temp();
  writeFileSync(join(root, '.git/refs/heads/feat/beta'), 'garbage');
  writeFileSync(join(plain, '.git'), 'gitdir:');
  const result = attributeEvents([event(root, 'feat/beta'), event(plain, 'main')], { context: context() });
  expect(result.items.map(i => i.attribution.commit)).toEqual([null, null]);
  expect(result.items[1]?.attribution.reasons).toEqual(['repo-not-found']);
});

it('rejects nonnumeric PR subjects and single-parent imitations', () => {
  const history = readFileSync('test/fixtures/git/history.fi', 'utf8');
  for (const text of [history.replace('#7', '#x'), history.replace('merge :4\n', '')]) {
    const result = attributeEvents([event(repo(text), 'feat/alpha')], { context: context() });
    expect(result.items[0]?.attribution.pr).toBeNull();
  }
});
