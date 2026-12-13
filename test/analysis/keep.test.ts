import { expect, it } from 'vitest';
import { analyze } from '../../src/index.js';
import { item } from './items.js';

const rows = [item(0), item(30), item(60, { model: 'other', att: { branch: 'other' } })];

it('keeps every event by default', () => {
  expect(analyze(rows)).toEqual(analyze(rows, { keep: () => true }));
});
it('detects retries before filtering and excludes dropped rows from all sums', () => {
  const a = analyze(rows, { keep: (_, i) => i === 1 });
  expect(a.flags).toEqual([null, analyze(rows).flags[1], null]);
  expect(a.totals).toMatchObject({ events: 1n, tokens: 150n, wasteEvents: 1n, unpriced: 0n });
  expect(a.counts.inputTokens).toBe(100n);
  expect(a.wasteTokens).toBe(150n);
  expect(a.rules.retry).toMatchObject({ sessions: 1, events: 1n, tokens: 150n });
  expect(a.unpricedModels).toEqual([]);
  for (const groups of Object.values(a.groups)) expect(groups).toHaveLength(1);
});
it('clears dropped flags and their rule sessions', () => {
  expect(analyze(rows, { keep: () => false })).toEqual({ ...analyze([]), flags: [null, null, null] });
});
