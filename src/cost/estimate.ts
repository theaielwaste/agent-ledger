import type { ModelPricing, NormalizedEvent } from '../types/index.js';
import { findPrice } from './pricing.js';

function rate(value: number): bigint {
  if (!Number.isFinite(value) || value < 0) throw new TypeError('Expected a finite non-negative token rate');
  return BigInt(Math.round(value * 1000));
}

export function nanoRates(price: ModelPricing) {
  const { inputPerMTokUsd, outputPerMTokUsd, cacheReadPerMTokUsd = inputPerMTokUsd,
    cacheWritePerMTokUsd = inputPerMTokUsd } = price;
  return {
    input: rate(inputPerMTokUsd), output: rate(outputPerMTokUsd),
    read: rate(cacheReadPerMTokUsd), write: rate(cacheWritePerMTokUsd),
  };
}

export function estimateCostNano(event: NormalizedEvent,
  price: ModelPricing | null = findPrice(event.model)): bigint | null {
  if (price === null) return null;
  const rates = nanoRates(price);
  return BigInt(event.inputTokens) * rates.input
    + (BigInt(event.outputTokens) + BigInt(event.reasoningTokens)) * rates.output
    + BigInt(event.cacheReadTokens) * rates.read + BigInt(event.cacheWriteTokens) * rates.write;
}

export function estimateCostUsd(event: NormalizedEvent, price?: ModelPricing | null): number | null {
  const nano = estimateCostNano(event, price);
  return nano === null ? null : Number(nano) / 1e9;
}
