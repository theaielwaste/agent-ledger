import type { Provider } from './event.js';

export interface SourceConfig {
  provider: Provider;
  path: string;
}

export interface RoleMatch {
  branch?: string;
  model?: string;
  provider?: Provider;
}

export interface RoleRule {
  role: string;
  match: RoleMatch;
}

export interface ModelPricing {
  inputPerMTokUsd: number;
  outputPerMTokUsd: number;
  cacheReadPerMTokUsd?: number;
  cacheWritePerMTokUsd?: number;
}

export interface AgentLedgerConfig {
  version: 1;
  sources: SourceConfig[];
  repos: string[];
  roles: RoleRule[];
  pricing: Record<string, ModelPricing>;
}

export function createDefaultConfig(): AgentLedgerConfig {
  return { version: 1, sources: [], repos: [], roles: [], pricing: {} };
}
