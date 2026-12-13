import { lstatSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ProviderContext } from './types.js';

export function directory(path: string, follow = true) {
  try {
    return (follow ? statSync(path) : lstatSync(path)).isDirectory();
  } catch {
    return false;
  }
}

export function source(root: string, name: string) {
  const child = join(root, name);
  return directory(child, false) ? child : root;
}

export const flags = ['claude-dir', 'codex-dir', 'opencode-dir'] as const;
type Flags = Partial<Record<typeof flags[number], string | undefined>>;

export function resolveDirs(options: Flags, { env, homedir, platform }: ProviderContext) {
  function choose(flag: typeof flags[number], defaults: string[], child?: string) {
    const path = options[flag];
    const explicit = path !== undefined;
    const roots = (explicit ? [path] : defaults).map(value => resolve(value));
    const found = roots.find(root => directory(root));
    const root = found ?? roots[0]!;
    return { root, dir: found && child ? source(root, child) : root, explicit, found: !!found };
  }
  const open = [join(env.XDG_DATA_HOME || join(homedir, '.local/share'), 'opencode')];
  if (platform === 'darwin') open.push(join(homedir, 'Library/Application Support/opencode'));
  return {
    'claude-code': choose('claude-dir', env.CLAUDE_CONFIG_DIR ? [env.CLAUDE_CONFIG_DIR]
      : [join(homedir, '.config/claude'), join(homedir, '.claude')], 'projects'),
    'codex-cli': choose('codex-dir', [env.CODEX_HOME || join(homedir, '.codex')], 'sessions'),
    opencode: choose('opencode-dir', open),
  };
}
