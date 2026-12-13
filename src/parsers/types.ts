import type { NormalizedEvent } from '../types/event.js';

export interface ParseStats {
  files: number;
  lines: number;
  events: number;
  ignored: number;
  duplicates: number;
  malformedJson: number;
  invalidRecord: number;
  unreadableFiles: number;
}

export interface ParseResult {
  events: NormalizedEvent[];
  stats: ParseStats;
}

export interface ProviderContext {
  env: Record<string, string | undefined>;
  homedir: string;
  platform: string;
}
