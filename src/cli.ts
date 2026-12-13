import { parseArgs } from 'node:util';
import { getVersion } from './version.js';

const usage = `agent-ledger
Local-first TypeScript CLI and web reports for AI coding token usage, cost and waste per branch, PR and agent role

Usage: agent-ledger [options]

  -h, --help     Show this help
  -v, --version  Print the version

Runs locally and read-only. Makes no network calls.
`;

interface Output {
  stdout(text: string): void;
  stderr(text: string): void;
}

export function run(argv: string[], io: Output): number {
  function fail(reason: string) {
    io.stderr(`agent-ledger: ${reason}\nTry 'agent-ledger --help'.\n`);
    return 2;
  }

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message.split('\n')[0]! : 'invalid option');
  }
  const [command] = parsed.positionals;
  if (command !== undefined) return fail(`unknown command '${command}'`);
  io.stdout(parsed.values.help || !parsed.values.version ? usage : getVersion() + '\n');
  return 0;
}
