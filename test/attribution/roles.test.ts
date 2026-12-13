import { expect, it } from 'vitest';
import { DEFAULT_ROLE_RULES, resolveRole } from '../../src/index.js';
import { event } from '../git/helpers.js';

it('maps every default prefix and leaves other branches unmatched', () => {
  const cases = { architect: 'spec plan design architect', builder: 'feat feature fix bugfix hotfix build',
    reviewer: 'review', tester: 'test tests qa', docs: 'docs doc', maintainer: 'chore ci refactor' };
  for (const [role, names] of Object.entries(cases)) {
    for (const name of names.split(' ')) {
      expect(resolveRole(event('/example', name + '/x'), DEFAULT_ROLE_RULES)).toBe(role);
    }
  }
  for (const name of [null, 'main', 'master', 'release/1']) {
    expect(resolveRole(event('/example', name), DEFAULT_ROLE_RULES)).toBeNull();
  }
});

it('uses all criteria and the first matching rule', () => {
  const rules = [{ role: 'one', match: { branch: 'feat/*', provider: 'claude-code' } },
    { role: 'two', match: { model: 'dem?' } }] as const;
  const row = event('/example', 'feat/x');
  expect(resolveRole(row, rules)).toBe('one');
  expect(resolveRole({ ...row, provider: 'opencode' }, rules)).toBe('two');
  expect(resolveRole({ ...row, branch: null }, rules)).toBe('two');
});
