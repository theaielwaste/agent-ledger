import type { Provider } from './event.js';

export interface SourceConfig {
  provider: Provider;
  path: string;
}

// Provisional until attribution (T-3) and pricing (T-4) are implemented.
export interface RoleRule {
  role: string;
  pattern: string;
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
