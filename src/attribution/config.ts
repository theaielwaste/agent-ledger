import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROVIDERS, type RoleRule } from '../types/index.js';
import { DEFAULT_ROLE_RULES } from './roles.js';

type Config = { version: 1; roles: RoleRule[] };
type Invalid = { ok: false; errors: string[] };
type Parsed = { ok: true; config: Config } | Invalid;
type Loaded = { ok: true; source: 'default' | 'file'; path: string | null; config: Config }
  | (Invalid & { path: string });

export class RoleConfigError extends Error {
  constructor(readonly path: string, readonly errors: string[]) {
    super(path + ': ' + errors.join('; '));
    this.name = 'RoleConfigError';
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function excerpt(value: string) {
  return value.slice(0, 40).replace(/\p{Cc}/gu, '?');
}

export function parseRoleConfig(text: string): Parsed {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['config: invalid JSON'] };
  }
  if (!object(input)) return { ok: false, errors: ['config: expected an object'] };
  const errors: string[] = [];
  function error(message: string) {
    if (errors.length < 20) errors.push(message);
  }
  function keys(value: Record<string, unknown>, path: string, allowed: string[]) {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) error(path + ": unknown key '" + excerpt(key) + "'");
    }
  }
  keys(input, 'config', ['version', 'roles']);
  if (input.version === undefined) error('version: required');
  else if (input.version !== 1) error('version: expected 1');
  const roles: RoleRule[] = [];
  const entries = input.roles === undefined ? [] : input.roles;
  if (!Array.isArray(entries)) error('roles: expected an array');
  else if (entries.length > 100) error('roles: at most 100 entries');
  else entries.forEach((entry: unknown, i) => {
    const path = 'roles[' + i + ']';
    if (!object(entry)) return error(path + ': expected an object');
    keys(entry, path, ['role', 'match']);
    const { role, match } = entry;
    if (role === undefined) error(path + '.role: required');
    else if (typeof role !== 'string') error(path + '.role: expected a string');
    else if (role === 'unmatched') error(path + ".role: 'unmatched' is reserved");
    else if (!/^[a-z][a-z0-9-]{0,31}$/.test(role)) {
      error(path + ".role: invalid role name '" + excerpt(role) + "' (use lowercase letters, digits and '-', start with a letter, max 32)");
    }
    const at = path + '.match';
    if (match === undefined) return error(at + ': required');
    if (!object(match)) return error(at + ': expected an object');
    keys(match, at, ['branch', 'model', 'provider']);
    if (!Object.keys(match).length) error(at + ': at least one of branch, model, provider is required');
    for (const key of ['branch', 'model']) {
      const glob = match[key];
      if (glob === undefined) continue;
      if (typeof glob !== 'string') error(at + '.' + key + ': expected a string');
      else if (!glob.length || glob.length > 200) error(at + '.' + key + ': expected 1 to 200 characters');
    }
    if (match.provider !== undefined && !PROVIDERS.some(p => p === match.provider)) {
      error(at + '.provider: expected one of claude-code, codex-cli, opencode');
    }
    if (!errors.length && typeof role === 'string') roles.push({ role, match });
  });
  return errors.length ? { ok: false, errors } : { ok: true, config: { version: 1, roles } };
}

export function loadRoleConfig(repoRoot: string): Loaded {
  const path = resolve(repoRoot, '.agent-ledger.json');
  const fail = (message: string): Loaded => ({ ok: false, path, errors: ['config: ' + message] });
  const limit = 65536;
  try {
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (!info) return { ok: true, source: 'default', path: null, config: { version: 1, roles: DEFAULT_ROLE_RULES } };
    if (!info.isFile()) return fail('not a regular file');
    if (info.size > limit) return fail('file too large (max 65536 bytes)');
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) return fail('not a regular file');
      const bytes = Buffer.alloc(limit + 1);
      let size = 0;
      while (size <= limit) {
        const n = readSync(fd, bytes, size, bytes.length - size, null);
        if (!n) break;
        size += n;
      }
      if (size > limit) return fail('file too large (max 65536 bytes)');
      const result = parseRoleConfig(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
      return result.ok ? { ...result, path, source: 'file' } : { ...result, path };
    } finally {
      closeSync(fd);
    }
  } catch {
    return fail('unreadable');
  }
}
