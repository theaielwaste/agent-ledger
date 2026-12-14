import { basename, resolve } from 'node:path';
import { quote } from '../analysis/summary.js';
import type { AttributedEvent } from '../attribution/index.js';
import { PROVIDERS } from '../types/event.js';

export interface FilterOptions {
  since?: string | undefined;
  until?: string | undefined;
  repo?: readonly string[] | undefined;
  provider?: readonly string[] | undefined;
}

function instant(name: 'since' | 'until', value?: string) {
  if (value === undefined) return name === 'since' ? -Infinity : Infinity;
  const iso = value.length === 10 ? value + 'T00:00:00Z' : value;
  const time = Date.parse(iso);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(iso) ||
      !Number.isFinite(time) || new Date(time).toISOString().slice(0, 19) !== iso.slice(0, 19)) {
    throw new Error('--' + name + ': invalid date ' + quote(value) + ' (use YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ)');
  }
  return time + (name === 'until' && value.length === 10 ? 86_399_999 : 0);
}

export function parseFilters(options: FilterOptions = {}, resolvePath: (path: string) => string = resolve) {
  const { since, until } = options;
  const start = instant('since', since), end = instant('until', until);
  if (start > end) throw new Error('--since is after --until');
  const names = new Set<string>(), paths = new Set<string>(), labels = new Set<string>();
  for (const v of new Set(options.repo)) {
    if (!v) throw new Error('--repo: value must not be empty');
    if (v === '.' || v === '..' || /[/\\]/.test(v)) {
      const path = resolvePath(v);
      paths.add(path);
      labels.add(basename(path));
    } else {
      names.add(v);
      labels.add(v);
    }
  }
  const provider = [...new Set(options.provider)];
  for (const v of provider) {
    if (!PROVIDERS.some(p => p === v)) {
      throw new Error('--provider: unknown provider ' + quote(v) + ' (use claude-code, codex-cli or opencode)');
    }
  }
  const echo = { since: since ?? null, until: until ?? null, repo: [...labels], provider };
  return { start, end, names, paths, echo };
}

export type Filters = ReturnType<typeof parseFilters>;

export function keepItem({ event, attribution }: AttributedEvent, filters: Filters) {
  const { start, end, names, paths, echo } = filters;
  const time = Date.parse(event.timestamp);
  const root = attribution.repoRoot;
  return time >= start && time <= end && (!echo.provider.length || echo.provider.includes(event.provider))
    && (!paths.size && !names.size || root !== null && (paths.has(root) || names.has(basename(root))));
}
