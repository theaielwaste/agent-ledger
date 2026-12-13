import { expect, it } from 'vitest';
import { renderJson } from '../../src/index.js';
import { item } from '../analysis/items.js';
import { branches, sample, small } from './sample.js';

it('keeps exact counts, full keys and only repo basenames', () => {
  const row = item(0, { inputTokens: Number.MAX_SAFE_INTEGER, att: { branch: 'x'.repeat(120), repoRoot: '/parent/demo' } });
  const raw = renderJson(sample(row, row));
  const data = JSON.parse(raw);
  expect(raw).toBe(JSON.stringify(data, null, 2) + '\n');
  expect(data.schema).toBe('agent-ledger.report/1');
  expect(data.tokens.input).toBe('18014398509481982');
  expect(data.groups.branch[0]).toMatchObject({ key: 'x'.repeat(120), repo: 'demo' });
  expect(raw).not.toContain('/parent');
});
it('exports exact waste values and session IDs', () => {
  expect(JSON.parse(renderJson(small)).topWaste).toEqual([{ rule: 'retry', usd: '0.000700', tokens: '150',
    tool: 'claude-code', session: 'session', timestamp: '2026-02-01T00:00:30.000Z', branch: 'feat/x', pr: null, repo: 'example' }]);
});
it('caps only flags, ordering ties by session then input position', () => {
  const data = JSON.parse(renderJson(branches(101)));
  expect(data.groups.branch).toHaveLength(101);
  expect(data.topWaste).toHaveLength(20);
  const rows = ['z', 'a'].flatMap(sessionId => [item(0, { sessionId }), item(1, { sessionId })]);
  expect(sample(...rows).topWaste.map(f => f.session)).toEqual(['a', 'z']);
});
