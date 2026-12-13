import { History, repoRoot } from '../git/repo.js';
import { validBranch } from '../git/runner.js';
import type { ProviderContext } from '../parsers/types.js';
import { validateNormalizedEvent, type NormalizedEvent, type RoleRule } from '../types/index.js';
import { loadRoleConfig, RoleConfigError } from './config.js';
import { DEFAULT_ROLE_RULES, resolveRole } from './roles.js';

export interface Attribution {
  repoRoot: string | null;
  branch: string | null;
  commit: string | null;
  pr: number | null;
  prSource: 'merge-commit' | 'gh' | null;
  roleSource: 'config' | 'default' | null;
  reasons: string[];
}

export interface AttributedEvent { event: NormalizedEvent; attribution: Attribution }
export interface AttributionStats {
  events: number;
  repos: number;
  repo: number;
  branch: number;
  commit: number;
  pr: number;
  unattributed: number;
  roles: Record<string, number>;
  unmatched: number;
  ghLookups: number;
  ghErrors: number;
}
export interface AttributeOptions { context: ProviderContext; withGh?: boolean }
export interface AttributionResult { items: AttributedEvent[]; stats: AttributionStats }

interface Repository {
  rules: RoleRule[];
  source: 'config' | 'default';
  history?: History;
}

function attributeGit(event: NormalizedEvent, repo: Repository | undefined, a: Attribution,
  options: AttributeOptions, stats: AttributionStats) {
  const { branch, repoRoot } = a;
  if (!repo || !repoRoot) return a.reasons.push('repo-not-found');
  if (branch === null) return a.reasons.push('no-branch');
  if (!validBranch(branch)) return a.reasons.push('invalid-branch-name');
  const history = repo.history ??= new History(repoRoot, options.context);
  const ms = Date.parse(event.timestamp);
  const result = history.localResult(branch, ms);
  if (result.reason) a.reasons.push(result.reason);
  a.commit = result.commit ?? null;
  if (result.pr) {
    a.pr = result.pr;
    a.prSource = 'merge-commit';
  } else if (options.withGh === true && !history.isDefault(branch)) {
    const cached = history.pulls.has(branch);
    const pulls = history.github(branch);
    if (!cached) {
      stats.ghLookups++;
      if (!pulls) stats.ghErrors++;
    }
    if (!pulls) a.reasons.push('gh-error');
    else {
      a.pr = pulls.find(p => p.end >= ms)?.number ?? null;
      if (a.pr !== null) a.prSource = 'gh';
    }
  }
}

export function attributeEvents(events: readonly NormalizedEvent[], options: AttributeOptions): AttributionResult {
  const roots = new Map<string, string | null>();
  const repos = new Map<string, Repository>();
  // Finish config validation before producing any items or starting optional lookups.
  for (const { repoPath } of events) {
    if (roots.has(repoPath)) continue;
    const root = repoRoot(repoPath, options.context);
    roots.set(repoPath, root);
    if (!root || repos.has(root)) continue;
    const loaded = loadRoleConfig(root);
    if (!loaded.ok) throw new RoleConfigError(loaded.path, loaded.errors);
    repos.set(root, { rules: loaded.config.roles, source: loaded.source === 'file' ? 'config' : 'default' });
  }

  const stats: AttributionStats = {
    events: events.length, repos: repos.size, repo: 0, branch: 0, commit: 0, pr: 0,
    unattributed: 0, roles: Object.create(null), unmatched: 0, ghLookups: 0, ghErrors: 0,
  };
  const items = events.map(input => {
    const root = roots.get(input.repoPath) ?? null;
    const repo = root ? repos.get(root) : undefined;
    const role = resolveRole(input, repo?.rules ?? DEFAULT_ROLE_RULES);
    const checked = validateNormalizedEvent({ ...input, role: role ?? input.role });
    const event = checked.ok ? checked.event : { ...input };
    const attribution: Attribution = {
      repoRoot: root, branch: root ? input.branch : null, commit: null, pr: null, prSource: null,
      roleSource: role === null ? null : repo?.source ?? 'default', reasons: [],
    };
    attributeGit(event, repo, attribution, options, stats);
    if (root) stats.repo++;
    else stats.unattributed++;
    if (attribution.branch !== null) stats.branch++;
    if (attribution.commit !== null) stats.commit++;
    if (attribution.pr !== null) stats.pr++;
    if (event.role === null) stats.unmatched++;
    else stats.roles[event.role] = (stats.roles[event.role] ?? 0) + 1;
    return { event, attribution };
  });
  return { items, stats };
}
