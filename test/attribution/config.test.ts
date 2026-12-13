import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { DEFAULT_ROLE_RULES, loadRoleConfig, parseRoleConfig } from '../../src/index.js';
import { temp } from '../git/helpers.js';

const read = (name: string) => readFileSync('test/fixtures/config/' + name + '.json', 'utf8');
const invalid = {
  'invalid-json': 'config: invalid JSON',
  'not-object': 'config: expected an object',
  'unknown-key': "config: unknown key 'extra'",
  'proto': "config: unknown key '__proto__'",
  'missing-version': 'version: required',
  'bad-version': 'version: expected 1',
  'bad-type': 'roles[0].match.branch: expected a string',
  'bad-role-name': "roles[0].role: invalid role name 'Builder!' (use lowercase letters, digits and '-', start with a letter, max 32)",
  'missing-role': 'roles[0].role: required',
  'unknown-role-key': "roles[0]: unknown key 'x'",
  'unknown-match-key': "roles[0].match: unknown key 'path'",
  'empty-match': 'roles[0].match: at least one of branch, model, provider is required',
  'bad-provider': 'roles[0].match.provider: expected one of claude-code, codex-cli, opencode',
  'reserved-role': "roles[0].role: 'unmatched' is reserved",
};

it.each(Object.entries(invalid))('reports the exact %s error', (name, error) => {
  expect(parseRoleConfig(read(name))).toEqual({ ok: false, errors: [error] });
});

it('accepts the valid fixture and collects up to twenty errors', () => {
  expect(parseRoleConfig(read('valid'))).toEqual({ ok: true, config: JSON.parse(read('valid')) });
  const result = parseRoleConfig(JSON.stringify({ roles: Array(30).fill({}) }));
  expect(result.ok ? [] : result.errors).toHaveLength(20);
  for (const roles of [null, Array(101).fill({}), ...['', 'a'.repeat(201)].map(model => [{ role: 'a', match: { model } }])]) {
    expect(parseRoleConfig(JSON.stringify({ version: 1, roles })).ok).toBe(false);
  }
});

it('uses defaults only when absent and rejects oversize, invalid UTF-8 and symlinks', () => {
  const root = temp(), path = join(root, '.agent-ledger.json');
  expect(loadRoleConfig(root)).toEqual({ ok: true, source: 'default', path: null,
    config: { version: 1, roles: DEFAULT_ROLE_RULES } });
  writeFileSync(path, '{"version":1}');
  expect(loadRoleConfig(root)).toEqual({ ok: true, source: 'file', path, config: { version: 1, roles: [] } });
  writeFileSync(path, Buffer.from([255]));
  expect(loadRoleConfig(root)).toMatchObject({ ok: false, errors: ['config: unreadable'] });
  writeFileSync(path, 'a'.repeat(70000));
  expect(loadRoleConfig(root)).toMatchObject({ ok: false, errors: ['config: file too large (max 65536 bytes)'] });
  const other = temp();
  symlinkSync(path, join(other, '.agent-ledger.json'));
  expect(loadRoleConfig(other)).toMatchObject({ ok: false, errors: ['config: not a regular file'] });
});
