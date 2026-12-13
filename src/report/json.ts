import { basename } from 'node:path';
import { WASTE_RULES, type Totals, type Group } from '../analysis/index.js';
import { escapeHazards, percent, usd } from '../analysis/summary.js';
import type { ReportData } from './model.js';

function totals(t: Totals) {
  return { events: String(t.events), tokens: String(t.tokens), toolCalls: String(t.toolCalls),
    costUsd: usd(t.nano), unpriced: String(t.unpriced), wasteEvents: String(t.wasteEvents),
    wasteUsd: usd(t.wasteNano), wastePct: percent(t.wasteNano, t.nano) };
}

function group(g: Group) {
  return { key: g.key, repo: g.repoRoot === null ? null : basename(g.repoRoot), ...totals(g) };
}

export function renderJson(r: ReportData) {
  const { counts: c, groups: g, pricing, filters, gh, unpricedModels } = r;
  const rules = WASTE_RULES.map(rule => {
    const t = r.rules[rule];
    return { rule, events: String(t.events), sessions: String(t.sessions), tokens: String(t.tokens), usd: usd(t.nano) };
  });
  const data = {
    schema: 'agent-ledger.report/1', pricing, filters, gh, totals: totals(r.totals),
    tokens: { input: String(c.inputTokens), output: String(c.outputTokens), cacheRead: String(c.cacheReadTokens),
      cacheWrite: String(c.cacheWriteTokens), reasoning: String(c.reasoningTokens) },
    waste: { tokens: String(r.wasteTokens), rules }, unpricedModels,
    groups: { tool: g.tool.map(group), role: g.role.map(group), branch: g.branch.map(group), pr: g.pr.map(group) },
    topWaste: r.topWaste.map(({ rule, nano, tokens, ...rest }) => ({ rule, usd: usd(nano), tokens: String(tokens), ...rest })),
  };
  return escapeHazards(JSON.stringify(data, null, 2)) + '\n';
}
