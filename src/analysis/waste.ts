import type { AttributedEvent, Attribution } from '../attribution/index.js';
import type { ModelPricing, NormalizedEvent } from '../types/index.js';
import { estimateCostNano, findPrice } from '../cost/index.js';
import { nanoRates } from '../cost/estimate.js';

const MIN_SESSION_EVENTS = 3;
const RETRY_MS = 120_000;
const CACHE_GAP_MS = 300_000;
const MIN_CONTEXT = 5000n;

export const WASTE_RULES = ['abandoned-session', 'retry', 'cache-miss'] as const;
export type WasteRule = typeof WASTE_RULES[number];
export interface WasteFlag { rule: WasteRule; tokens: bigint; nano: bigint; session: string }
export interface AnalysisOptions { price?: (model: string) => ModelPricing | null }

export const tokenFields = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'] as const;

export function tokenCount(event: NormalizedEvent) {
  return tokenFields.reduce((sum, key) => sum + BigInt(event[key]), 0n);
}

function abandoned(last: Attribution) {
  return last.repoRoot !== null && last.branch !== null && last.branch !== 'main' && last.branch !== 'master'
    && last.commit === null && last.pr === null && last.reasons.includes('no-commit-after-event');
}

function premium(event: NormalizedEvent, price: ModelPricing | null) {
  if (price === null) return 0n;
  const { input, read, write } = nanoRates(price);
  const extra = BigInt(event.inputTokens) * (input - read) + BigInt(event.cacheWriteTokens) * (write - read);
  return extra > 0n ? extra : 0n;
}

interface Entry { index: number; time: number; item: AttributedEvent }

export function detectWaste(items: readonly AttributedEvent[], { price = findPrice }: AnalysisOptions = {}): (WasteFlag | null)[] {
  const flags: (WasteFlag | null)[] = Array(items.length).fill(null);
  const sessions = new Map<string, Entry[]>();
  items.forEach((item, index) => {
    const { provider, sessionId, timestamp } = item.event;
    const session = provider + '\0' + sessionId;
    const entries = sessions.get(session) ?? [];
    entries.push({ index, time: Date.parse(timestamp), item });
    sessions.set(session, entries);
  });

  for (const [session, entries] of sessions) {
    // Sort a private list, keeping the output aligned with the original event indices.
    entries.sort((a, b) => a.time - b.time || a.index - b.index);
    const lost = entries.length >= MIN_SESSION_EVENTS && abandoned(entries.at(-1)!.item.attribution);
    let cached = false;
    let previous: Entry | undefined;
    for (const current of entries) {
      const { index, time, item: { event } } = current;
      const gap = previous ? time - previous.time : Infinity;
      const prior = previous?.item.event;
      const tokens = tokenCount(event);
      const retry = prior && gap >= 0 && gap <= RETRY_MS && tokens > 0n && prior.model === event.model
        && tokenFields.every(key => event[key] === prior[key]);
      if (lost || retry) {
        flags[index] = { rule: lost ? 'abandoned-session' : 'retry', tokens, session,
          nano: estimateCostNano(event, price(event.model)) ?? 0n };
      } else if (cached && gap >= 0 && gap <= CACHE_GAP_MS && event.cacheReadTokens === 0) {
        const context = BigInt(event.inputTokens) + BigInt(event.cacheWriteTokens);
        if (context >= MIN_CONTEXT) {
          flags[index] = { rule: 'cache-miss', tokens: context, session, nano: premium(event, price(event.model)) };
        }
      }
      cached ||= event.cacheReadTokens > 0 || event.cacheWriteTokens > 0;
      previous = current;
    }
  }
  return flags;
}
