import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { quote } from './analysis/summary.js';
import { buildReport, cspOf, keepItem, parseFilters, renderCsv, renderHtml, renderJson, renderTable,
  writeHtmlFile, type Filters, type FilterOptions } from './report/index.js';
import { validateHtmlPath } from './report/write.js';
import { startServer } from './serve/server.js';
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
       agent-ledger report [--json | --csv | --html <path> [--force]] [filters] [--claude-dir <path>] [--codex-dir <path>] [--opencode-dir <path>] [--with-gh]
       agent-ledger serve [--port <n>] [filters] [--claude-dir <path>] [--codex-dir <path>] [--opencode-dir <path>] [--with-gh]

  scan           Count usage events in local logs
  attribute      Count local Git and role matches
  cost           Estimate cost and quota waste
  report         Print cost and waste tables, or --json, --csv or --html <path>
  serve          Show the report in a browser, on 127.0.0.1 only
  filters        --since <date> --until <date> --repo <name-or-path> --provider <name>

  -h, --help     Show this help
  -v, --version  Print the version

Runs locally and read-only. Makes no network calls.
Only 'attribute --with-gh' and 'cost --with-gh' may use your own gh CLI to reach the network; it is off by default.
'report --with-gh' and 'serve --with-gh' may do the same.
'serve' listens on 127.0.0.1 only and makes no outgoing calls.
'report --html' writes only the file you name.
`;

interface Output {
  stdout(text: string): void;
  stderr(text: string): void;
}

const parsers = { 'claude-code': parseClaudeCode, 'codex-cli': parseCodexCli, opencode: parseOpenCode };

interface Options extends FilterOptions {
  json?: boolean | undefined;
  csv?: boolean | undefined;
  html?: string | undefined;
  force?: boolean | undefined;
  port?: string | undefined;
}

function validate(command: string | undefined, opts: Options) {
  for (const key of ['json', 'csv', 'html', 'force'] as const) {
    if (opts[key] !== undefined && command !== 'report') throw new Error(`--${key} requires the 'report' command`);
  }
  if (opts.port !== undefined && command !== 'serve') throw new Error("--port requires the 'serve' command");
  for (const key of ['since', 'until', 'repo', 'provider'] as const) {
    if (opts[key] !== undefined && command !== 'report' && command !== 'serve') {
      throw new Error(`--${key} requires the 'report' or 'serve' command`);
    }
  }
  if (opts.json && opts.csv) throw new Error('--json and --csv cannot be combined');
  if (opts.html !== undefined && (opts.json || opts.csv)) throw new Error('--html cannot be combined with --json or --csv');
  if (opts.force && opts.html === undefined) throw new Error('--force requires --html');
  const filters = parseFilters(opts, path => {
    try { return realpathSync(path); } catch { return resolve(path); }
  });
  if (opts.port !== undefined && (!/^[0-9]{1,5}$/.test(opts.port) || Number(opts.port) > 65535)) {
    throw new Error(`--port: invalid port ${quote(opts.port)} (use 0-65535)`);
  }
  if (opts.html !== undefined) validateHtmlPath(opts.html, opts.force ?? false);
  return filters;
}

function errorCode(error: unknown) {
  return (error as NodeJS.ErrnoException).code ?? 'UNKNOWN';
}

async function serve(html: string, port: number, io: Output, signal?: AbortSignal) {
  if (signal?.aborted) return 0;
  let server;
  try {
    server = await startServer({ port, html, csp: cspOf(html) });
  } catch (error) {
    io.stderr(`agent-ledger: serve: cannot listen on 127.0.0.1:${port}: ${errorCode(error)}\n`);
    return 1;
  }
  try {
    io.stdout(`serve: listening on http://127.0.0.1:${server.port}/ (press Ctrl-C to stop)\n`);
    await new Promise<void>(resolve => {
      if (signal?.aborted) resolve();
      else signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  } finally {
    await server.close();
  }
  return 0;
}

async function load(dirs: ReturnType<typeof resolveDirs>, context: ProviderContext, withGh: boolean) {
  const events: NormalizedEvent[] = [];
  for (const provider of PROVIDERS) {
    const { root, found } = dirs[provider];
    if (found) {
      const parsed = await parsers[provider](root);
      for (const event of parsed.events) events.push(event);
    }
  }
  return attributeEvents(events, { context, withGh });
}

async function report(command: 'attribute' | 'cost' | 'report' | 'serve', dirs: ReturnType<typeof resolveDirs>,
  io: Output, context: ProviderContext, withGh: boolean, opts: Options, filters: Filters, signal?: AbortSignal) {
  try {
    const { items, stats: s } = await load(dirs, context, withGh);
    const gh = withGh ? { lookups: s.ghLookups, errors: s.ghErrors } : null;
    if (command === 'report' || command === 'serve') {
      const analysis = analyze(items, { keep: item => keepItem(item, filters) });
      const data = buildReport(analysis, items, filters, gh);
      if (command === 'serve') return serve(renderHtml(data), Number(opts.port ?? 8787), io, signal);
      if (opts.html !== undefined) {
        const html = renderHtml(data);
        try {
          const bytes = writeHtmlFile(opts.html, html, opts.force);
          io.stdout(`html: wrote ${quote(opts.html)} bytes=${bytes}\n`);
        } catch (error) {
          io.stderr(`agent-ledger: --html: cannot write ${quote(opts.html)}: ${errorCode(error)}\n`);
          return 1;
        }
      } else {
        io.stdout(opts.json ? renderJson(data) : opts.csv ? renderCsv(data) : renderTable(data));
      }
      return 0;
    }
    if (command === 'cost') {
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

export function run(argv: string[], io: Output, context?: ProviderContext, signal?: AbortSignal) {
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
        json: { type: 'boolean' }, csv: { type: 'boolean' }, force: { type: 'boolean' },
        html: { type: 'string' }, port: { type: 'string' },
        since: { type: 'string' }, until: { type: 'string' },
        repo: { type: 'string', multiple: true }, provider: { type: 'string', multiple: true },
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
      argv.includes('report') || argv.includes('serve') ||
      argv.some(arg => flags.some(flag => arg === '--' + flag))
      ? scanError : fail;
    return reject(error instanceof Error ? error.message.split('\n')[0]! : 'invalid option');
  }
  const [command, extra] = parsed.positionals;
  let filters;
  try {
    filters = validate(command, parsed.values);
  } catch (error) {
    if (parsed.values.html !== undefined && (error as NodeJS.ErrnoException).code) {
      io.stderr(`agent-ledger: --html: cannot write ${quote(parsed.values.html)}: ${errorCode(error)}\n`);
      return 1;
    }
    return scanError(error instanceof Error ? error.message : 'invalid option');
  }
  const reports = command === 'attribute' || command === 'cost' || command === 'report' || command === 'serve';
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
    return command === 'scan' ? scan(dirs, io) : report(command, dirs, io, ctx, withGh, parsed.values, filters, signal);
  }
  if (command !== undefined && !readsLogs) return fail(`unknown command '${command}'`);
  io.stdout(parsed.values.help || !parsed.values.version ? usage : getVersion() + '\n');
  return 0;
}
