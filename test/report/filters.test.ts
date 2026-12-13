import { expect, it } from 'vitest';
import { keepItem, parseFilters } from '../../src/index.js';
import { item } from '../analysis/items.js';

it.each(['2026-02-29', '2026-01-00', '2026-02-01T24:00:00Z', '2026-02-01T10:00:00', '2026-1-1', ''])(
  'rejects invalid UTC date %s', since => {
    expect(() => parseFilters({ since })).toThrow('--since: invalid date ' + JSON.stringify(since));
  });
it('includes the whole UTC day and both exact endpoints', () => {
  const same = { since: '2026-02-01T23:59:59.999Z', until: '2026-02-01' };
  expect(keepItem(item(86399.999), parseFilters(same))).toBe(true);
  expect(keepItem(item(86400), parseFilters(same))).toBe(false);
  expect(keepItem(item(0), parseFilters({ since: '2026-02-01', until: '2026-02-01T00:00:00.0Z' }))).toBe(true);
  expect(keepItem(item(1), parseFilters({ until: '2026-02-01T00:00:00.999Z' }))).toBe(false);
});
it('deduplicates in order, combines dimensions and accepts aliases', () => {
  const f = parseFilters({ repo: ['x', './link', 'x'], provider: ['opencode', 'claude-code', 'opencode'] },
    () => '/example');
  expect(f.echo).toEqual({ since: null, until: null, repo: ['x', 'example'], provider: ['opencode', 'claude-code'] });
  expect(keepItem(item(1), f)).toBe(true);
  expect(keepItem(item(1, { provider: 'codex-cli' }), f)).toBe(false);
  expect(keepItem(item(1, { att: { repoRoot: '/other/example' } }), f)).toBe(false);
  expect(keepItem(item(1, { att: { repoRoot: '/other/x' } }), f)).toBe(true);
  expect(keepItem(item(1, { att: { repoRoot: null } }), f)).toBe(false);
});
it.each(['.', '..', 'a\\b', './x'])('resolves path form %s', path => {
  expect(keepItem(item(0), parseFilters({ repo: [path] }, () => '/example'))).toBe(true);
});
