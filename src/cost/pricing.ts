import type { ModelPricing } from '../types/config.js';

export const PRICING_VERSION = 1;
export const PRICING_AS_OF = '2026-12-13';
export type PricingRow = Readonly<Required<ModelPricing>> & { readonly model: string };

function row(model: string, inputPerMTokUsd: number, outputPerMTokUsd: number,
  cacheReadPerMTokUsd: number, cacheWritePerMTokUsd: number): PricingRow {
  return Object.freeze({ model, inputPerMTokUsd, outputPerMTokUsd, cacheReadPerMTokUsd, cacheWritePerMTokUsd });
}

// 2026-12-13 point-in-time snapshot, update with a new PRICING_VERSION.
// USD per million tokens: input, output, cache read, short-lived cache write.
export const PRICING_TABLE: readonly PricingRow[] = Object.freeze([
  row('claude-fable-5-2', 8, 40, 0.20, 10),
  row('claude-opus-5-5', 4, 20, 0.20, 5),
  row('claude-sonnet-5-5', 2, 10, 0.10, 2.50),
  row('gpt-6.3-astra', 8, 40, 0.40, 10),
  row('gpt-6.2-sol', 2, 10, 0.10, 2.50),
  row('gpt-6.1-terra', 1, 5, 0.05, 1.25),
  row('gpt-6-luna', 0.10, 0.50, 0.01, 0.125),
]);

export function findPrice(model: string): PricingRow | null {
  for (const price of PRICING_TABLE) {
    if (model === price.model) return price;
    if (model.length === price.model.length + 9 && model.startsWith(price.model + '-') &&
        /^[0-9]{8}$/.test(model.slice(-8))) return price;
  }
  return null;
}
