import { expect, it } from 'vitest';
import { estimateCostNano, estimateCostUsd, findPrice, PRICING_AS_OF, PRICING_TABLE, PRICING_VERSION } from '../../src/index.js';
import { event } from '../git/helpers.js';

const usage = Object.freeze({ ...event('/example', null), model: 'claude-sonnet-5-5', inputTokens: 1000,
  outputTokens: 500, cacheWriteTokens: 20000, estimatedCostUsd: 999 });

it('pins all four rates, the version and the exact or dated model identifiers', () => {
  expect(PRICING_VERSION).toBe(1);
  expect(PRICING_AS_OF).toBe('2026-12-13');
  expect(PRICING_TABLE.map(p => [p.model, p.inputPerMTokUsd, p.outputPerMTokUsd,
    p.cacheReadPerMTokUsd, p.cacheWritePerMTokUsd])).toEqual([
    ['claude-fable-5-2', 8, 40, 0.2, 10],
    ['claude-opus-5-5', 4, 20, 0.2, 5],
    ['claude-sonnet-5-5', 2, 10, 0.1, 2.5],
    ['gpt-6.3-astra', 8, 40, 0.4, 10],
    ['gpt-6.2-sol', 2, 10, 0.1, 2.5],
    ['gpt-6.1-terra', 1, 5, 0.05, 1.25],
    ['gpt-6-luna', 0.1, 0.5, 0.01, 0.125],
  ]);
  for (const row of PRICING_TABLE) {
    expect(findPrice(row.model)).toEqual(row);
    expect(findPrice(row.model + '-20260101')).toEqual(row);
  }
});

it.each(['claude-sonnet-5-5-2026010', 'claude-sonnet-5-5-202601011', 'claude-sonnet-5-5-',
  'claude-sonnet-5-5-latest', 'CLAUDE-SONNET-5-5', 'claude-sonnet-5', 'claude-sonnet-5-5 ',
  '', 'gpt-6', 'example-unpriced-model'])('does not guess a rate for "%s"', model => {
  expect(findPrice(model)).toBeNull();
  expect(estimateCostUsd({ ...usage, model })).toBeNull();
});

it('ignores recorded cost, prices reasoning as output and honors explicit null', () => {
  expect(estimateCostNano(usage)).toBe(57000000n);
  expect(estimateCostUsd(usage)).toBe(0.057);
  expect(estimateCostNano(usage, null)).toBeNull();
  expect(estimateCostNano({ ...usage, reasoningTokens: 1000000 })).toBe(10057000000n);
  expect(usage.estimatedCostUsd).toBe(999);
});

it('quantizes before multiplication and falls back to input for missing cache rates', () => {
  const price = { inputPerMTokUsd: 0.0005, outputPerMTokUsd: 0.0004 };
  expect(estimateCostNano({ ...usage, cacheReadTokens: 5 }, price)).toBe(21005n);
});

it.each([-1, NaN, Infinity])('rejects invalid rate %s even for zero tokens', rate => {
  const price = findPrice(usage.model)!;
  for (const key of ['inputPerMTokUsd', 'outputPerMTokUsd', 'cacheReadPerMTokUsd', 'cacheWritePerMTokUsd']) {
    expect(() => estimateCostNano(usage, { ...price, [key]: rate })).toThrow(TypeError);
  }
});
