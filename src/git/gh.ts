import type { ProviderContext } from '../parsers/types.js';
import { runGh } from './runner.js';

export interface Pull { number: number; end: number }

export function lookup(branch: string, root: string, context: ProviderContext): Pull[] | null {
  const result = runGh(branch, root, context);
  if (!result.ok) return null;
  try {
    const rows: unknown = JSON.parse(result.stdout);
    if (!Array.isArray(rows)) return null;
    const pulls: Pull[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !Number.isSafeInteger(row.number) || row.number <= 0) continue;
      const date = row.mergedAt ?? row.closedAt;
      if (date != null && typeof date !== 'string') continue;
      const end = date == null ? Infinity : Date.parse(date);
      if (!Number.isNaN(end)) pulls.push({ number: row.number, end });
    }
    return pulls.sort((a, b) => a.end - b.end || a.number - b.number);
  } catch {
    return null;
  }
}
