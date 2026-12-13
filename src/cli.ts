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

  scan           Count usage events in local logs

  -h, --help     Show this help
  -v, --version  Print the version

Runs locally and read-only. Makes no network calls.
`;

interface Output {
  stdout(text: string): void;
  stderr(text: string): void;
}

async function scan(dirs: ReturnType<typeof resolveDirs>, io: Output) {
  const parsers = { 'claude-code': parseClaudeCode, 'codex-cli': parseCodexCli, opencode: parseOpenCode };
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

export function run(argv: string[], io: Output): number;
export function run(argv: string[], io: Output, context: ProviderContext): number | Promise<number>;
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
    const reject = argv.includes('scan') || argv.some(arg => flags.some(flag => arg === '--' + flag))
      ? scanError : fail;
    return reject(error instanceof Error ? error.message.split('\n')[0]! : 'invalid option');
  }
  const [command, extra] = parsed.positionals;
  if (command === 'scan' && extra !== undefined) return fail(`unknown command '${extra}'`);
  for (const flag of flags) {
    const value = parsed.values[flag];
    if (value === undefined) continue;
    if (command !== 'scan') return scanError(`--${flag} requires the 'scan' command`);
    if (!value || !directory(value)) return scanError(`--${flag}: not a directory: ${value}`);
  }
  if (command === 'scan' && !parsed.values.help && !parsed.values.version) {
    const dirs = resolveDirs(parsed.values, context ?? {
      env: process.env, homedir: homedir(), platform: process.platform,
    });
    const completion = scan(dirs, io);
    // The existing bin assigns the synchronous return value to process.exitCode.
    // Directory errors are settled above. Pending file reads keep Node alive.
    if (context) return completion;
    return 0;
  }
  if (command !== undefined && command !== 'scan') return fail(`unknown command '${command}'`);
  io.stdout(parsed.values.help || !parsed.values.version ? usage : getVersion() + '\n');
  return 0;
}
