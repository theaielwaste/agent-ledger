import { basename } from 'node:path';
import { WASTE_RULES, type Analysis, type WasteRule } from '../analysis/index.js';
import type { AttributedEvent } from '../attribution/index.js';
import { PRICING_AS_OF, PRICING_VERSION } from '../cost/index.js';
import { parseFilters } from './filters.js';

function compare(a: bigint | string, b: bigint | string) {
  return a === b ? 0 : a < b ? -1 : 1;
}

export interface ReportData extends Omit<Analysis, 'flags'> {
  pricing: { version: number; asOf: string };
  filters: ReturnType<typeof parseFilters>['echo'];
  gh: { lookups: number; errors: number } | null;
  topWaste: {
    rule: WasteRule; nano: bigint; tokens: bigint; tool: string; session: string;
    timestamp: string; branch: string | null; pr: number | null; repo: string | null;
  }[];
}

export function buildReport(analysis: Analysis, items: readonly AttributedEvent[], filters = parseFilters(),
  gh: ReportData['gh'] = null): ReportData {
  const topWaste = analysis.flags.flatMap((flag, index) => {
    if (!flag) return [];
    const { event, attribution: a } = items[index]!;
    return [{ rule: flag.rule, nano: flag.nano, tokens: flag.tokens, tool: event.provider,
      session: event.sessionId, timestamp: event.timestamp, branch: a.branch, pr: a.pr,
      repo: a.repoRoot === null ? null : basename(a.repoRoot) }];
  });
  // Stable sort preserves the original position for exact ties.
  topWaste.sort((a, b) => compare(b.nano, a.nano) || compare(b.tokens, a.tokens)
    || WASTE_RULES.indexOf(a.rule) - WASTE_RULES.indexOf(b.rule)
    || Date.parse(a.timestamp) - Date.parse(b.timestamp) || compare(a.session, b.session));
  const { counts, totals, rules, groups, unpricedModels, wasteTokens } = analysis;
  return { pricing: { version: PRICING_VERSION, asOf: PRICING_AS_OF }, filters: filters.echo,
    gh, totals, counts, rules, wasteTokens, groups, unpricedModels, topWaste: topWaste.slice(0, 20) };
}
