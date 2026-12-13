import { expect, it } from 'vitest';
import { detectWaste, type AttributedEvent } from '../../src/index.js';
import { item } from './items.js';

const dead = { commit: null, reasons: ['no-commit-after-event'] };
const first = item(0);
const warm = item(0, { cacheWriteTokens: 20000 });
const miss = item(60, { inputTokens: 5000 });
const zero = { inputTokens: 0, outputTokens: 0 };
const distinct = (n: number) => ({ inputTokens: 100 + n });
const a = item(0, distinct(1)), b = item(10, distinct(2)), c = item(20, distinct(3));
const last = item(20, { ...distinct(3), att: dead });
const abandoned = 'abandoned-session,abandoned-session,abandoned-session';

const cases: [string, AttributedEvent[], string][] = [
  ['retry 120 seconds', [first, item(120)], '-,retry'],
  ['retry 121 seconds', [first, item(121)], '-,-'],
  ['retry three', [first, item(10), item(20)], '-,retry,retry'],
  ['other model', [first, item(10, { model: 'claude-opus-5-5' })], '-,-'],
  ['zero', [item(0, zero), item(10, zero)], '-,-'],
  ['reversed', [item(10), first], 'retry,-'],
  ['same time', [first, first], '-,retry'],
  ['other provider', [first, item(10, { provider: 'codex-cli' })], '-,-'],
  ['reasoning differs', [first, item(10, { reasoningTokens: 1 })], '-,-'],
  ['miss 5000', [warm, miss], '-,cache-miss'],
  ['miss 4999', [warm, item(60, { inputTokens: 4999 })], '-,-'],
  ['combined 5000', [warm, item(60, { inputTokens: 4000, cacheWriteTokens: 1000 })], '-,cache-miss'],
  ['gap 300', [warm, item(300, { inputTokens: 5000 })], '-,cache-miss'],
  ['gap 301', [warm, item(301, { inputTokens: 5000 })], '-,-'],
  ['has read', [warm, item(60, { inputTokens: 5000, cacheReadTokens: 1 })], '-,-'],
  ['no prior cache', [first, miss], '-,-'],
  ['prior read only', [item(0, { cacheReadTokens: 7 }), miss], '-,cache-miss'],
  ['unpriced miss', [item(0, { model: 'x', cacheWriteTokens: 20000 }), item(60, { model: 'x', inputTokens: 5000 })], '-,cache-miss'],
  ['miss with write', [warm, item(60, { inputTokens: 4000, cacheWriteTokens: 2000 })], '-,cache-miss'],
  ['abandoned three', [a, b, last], abandoned],
  ['only two', [a, last], '-,-'],
  ['main', [a, b, item(20, { att: { ...dead, branch: 'main' } })], '-,-,-'],
  ['master', [a, b, item(20, { att: { ...dead, branch: 'master' } })], '-,-,-'],
  ['commit', [a, b, c], '-,-,-'],
  ['PR', [a, b, item(20, { att: { ...dead, pr: 5 } })], '-,-,-'],
  ['missing ref', [a, b, item(20, { att: { commit: null, reasons: ['branch-ref-missing'] } })], '-,-,-'],
  ['no repo', [a, b, item(20, { att: { ...dead, repoRoot: null, branch: null } })], '-,-,-'],
  ['last has commit', [c, item(0, { ...distinct(1), att: dead }), item(10, { ...distinct(2), att: dead })], '-,-,-'],
  ['last in time', [last, a, b], abandoned],
  ['abandoned beats retry', [first, item(10), item(20, { att: dead })], abandoned],
  ['retry beats miss', [warm, item(10, { cacheWriteTokens: 20000 })], '-,retry'],
  ['earlier cache still counts', [warm, item(10), miss], '-,-,cache-miss'],
  ['bad timestamp', [first, item(10, { timestamp: 'invalid' })], '-,-'],
];

it.each(cases)('%s', (_, items, expected) => {
  expect(detectWaste(items).map(f => f?.rule ?? '-').join(',')).toBe(expected);
});

it('bills only the cache premium, clamped to zero, and keeps unpriced waste visible', () => {
  expect(detectWaste([warm, miss])[1]).toMatchObject({ tokens: 5000n, nano: 9500000n });
  expect(detectWaste([warm, item(60, { inputTokens: 4000, cacheWriteTokens: 2000 })])[1])
    .toMatchObject({ tokens: 6000n, nano: 12400000n });
  expect(detectWaste([warm, miss], { price: () => null })[1]).toMatchObject({ tokens: 5000n, nano: 0n });
  const price = () => ({ inputPerMTokUsd: 1, outputPerMTokUsd: 1, cacheReadPerMTokUsd: 2 });
  expect(detectWaste([warm, miss], { price })[1]?.nano).toBe(0n);
});
