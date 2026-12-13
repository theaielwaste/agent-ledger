import { analyze, formatSummary } from './analysis/index.js';
import { attributeEvents, RoleConfigError } from './attribution/index.js';
import type { NormalizedEvent } from './types/event.js';
import { homedir } from 'node:os';
import { parseClaudeCode, parseCodexCli, parseOpenCode, type ProviderContext } from './parsers/index.js';
import { directory, flags, resolveDirs } from './parsers/paths.js';
import { PROVIDERS } from './types/event.js';
import { parseArgs } from 'node:util';
import { getVersion } from './version.js';

const usage = `agent-ledger
Local-first TypeScript CLI and web reports for AI coding token usage, cost and waste per branch, PR and agent role

Usage: agent-ledger [options]
       agent-ledger scan [--claude-dir <path>] [--codex-dir <path>] [--opencode-dir <path>]

       agent-ledger attribute [--claude-dir <path>] [--codex-dir <path>] [--opencode-dir <path>] [--with-gh]
       agent-ledger cost [--claude-dir <path>] [--codex-dir <path>] [--opencode-dir <path>] [--with-gh]

  scan           Count usage events in local logs
  attribute      Count local Git and role matches
  cost           Estimate cost and quota waste

  -h, --help     Show this help
  -v, --version  Print the version

Runs locally and read-only. Makes no network calls.
Only 'attribute --with-gh' and 'cost --with-gh' may use your own gh CLI to reach the network; it is off by default.
`;

interface Output {
  stdout(text: string): void;
  stderr(text: string): void;
}

const parsers = { 'claude-code': parseClaudeCode, 'codex-cli': parseCodexCli, opencode: parseOpenCode };

async function report(command: 'attribute' | 'cost', dirs: ReturnType<typeof resolveDirs>, io: Output, context: ProviderContext, withGh: boolean) {
  const events: NormalizedEvent[] = [];
  for (const provider of PROVIDERS) {
    const { root, found } = dirs[provider];
    if (found) {
      const parsed = await parsers[provider](root);
      for (const event of parsed.events) events.push(event);
    }
  }
  try {
    const { items, stats: s } = attributeEvents(events, { context, withGh });
    if (command === 'cost') {
      const gh = withGh ? { lookups: s.ghLookups, errors: s.ghErrors } : null;
      io.stdout(formatSummary(analyze(items), gh));
      return 0;
    }
    const roles = Object.keys(s.roles).sort().map(name => name + '=' + s.roles[name]);
    roles.push('unmatched=' + s.unmatched);
    io.stdout(`attribute: events=${s.events} repos=${s.repos}\n` +
      `git: repo=${s.repo} branch=${s.branch} commit=${s.commit} pr=${s.pr} unattributed=${s.unattributed}\n` +
      'roles: ' + roles.join(' ') + '\n' +
      (withGh ? `gh: lookups=${s.ghLookups} errors=${s.ghErrors}\n` : 'gh: off\n'));
    return 0;
  } catch (error) {
    if (!(error instanceof RoleConfigError)) throw error;
    io.stderr('agent-ledger: ' + error.message + '\n');
    return 2;
  }
}

async function scan(dirs: ReturnType<typeof resolveDirs>, io: Output) {
  let total = 0;
  for (const provider of PROVIDERS) {
    const { root, dir, found } = dirs[provider];
    const prefix = `${provider}: dir=${dir}`;
    if (!found) {
      io.stdout(prefix + ' status=not-found\n');
      continue;
    }
    const { stats: s } = await parsers[provider](root);
    total += s.events;
    io.stdout(`${prefix} status=ok files=${s.files} lines=${s.lines} events=${s.events}` +
      ` ignored=${s.ignored} duplicates=${s.duplicates} malformed=${s.malformedJson}` +
      ` invalid=${s.invalidRecord} unreadable=${s.unreadableFiles}\n`);
  }
  io.stdout(`total: events=${total}\n`);
  return 0;
}

export function run(argv: string[], io: Output, context?: ProviderContext) {
  function scanError(reason: string) {
    io.stderr(`agent-ledger: ${reason}\n`);
    return 2;
  }

  function fail(reason: string) {
    io.stderr(`agent-ledger: ${reason}\nTry 'agent-ledger --help'.\n`);
    return 2;
  }

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        'with-gh': { type: 'boolean' },
        'claude-dir': { type: 'string' },
        'codex-dir': { type: 'string' },
        'opencode-dir': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    const reject = argv.includes('scan') || argv.includes('attribute') || argv.includes('cost') ||
      argv.some(arg => flags.some(flag => arg === '--' + flag))
      ? scanError : fail;
    return reject(error instanceof Error ? error.message.split('\n')[0]! : 'invalid option');
  }
  const [command, extra] = parsed.positionals;
  const reports = command === 'attribute' || command === 'cost';
  const readsLogs = command === 'scan' || reports;
  const withGh = parsed.values['with-gh'] === true;
  if (withGh && !reports) return scanError("--with-gh requires the 'attribute' command");
  if (readsLogs && extra !== undefined) return fail(`unknown command '${extra}'`);
  for (const flag of flags) {
    const value = parsed.values[flag];
    if (value === undefined) continue;
    if (!readsLogs) return scanError(`--${flag} requires the 'scan' command`);
    if (!value || !directory(value)) return scanError(`--${flag}: not a directory: ${value}`);
  }
  if (readsLogs && !parsed.values.help && !parsed.values.version) {
    const ctx = context ?? { env: process.env, homedir: homedir(), platform: process.platform };
    const dirs = resolveDirs(parsed.values, ctx);
    return command === 'scan' ? scan(dirs, io) : report(command, dirs, io, ctx, withGh);
  }
  if (command !== undefined && !readsLogs) return fail(`unknown command '${command}'`);
  io.stdout(parsed.values.help || !parsed.values.version ? usage : getVersion() + '\n');
  return 0;
}
