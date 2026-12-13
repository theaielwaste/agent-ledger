import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { attributeEvents, RoleConfigError, validateNormalizedEvent } from '../../src/index.js';
import { context, event, fakeGh, repo } from '../git/helpers.js';

it('replaces defaults, preserves existing roles and validates copies', () => {
  const dir = repo();
  writeFileSync(join(dir, '.agent-ledger.json'), '{"version":1,"roles":[{"role":"scout","match":{"branch":"main"}}]}');
  const input = [event(dir, 'main'), event(dir, 'feat/beta'), { ...event(dir, null), role: 'existing' }];
  const before = structuredClone(input);
  const { items } = attributeEvents(input, { context: context() });
  expect(input).toEqual(before);
  expect(items.map(i => [i.event.role, i.attribution.roleSource])).toEqual([['scout', 'config'], [null, null], ['existing', null]]);
  items.forEach(({ event }, i) => {
    expect(event).not.toBe(input[i]);
    expect(validateNormalizedEvent(event).ok).toBe(true);
  });
});

it('rejects all items before optional lookups on any config error', () => {
  const other = repo();
  const path = join(other, '.agent-ledger.json');
  writeFileSync(path, '{"extra":true}');
  const fake = fakeGh();
  const rows = [event(repo(), 'feat/beta'), event(other, 'main')];
  expect(() => attributeEvents(rows, { context: fake.context, withGh: true })).toThrowError(
    expect.objectContaining({ name: RoleConfigError.name, path, errors: ["config: unknown key 'extra'", 'version: required'] }));
  expect(existsSync(fake.marker)).toBe(false);
});
