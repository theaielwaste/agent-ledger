import { basename } from 'node:path';
import { PRICING_AS_OF, PRICING_VERSION } from '../cost/index.js';
import { add, dimensions, emptyTotals } from './aggregate.js';
import type { Analysis, Dimension, Group, Totals } from './aggregate.js';
import { WASTE_RULES } from './waste.js';

export const ROW_LIMIT = 20;
const MODEL_LIMIT = 10;

export function quote(value: string): string {
  return escapeText(value.slice(0, 80));
}

export function escapeText(value: string): string {
  return escapeHazards(JSON.stringify(value));
}

export function escapeHazards(text: string): string {
  // JSON escapes encode UTF-16 units, including both halves of an astral tag.
  return text.replace(/[\u007f-\u009f\u2028\u2029\p{Cf}]/gu, char =>
    char.split('').map(unit => '\\u' + unit.charCodeAt(0).toString(16).padStart(4, '0')).join(''),
  );
}

export function usd(nano: bigint) {
  const micro = (nano + 500n) / 1000n;
  return (micro / 1000000n) + '.' + String(micro % 1000000n).padStart(6, '0');
}

export function percent(waste: bigint, total: bigint) {
  const tenths = total === 0n ? 0n : (waste * 2000n + total) / (2n * total);
  return (tenths / 10n) + '.' + (tenths % 10n);
}

export function keyLabel(dim: Dimension, key: Group['key']) {
  if (key === null) return dim === 'role' ? '(unmatched)' : '(none)';
  return typeof key === 'number' ? '#' + key : quote(key);
}

export function repoLabel(repoRoot: string | null) {
  return repoRoot === null ? '(none)' : quote(basename(repoRoot));
}

function label(dim: Dimension, { key, repoRoot }: Group) {
  return keyLabel(dim, key) + (dim === 'branch' || dim === 'pr' ? ' repo=' + repoLabel(repoRoot) : '');
}

function row(dim: Dimension, name: string, t: Totals) {
  return `${dim} ${name} events=${t.events} tokens=${t.tokens} tool_calls=${t.toolCalls} cost_usd=${usd(t.nano)}` +
    ` unpriced=${t.unpriced} waste_events=${t.wasteEvents} waste_usd=${usd(t.wasteNano)}`;
}

export function formatSummary(analysis: Analysis, gh: { lookups: number; errors: number } | null): string {
  const { totals: t, counts: c, wasteTokens, rules, groups, unpricedModels } = analysis;
  const lines = [
    `cost: events=${t.events} priced=${t.events - t.unpriced} unpriced=${t.unpriced} total_usd=${usd(t.nano)}` +
      ` pricing_version=${PRICING_VERSION} pricing_as_of=${PRICING_AS_OF}`,
    `tokens: input=${c.inputTokens} output=${c.outputTokens} cache_read=${c.cacheReadTokens}` +
      ` cache_write=${c.cacheWriteTokens} reasoning=${c.reasoningTokens} tool_calls=${t.toolCalls}`,
    `waste: events=${t.wasteEvents} tokens=${wasteTokens} usd=${usd(t.wasteNano)} pct=${percent(t.wasteNano, t.nano)}`,
  ];
  for (const rule of WASTE_RULES) {
    const r = rules[rule];
    lines.push(`waste_rule ${rule} events=${r.events} sessions=${r.sessions} tokens=${r.tokens} usd=${usd(r.nano)}`);
  }
  const models = unpricedModels.slice(0, MODEL_LIMIT).map(quote);
  lines.push(`unpriced_models: [${models.join(',')}] more=${unpricedModels.length - models.length}`);
  for (const dim of dimensions) {
    const all = groups[dim];
    for (const group of all.slice(0, ROW_LIMIT)) lines.push(row(dim, label(dim, group), group));
    if (all.length > ROW_LIMIT) {
      const repo = dim === 'branch' || dim === 'pr' ? ' repo=(various)' : '';
      const rest = all.slice(ROW_LIMIT).reduce(add, emptyTotals());
      lines.push(row(dim, `(other ${all.length - ROW_LIMIT})` + repo, rest));
    }
  }
  lines.push(gh ? `gh: lookups=${gh.lookups} errors=${gh.errors}` : 'gh: off');
  return lines.join('\n') + '\n';
}
