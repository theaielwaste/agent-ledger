import { expect, it } from 'vitest';
import { createDefaultConfig, type AgentLedgerConfig } from '../src/index.js';

it('creates independent defaults', () => {
  const a = createDefaultConfig();
  const b = createDefaultConfig();
  expect(a).toEqual({ version: 1, sources: [], repos: [], roles: [], pricing: {} });
  expect(a).not.toBe(b);
  for (const key of ['sources', 'repos', 'roles', 'pricing'] as const) {
    expect(a[key]).not.toBe(b[key]);
  }
});

it('supports populated config entries', () => {
  const config: AgentLedgerConfig = {
    version: 1,
    sources: [{ provider: 'opencode', path: '/example/log' }],
    repos: ['/example/repo'],
    roles: [{ role: 'builder', match: { branch: 'feat/*' } }],
    pricing: { demo: { inputPerMTokUsd: 1, outputPerMTokUsd: 2, cacheReadPerMTokUsd: 0 } },
  };
  expect(config.sources[0]?.provider).toBe('opencode');
});
