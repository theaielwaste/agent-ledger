import type { AttributedEvent } from '../attribution/index.js';
import { estimateCostNano, findPrice } from '../cost/index.js';
import { detectWaste, tokenCount, tokenFields, WASTE_RULES } from './waste.js';
import type { AnalysisOptions, WasteFlag, WasteRule } from './waste.js';

export const dimensions = ['tool', 'role', 'branch', 'pr'] as const;
export type Dimension = typeof dimensions[number];
type Key = string | number | null;

export interface Totals {
  events: bigint;
  tokens: bigint;
  toolCalls: bigint;
  nano: bigint;
  unpriced: bigint;
  wasteEvents: bigint;
  wasteNano: bigint;
}

export interface Group extends Totals { key: Key; repoRoot: string | null }
interface RuleTotals { events: bigint; sessions: number; tokens: bigint; nano: bigint }

export interface Analysis {
  totals: Totals;
  counts: Record<typeof tokenFields[number], bigint>;
  wasteTokens: bigint;
  rules: Record<WasteRule, RuleTotals>;
  flags: (WasteFlag | null)[];
  groups: Record<Dimension, Group[]>;
  unpricedModels: string[];
}

export function emptyTotals(): Totals {
  return { events: 0n, tokens: 0n, toolCalls: 0n, nano: 0n, unpriced: 0n, wasteEvents: 0n, wasteNano: 0n };
}

export function add(target: Totals, value: Totals) {
  target.events += value.events;
  target.tokens += value.tokens;
  target.toolCalls += value.toolCalls;
  target.nano += value.nano;
  target.unpriced += value.unpriced;
  target.wasteEvents += value.wasteEvents;
  target.wasteNano += value.wasteNano;
  return target;
}

function compare(a: Key | bigint, b: Key | bigint) {
  if (a === b) return 0;
  if (a === null) return -1;
  return b === null || a > b ? 1 : -1;
}

function ranked(groups: Map<string, Group>) {
  return [...groups.values()].sort((a, b) => compare(b.nano, a.nano) || compare(b.events, a.events)
    || compare(a.key, b.key) || compare(a.repoRoot, b.repoRoot));
}

function record(groups: Map<string, Group>, value: Totals, key: Key, repoRoot: string | null = null) {
  const id = JSON.stringify([repoRoot, key]);
  let group = groups.get(id);
  if (!group) {
    group = { key, repoRoot, ...emptyTotals() };
    groups.set(id, group);
  }
  add(group, value);
}

export interface AnalyzeOptions extends AnalysisOptions {
  keep?: (item: AttributedEvent, index: number) => boolean;
}

export function analyze(items: readonly AttributedEvent[], { price = findPrice, keep }: AnalyzeOptions = {}): Analysis {
  // Resolve a model once so event totals and waste always use the same price.
  const prices = new Map<string, ReturnType<typeof price>>();
  function lookup(model: string) {
    if (!prices.has(model)) prices.set(model, price(model));
    return prices.get(model) ?? null;
  }
  const flags = detectWaste(items, { price: lookup });
  const totals = emptyTotals();
  const counts = { inputTokens: 0n, outputTokens: 0n, cacheReadTokens: 0n, cacheWriteTokens: 0n, reasoningTokens: 0n };
  const tool = new Map<string, Group>(), role = new Map<string, Group>();
  const branch = new Map<string, Group>(), pr = new Map<string, Group>();
  const unpriced = new Set<string>();
  let wasteTokens = 0n;
  items.forEach((item, i) => {
    if (keep && !keep(item, i)) {
      flags[i] = null;
      return;
    }
    const { event, attribution } = item;
    const nano = estimateCostNano(event, lookup(event.model));
    if (nano === null) unpriced.add(event.model);
    const flag = flags[i];
    const value = {
      events: 1n, tokens: tokenCount(event), toolCalls: BigInt(event.toolCalls),
      nano: nano ?? 0n, unpriced: nano === null ? 1n : 0n,
      wasteEvents: flag ? 1n : 0n, wasteNano: flag?.nano ?? 0n,
    };
    add(totals, value);
    for (const field of tokenFields) counts[field] += BigInt(event[field]);
    wasteTokens += flag?.tokens ?? 0n;
    record(tool, value, event.provider);
    record(role, value, event.role);
    record(branch, value, attribution.branch, attribution.repoRoot);
    record(pr, value, attribution.pr, attribution.repoRoot);
  });

  const rules = {} as Record<WasteRule, RuleTotals>;
  for (const rule of WASTE_RULES) {
    const sessions = new Set<string>();
    const sum: RuleTotals = { events: 0n, sessions: 0, tokens: 0n, nano: 0n };
    for (const flag of flags) {
      if (flag?.rule !== rule) continue;
      sum.events++;
      sum.tokens += flag.tokens;
      sum.nano += flag.nano;
      sessions.add(flag.session);
    }
    sum.sessions = sessions.size;
    rules[rule] = sum;
  }
  return { totals, counts, wasteTokens, rules, flags, unpricedModels: [...unpriced].sort(),
    groups: { tool: ranked(tool), role: ranked(role), branch: ranked(branch), pr: ranked(pr) } };
}
