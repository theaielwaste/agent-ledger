import type { NormalizedEvent, RoleRule } from '../types/index.js';
import { globMatch } from './glob.js';

const prefixes = {
  architect: ['spec', 'plan', 'design', 'architect'],
  builder: ['feat', 'feature', 'fix', 'bugfix', 'hotfix', 'build'],
  reviewer: ['review'],
  tester: ['test', 'tests', 'qa'],
  docs: ['docs', 'doc'],
  maintainer: ['chore', 'ci', 'refactor'],
};

export const DEFAULT_ROLE_RULES: RoleRule[] = Object.entries(prefixes).flatMap(([role, names]) =>
  names.map(name => ({ role, match: { branch: name + '/*' } })));

export function resolveRole(event: Pick<NormalizedEvent, 'branch' | 'model' | 'provider'>,
  rules: readonly RoleRule[]): string | null {
  for (const { role, match } of rules) {
    if (match.provider !== undefined && match.provider !== event.provider) continue;
    if (match.branch !== undefined && (event.branch === null || !globMatch(match.branch, event.branch))) continue;
    if (match.model !== undefined && !globMatch(match.model, event.model)) continue;
    return role;
  }
  return null;
}
