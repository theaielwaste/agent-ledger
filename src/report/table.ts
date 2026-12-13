import { add, dimensions, emptyTotals, type Dimension, type Totals } from '../analysis/aggregate.js';
import { keyLabel, percent, quote, repoLabel, ROW_LIMIT, usd } from '../analysis/summary.js';
import { WASTE_RULES } from '../analysis/waste.js';
import type { ReportData } from './model.js';

export function filterText(f: ReportData['filters']) {
  return `since=${f.since ?? '-'} until=${f.until ?? '-'} repo=${f.repo.map(quote).join(',') || '-'} provider=${f.provider.join(',') || '-'}`;
}

function text(value: string) {
  return { text: value, sort: value, numeric: false };
}
function num(value: bigint, display = String(value), sort = String(value)) {
  return { text: display, sort, numeric: true };
}
function amounts(t: Totals) {
  const pct = percent(t.wasteNano, t.nano);
  return [num(t.events), num(t.tokens), num(t.nano, usd(t.nano)), num(t.wasteNano, usd(t.wasteNano)),
    num(t.wasteNano, pct, pct.replace('.', '')), num(t.unpriced)];
}

export function dimensionGrid(r: ReportData, dim: Dimension, limit: number) {
  const all = r.groups[dim];
  const two = dim === 'branch' || dim === 'pr';
  const header = [dim.toUpperCase(), ...(two ? ['REPO'] : []),
    'EVENTS', 'TOKENS', 'COST_USD', 'WASTE_USD', 'WASTE_PCT', 'UNPRICED'];
  const rows = all.slice(0, limit).map(g => [
    text(keyLabel(dim, g.key)), ...(two ? [text(repoLabel(g.repoRoot))] : []), ...amounts(g),
  ]);
  const folded = all.length > limit;
  if (folded) {
    const other = all.slice(limit).reduce(add, emptyTotals());
    rows.push([text(`(other ${all.length - limit})`), ...(two ? [text('(various)')] : []), ...amounts(other)]);
  }
  return { header, rows, folded };
}

export function wasteGrid(r: ReportData) {
  const header = ['RULE', 'WASTE_USD', 'TOKENS', 'TOOL', 'BRANCH', 'PR', 'REPO', 'WHEN'];
  const rows = r.topWaste.map(f => [
    text(f.rule), num(f.nano, usd(f.nano)), num(f.tokens), text(quote(f.tool)), text(keyLabel('branch', f.branch)),
    text(keyLabel('pr', f.pr)), text(repoLabel(f.repo)), text(f.timestamp),
  ]);
  return { header, rows, folded: false };
}

export type Grid = ReturnType<typeof dimensionGrid>;
function grid({ header, rows }: Grid) {
  if (!rows.length) return 'none';
  const widths = header.map((name, i) => Math.max(name.length, ...rows.map(row => row[i]!.text.length)));
  const lines = [header, ...rows.map(row => row.map(c => c.text))];
  return lines.map(line => line.map((v, i) => rows[0]![i]!.numeric
    ? v.padStart(widths[i]!) : v.padEnd(widths[i]!)).join('  ').trimEnd()).join('\n');
}

export function renderTable(r: ReportData) {
  const { pricing, totals: t, counts: c, gh } = r;
  const lines = [
    'agent-ledger report',
    `pricing: version=${pricing.version} as_of=${pricing.asOf} (bundled snapshot; estimates only)`,
    'filters: ' + filterText(r.filters),
    `total: events=${t.events} tokens=${t.tokens} tool_calls=${t.toolCalls} cost_usd=${usd(t.nano)} unpriced=${t.unpriced}` +
      ` waste_events=${t.wasteEvents} waste_usd=${usd(t.wasteNano)} waste_pct=${percent(t.wasteNano, t.nano)}`,
    `tokens: input=${c.inputTokens} output=${c.outputTokens} cache_read=${c.cacheReadTokens} cache_write=${c.cacheWriteTokens} reasoning=${c.reasoningTokens}`,
  ];
  for (const rule of WASTE_RULES) {
    const s = r.rules[rule];
    lines.push(`waste_rule ${rule} events=${s.events} sessions=${s.sessions} tokens=${s.tokens} usd=${usd(s.nano)}`);
  }
  const models = r.unpricedModels.slice(0, 10).map(quote);
  lines.push(`unpriced_models: [${models.join(',')}] more=${r.unpricedModels.length - models.length}`);
  for (const d of dimensions) lines.push('', 'By ' + (d === 'pr' ? 'PR' : d), grid(dimensionGrid(r, d, ROW_LIMIT)));
  lines.push('', `Top waste flags (showing ${r.topWaste.length} of ${t.wasteEvents})`, grid(wasteGrid(r)), '',
    gh ? `gh: lookups=${gh.lookups} errors=${gh.errors}` : 'gh: off', '');
  return lines.join('\n');
}
