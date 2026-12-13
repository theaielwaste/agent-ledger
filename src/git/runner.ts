import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';
import type { ProviderContext } from '../parsers/types.js';

export const GIT_SUBCOMMANDS = Object.freeze([
  'rev-parse', 'log', 'for-each-ref', 'symbolic-ref', 'rev-list', 'merge-base', 'show-ref', 'cat-file',
] as const);

type Result = { ok: true; stdout: string }
  | { ok: false; reason: 'not-allowed' | 'spawn' | 'exit' | 'timeout' | 'too-large' };

export function validBranch(branch: string) {
  return typeof branch === 'string' && /^[A-Za-z0-9._/@+-]{1,200}$/.test(branch) && !branch.startsWith('-');
}

function execute(program: 'git' | 'gh', args: string[], cwd: string, env: ProviderContext['env'],
  timeout: number, maxBuffer: number): Result {
  if (!env.PATH) return { ok: false, reason: 'spawn' };
  try {
    const child = spawnSync(program, args, {
      cwd, env, shell: false, stdio: 'pipe', windowsHide: true, timeout, maxBuffer, killSignal: 'SIGKILL',
    });
    const code = (child.error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ETIMEDOUT') return { ok: false, reason: 'timeout' };
    if (code === 'ENOBUFS' || child.stdout?.length > maxBuffer) return { ok: false, reason: 'too-large' };
    if (child.error) return { ok: false, reason: 'spawn' };
    if (child.status !== 0) return { ok: false, reason: 'exit' };
    return { ok: true, stdout: child.stdout.toString('utf8') };
  } catch {
    return { ok: false, reason: 'spawn' };
  }
}

// Some otherwise read-only commands accept output files, helpers or ref edits.
// Accept only query arguments, including the fixed formats used by repo.ts.
const queryFlags = new Set(['--show-toplevel', '--verify', '--quiet', '-q', '--first-parent',
  '--format=%(refname)%09%(objectname)', '--format=%H%x09%P%x09%ct%x09%s',
  '--format=%H%x09%ct', '-n', '-t', '-p', '-e', '--is-ancestor']);

function allowed(args: readonly string[]) {
  const [command, ...rest] = args;
  if (!GIT_SUBCOMMANDS.some(name => name === command)) return false;
  if (command === 'symbolic-ref') {
    return rest.length === 2 && rest[0] === '-q' && rest[1] === 'refs/remotes/origin/HEAD';
  }
  return rest.every(arg => typeof arg === 'string' &&
    (queryFlags.has(arg) || /^[A-Za-z0-9_./@+^][A-Za-z0-9_./@+^-]*$/.test(arg)));
}

export function runGit(args: readonly string[], cwd: string, context: ProviderContext,
  options: { timeoutMs?: number } = {}): Result {
  if (!allowed(args)) return { ok: false, reason: 'not-allowed' };
  const env = {
    PATH: context.env.PATH, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull,
    // Deny transports too, including on Git versions without the lazy object guard.
    GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '',
    GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat',
  };
  const ms = options.timeoutMs;
  const timeout = ms && Number.isSafeInteger(ms) && ms > 0 ? Math.min(ms, 10000) : 10000;
  // Local repository config still applies even with global and system config disabled.
  return execute('git', [
    '-c', 'core.fsmonitor=false',
    '-c', 'log.showSignature=false',
    '-c', 'gpg.program=/nonexistent',
    '-c', 'core.sshCommand=false',
    ...args,
  ], cwd, env, timeout, 16 * 1024 * 1024);
}

export function runGh(branch: string, cwd: string, context: ProviderContext): Result {
  if (!validBranch(branch)) return { ok: false, reason: 'not-allowed' };
  const env: ProviderContext['env'] = {
    GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1',
  };
  for (const key of ['PATH', 'HOME', 'XDG_CONFIG_HOME', 'GH_CONFIG_DIR', 'GH_TOKEN',
    'GITHUB_TOKEN', 'GH_HOST', 'GH_ENTERPRISE_TOKEN']) {
    if (context.env[key] !== undefined) env[key] = context.env[key];
  }
  return execute('gh', ['pr', 'list', '--head', branch, '--state', 'all', '--limit', '20',
    '--json', 'number,createdAt,closedAt,mergedAt'], cwd, env, 15000, 1024 * 1024);
}
