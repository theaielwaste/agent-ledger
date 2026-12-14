# agent-ledger
Local-first TypeScript CLI and web reports for AI coding token usage, cost and waste per branch, PR and agent role

## Development

Use Node.js 22.13 or newer. Install the pinned development tools with
`npm ci --ignore-scripts`. Run `npm run check` for all four checks in order.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

After building, try `node dist/bin.js --help` or `node dist/bin.js --version`.

## Scanning local logs

Run `agent-ledger scan` (or `node dist/bin.js scan` after building). It prints
the selected directories and counts, including malformed and unreadable inputs.
Scanning is read-only and makes no network calls. Log contents stay private.

| Override | Default search order |
| --- | --- |
| `--claude-dir <path>` | `$CLAUDE_CONFIG_DIR` if set, otherwise `~/.config/claude`, then `~/.claude`. Uses `projects/` when present. |
| `--codex-dir <path>` | `$CODEX_HOME` or `~/.codex`. Uses `sessions/` when present. |
| `--opencode-dir <path>` | `$XDG_DATA_HOME/opencode` or `~/.local/share/opencode`, then `~/Library/Application Support/opencode` on macOS. |

Each override replaces one default. Missing defaults show as `not-found`.
An invalid explicit directory exits with code 2.

- Claude includes thinking in output. Usage inside progress envelopes is omitted.
- Codex excludes archived sessions and records only the starting branch.
- OpenCode reads SQLite and legacy JSON, assumes disjoint token counts and
  omits v2 session tables. WAL databases and databases with journal or shared-memory files count as
  unreadable because even a read-only connection can change those files. Real OpenCode layouts remain unverified.
- Paths are recorded working directories. Cost, role and fork attribution
  are omitted. Symbolic links within the selected roots are skipped.

## Attributing events

Run `agent-ledger attribute` with the same directory flags as `scan`. The four
summary lines count events, Git matches, roles and optional GitHub lookups.
The default is local and read-only. Use Git 2.32 or newer. Global and system
Git configuration are ignored, including ownership exceptions. Missing or
inaccessible repositories count as unattributed.

The first commit at or after an event on its recorded branch is an estimate.
The search checks up to 1,000 commits and 5,000 first-parent history entries.
Claude can record a branch, Codex records its starting branch and OpenCode
has none. Missing branches cannot be matched to commits or pull requests.
Squash and rebase merges have no local merge commit to match. Use
`agent-ledger attribute --with-gh` to let your own authenticated GitHub CLI
query up to 20 pull requests per eligible branch. This sends branch names
to GitHub. Lookup failures leave local matches intact.

### Role rules

By default, branch prefixes select a role. Unmatched events keep their role.

| Role | Prefixes before the slash |
| --- | --- |
| architect | spec, plan, design, architect |
| builder | feat, feature, fix, bugfix, hotfix, build |
| reviewer | review |
| tester | test, tests, qa |
| docs | docs, doc |
| maintainer | chore, ci, refactor |

A regular UTF-8 file named `.agent-ledger.json` at the repository root replaces
the defaults. The first rule matching all its fields wins. For example,

```json
{"version":1,"roles":[{"role":"builder","match":{"branch":"feat/*","provider":"claude-code"}}]}
```

Branch and model patterns are case-sensitive. `*` spans any characters,
including slashes, and `?` matches one character. Provider names match exactly.
Use at most 100 rules and 64 KiB. Invalid configuration stops attribution
with exit code 2. Repositories without a known root use the defaults.

## Cost and waste

Run `agent-ledger cost` after building. It reads the same logs and role rules
as `attribute` and prints a local, read-only report. Use `--claude-dir`,
`--codex-dir` or `--opencode-dir` to choose directories. Only
`agent-ledger cost --with-gh` enables GitHub lookups for this report.

The first lines show estimated spend, token counts, tool calls and possible
waste. Each event appears once per breakdown by tool (provider), role,
branch and pull request. Branches and PRs are grouped by repository, but
only the folder name is displayed. Each breakdown shows the top 20 groups
by spend and combines the rest in an “other” row. Labels print as JSON string literals cut to 80 characters, with control, bidi and line-separator characters escaped as `\uXXXX`.

### Pricing snapshot

Version 1, dated 2026-12-13. Rates are USD per million tokens.

| Model | Input | Output | Cache read | Short-lived cache write |
| --- | ---: | ---: | ---: | ---: |
| claude-fable-5-2 | 8 | 40 | 0.20 | 10 |
| claude-opus-5-5 | 4 | 20 | 0.20 | 5 |
| claude-sonnet-5-5 | 2 | 10 | 0.10 | 2.50 |
| gpt-6.3-astra | 8 | 40 | 0.40 | 10 |
| gpt-6.2-sol | 2 | 10 | 0.10 | 2.50 |
| gpt-6.1-terra | 1 | 5 | 0.05 | 1.25 |
| gpt-6-luna | 0.10 | 0.50 | 0.01 | 0.125 |

The table is bundled and can go stale. Reasoning uses the output rate.
Exact names and names ending in an additional hyphen and eight date digits
match. Unknown and tiered models, including Haiku 5.5, appear as unpriced.
Their tokens count, but their cost is excluded. The report lists up to ten
distinct unpriced names. Prices omit long-lived cache writes, batch and
priority adjustments. Totals use integer nano-dollars before rounding to
six decimals, so displayed rows can differ from totals by rounding.

### How to interpret waste

These heuristics use token counts, time and Git attribution without comparing
prompts. A flag suggests work to investigate. It cannot prove wasted spend.
Within each provider session, the first applicable rule wins.

1. **abandoned-session** counts the whole session when it has at least three
   events and its final event has a known repository and branch, no commit or
   PR, and the reason `no-commit-after-event`. The rule excludes `main` and
   `master` as stand-ins for the default branch.
2. **retry** counts the full cost of a nonempty repeat within 120 seconds
   of the preceding event when the model and all five token counts match.
3. **cache-miss** requires an earlier cache read or write, a gap of at most
   300 seconds since the preceding event, no current cache reads and at least
   5,000 input plus cache-write tokens. Only the excess over the cache-read
   price counts as waste.

The waste percentage uses priced spend. Unpriced events can still trigger
flags and contribute waste tokens.

## Reports and dashboard

Run `agent-ledger report` for cost and waste by tool, role, branch and pull
request. The terminal shows the first 20 groups by spend and combines the
remainder. The 20 largest waste flags can help you investigate retries,
abandoned sessions and cache misses. These flags are heuristics. Costs are
estimates from the bundled 2026-12-13 pricing snapshot. Unpriced events
still count toward usage.

```sh
agent-ledger report --since 2026-02-01 --until 2026-02-07 --repo demo
agent-ledger report --provider claude-code --provider codex-cli --json
agent-ledger report --repo ./demo --repo sample --csv
agent-ledger report --html report.html
agent-ledger report --html report.html --force
agent-ledger serve --port 0 --provider opencode
agent-ledger report --claude-dir ./logs/claude --codex-dir ./logs/codex --opencode-dir ./logs/opencode
agent-ledger report --with-gh
```

Both commands accept the same log directory overrides as `scan`. GitHub
lookups are off by default. With `--with-gh` your own `gh` CLI may contact
GitHub for pull request attribution. Lookup failures are counted.

**Filters apply after waste detection.** A retry can count even when the
earlier event falls outside the window. Use UTC dates (`YYYY-MM-DD`) or
timestamps such as `2026-02-01T12:00:00.500Z`. Both endpoints are inclusive.
Fractional seconds accept 1 to 9 digits, truncated to milliseconds.
A date alone starts at midnight for `--since` and includes the entire day
for `--until`. A repo name matches the exact directory name. Use a path
such as `./demo` for a particular checkout. Repeat `--repo` or `--provider`
to accept any listed value. Different filter types must all match.
Duplicates have no effect. Reports show only repository base names.

Choose one output format per run.

- `--json` prints `agent-ledger.report/1` with full group lists, token totals,
  waste rules, unpriced models and up to 20 flagged events. Counts and
  money are decimal strings to preserve precision.
- `--csv` prints totals and all groups with CRLF line endings. Commas and
  quotes are CSV-escaped. A leading apostrophe guards against spreadsheet
  formula evaluation for cells starting with `=`, `+`, `-` or `@`.
- `--html report.html` creates one self-contained file with mode `0600`,
  inline charts and sortable tables. Each table shows up to 100 groups
  plus a combined row. The page uses a hash-based Content-Security-Policy
  and no external assets. Use `--force` only to replace an existing regular
  file. The writer refuses symlinks, directories and multiply linked files.
  On failure, a newly created file is removed if it still matches the open file,
  but with `--force` the old contents may already have been replaced.

Labels use JSON escaping for controls, with additional escaping for DEL,
C1, line separators, bidi controls, zero-width characters and other invisible
format characters. Terminal and HTML labels stop at
80 UTF-16 units. HTML also escapes markup. JSON and CSV keep full labels.
Reports can expose branch names and project details. **Do not publish them.**

`agent-ledger serve` listens only on `127.0.0.1`, on port 8787 by default.
Use `--port 0` for an available port or choose a port from 1 to 65535.
Open the printed address in a browser. This is a snapshot with no
automatic refresh. Press Ctrl-C to stop and restart to refresh.
There is **no authentication**. Other users and processes on the same
machine can read the page. For a private copy use `report --html` instead.

Exit code `0` means success, `2` indicates invalid options, input directories
or role configuration, and `1` indicates a write or listener failure.
