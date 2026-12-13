import { expect, it } from 'vitest';
import { analyze, formatSummary } from '../../src/index.js';
import { item } from './items.js';

it('uses exact big integers and does not modify frozen inputs', () => {
  const row = item(0, { inputTokens: Number.MAX_SAFE_INTEGER, outputTokens: 0 });
  Object.freeze(row.event);
  Object.freeze(row.attribution.reasons);
  Object.freeze(row.attribution);
  const items = Object.freeze([Object.freeze(row), row]);
  const result = analyze(items);
  expect(result.counts.inputTokens).toBe(18014398509481982n);
  expect(result.flags[1]?.tokens).toBe(9007199254740991n);
  expect(formatSummary(result, null)).toContain('total_usd=36028797018.963964 ');
});

it('uses a custom price for both waste and total, rounding half up only at display', () => {
  const price = () => ({ inputPerMTokUsd: 0.5, outputPerMTokUsd: 0 });
  const small = item(0, { inputTokens: 1 });
  const a = analyze([small, small, item(1000, { inputTokens: 1998 })], { price });
  expect(a.totals.nano).toBe(1000000n);
  expect(formatSummary(a, null)).toContain('waste: events=1 tokens=51 usd=0.000001 pct=0.1\n');
});

it('counts distinct sessions per rule, including unpriced repeats', () => {
  const a = item(0), b = item(0, { sessionId: 'b', model: 'unknown' });
  const result = analyze([a, a, a, b, b]);
  expect(result.rules.retry).toEqual({ events: 3n, sessions: 2, tokens: 450n, nano: 1400000n });
  expect(result.totals.unpriced).toBe(2n);
  expect(result.unpricedModels).toEqual(['unknown']);
});

it('keeps full repository identities with deterministic null, text and numeric tie breaks', () => {
  const rows = [
    item(0, { att: { repoRoot: '/b/project', branch: 'a', pr: 10 } }),
    item(0, { att: { repoRoot: '/a/project', branch: 'a', pr: 10 } }),
    item(0, { att: { repoRoot: null, branch: null, pr: null } }),
    item(0, { att: { repoRoot: '/a/project', branch: 'B', pr: 9 } }),
  ];
  const result = analyze(rows);
  expect(result.groups.branch.map(x => [x.key, x.repoRoot])).toEqual([
    [null, null], ['B', '/a/project'], ['a', '/a/project'], ['a', '/b/project'],
  ]);
  expect(result.groups.pr.map(x => x.key)).toEqual([null, 9, 10, 10]);
  const report = formatSummary(result, null);
  expect(report).toContain('branch (none) repo=(none)');
  expect(report).toContain('role (unmatched)');
  expect(report).not.toContain('/a/project');
});

it('caps only rendered rows and reconciles every folded counter', () => {
  const rows = Array.from({ length: 23 }, (_, i) => item(i, {
    inputTokens: 1, outputTokens: 0, toolCalls: 2, att: { branch: 'b' + i },
  }));
  const result = analyze(rows);
  const lines = formatSummary(result, null).split('\n').filter(line => line.startsWith('branch '));
  expect(lines).toHaveLength(21);
  expect(lines.at(-1)).toBe('branch (other 3) repo=(various) events=3 tokens=3 tool_calls=6 cost_usd=0.000006 unpriced=0 waste_events=3 waste_usd=0.000006');
  expect(result.groups.branch).toHaveLength(23);
  expect(result.groups.branch.reduce((n, x) => n + x.nano, 0n)).toBe(result.totals.nano);
});

it('escapes and cuts untrusted labels after grouping and limits distinct model output', () => {
  const name = '"\\\n\x1b\x07' + 'x'.repeat(90);
  const rows = Array.from({ length: 12 }, (_, i) => item(i, {
    model: name + i, role: name, att: { branch: name + i, repoRoot: '/private/' + name },
  }));
  const result = analyze(rows);
  expect(result.unpricedModels).toHaveLength(12);
  expect(result.groups.branch).toHaveLength(12);
  const text = formatSummary(result, null);
  const label = JSON.stringify(name.slice(0, 80));
  expect(text).toContain('branch ' + label + ' repo=' + label);
  expect(text).toContain('role ' + label);
  expect(text).toContain('unpriced_models: [' + Array(10).fill(label).join(',') + '] more=2\n');
  expect(text).not.toContain('/private/');
  expect(text).not.toContain('\x1b');
  expect(text).not.toContain('\x07');
});

it('sorts by descending cost, then event count before key', () => {
  const rows = [item(1, { inputTokens: 1000, att: { branch: 'z' } }),
    item(2, { inputTokens: 450, att: { branch: 'a' } }),
    item(3, { att: { branch: 'b' } }), item(4, { att: { branch: 'b' } })];
  expect(analyze(rows).groups.branch.map(g => g.key)).toEqual(['z', 'b', 'a']);
});
