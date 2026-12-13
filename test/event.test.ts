import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PROVIDERS, validateNormalizedEvent as validate } from '../src/index.js';

const events = JSON.parse(readFileSync('test/fixtures/synthetic-events.json', 'utf8'));
const sample = events[0];

it('accepts every provider and nullable fields', () => {
  expect(events.map((e: { provider: string }) => e.provider)).toEqual([...PROVIDERS]);
  for (const event of events) expect(validate(event)).toEqual({ ok: true, event });
  expect(validate({ ...sample, branch: null, role: null, estimatedCostUsd: null }).ok).toBe(true);
});

it.each(Object.keys(sample))('requires and checks %s', field => {
  const partial = { ...sample };
  delete partial[field];
  for (const input of [partial, { ...sample, [field]: false }]) {
    expect(validate(input)).toEqual({ ok: false, errors: [expect.stringContaining(field + ': ')] });
  }
});

it.each(['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens',
  'reasoningTokens', 'toolCalls'])('rejects invalid counts for %s', field => {
  for (const value of [-1, 0.5, NaN, Infinity, 2 ** 53, null]) {
    expect(validate({ ...sample, [field]: value }).ok).toBe(false);
  }
});

it.each([
  ['provider', 'other'], ['sessionId', ''], ['model', null], ['model', ''],
  ['repoPath', ''], ['repoPath', 'relative'], ['timestamp', '2026-01-02'],
  ['timestamp', '2026-01-02T03:04:05'], ['timestamp', '2026-02-30T03:04:05Z'],
  ['estimatedCostUsd', -1], ['estimatedCostUsd', Infinity], ['estimatedCostUsd', NaN],
] as const)('rejects invalid %s (%s)', (field, value) => {
  expect(validate({ ...sample, [field]: value }).ok).toBe(false);
});

it('reports all errors in schema order, then extra keys', () => {
  expect(validate({ ...sample, extra: 1, model: null, sessionId: '' })).toEqual({
    ok: false, errors: [expect.stringMatching(/^sessionId: /),
      expect.stringMatching(/^model: /), 'extra: unknown field'],
  });
});

it.each([null, [], 'text'].map(input => ({ input })))('rejects non-records %#', ({ input }) => {
  expect(validate(input)).toEqual({ ok: false, errors: ['event: must be an object'] });
});

it('does not throw on a revoked proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  expect(validate(proxy).ok).toBe(false);
});
