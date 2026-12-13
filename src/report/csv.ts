import { basename } from 'node:path';
import { dimensions, type Totals } from '../analysis/aggregate.js';
import { escapeText, usd } from '../analysis/summary.js';
import type { ReportData } from './model.js';

function cell(value: string | number | null) {
  if (typeof value !== 'string') return String(value ?? '');
  let text = escapeText(value).slice(1, -1);
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return /[",]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function amounts(t: Totals) {
  return [t.events, t.tokens, t.toolCalls, usd(t.nano), t.unpriced, t.wasteEvents, usd(t.wasteNano)].join(',');
}

export function renderCsv(r: ReportData) {
  const lines = ['dimension,key,repo,events,tokens,tool_calls,cost_usd,unpriced,waste_events,waste_usd',
    'total,,,' + amounts(r.totals)];
  for (const dim of dimensions) {
    for (const g of r.groups[dim]) {
      lines.push([dim, cell(g.key), cell(g.repoRoot === null ? null : basename(g.repoRoot)), amounts(g)].join(','));
    }
  }
  return lines.join('\r\n') + '\r\n';
}
