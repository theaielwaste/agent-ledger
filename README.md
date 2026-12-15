# agent-ledger
Local-first TypeScript CLI and web reports for AI coding token usage, cost and waste per branch, PR and agent role

## Getting started

Follow these steps to install agent-ledger and see your first cost report, even if you've never used an AI coding tool.

### What you need

- A terminal is a window where you type commands. Press Enter after each line.
- Node.js runs JavaScript programs outside a web browser.
  Get [Node.js](https://nodejs.org/) version 22.13 or newer.
- npm comes with Node.js. It downloads the tools a project needs.
- [Git](https://git-scm.com/) copies code and tracks changes.
  Run `git --version` in your terminal to check that Git prints a version number.

### Step 1: Check your Node.js version

```sh
node --version
```

Look for a number starting with v, such as `v22.13.0`.
If it's below 22.13 or you see `command not found`, install or update Node.js.
Open a new terminal window and check again.

### Step 2: Get the code

```sh
git clone https://github.com/theaielwaste/agent-ledger.git
cd agent-ledger
```

The first command copies the repository (the project code and its history)
into a new folder called `agent-ledger`.
`cd` (change directory) moves your terminal into that folder.
Run every remaining command from inside this folder.

### Step 3: Install the project tools

```sh
npm ci --ignore-scripts
```

npm downloads the exact versions listed in `package-lock.json`.
It puts them in a folder called `node_modules`.
The `--ignore-scripts` option stops those packages from running extra setup programs.
Look for a short summary of the packages added.

### Step 4: Build the program

```sh
npm run build
```

The project uses TypeScript, a language based on JavaScript.
Building turns the code into plain JavaScript in a new folder called `dist`.
A successful build prints little or nothing.

### Step 5: Check that it runs

```sh
node dist/bin.js --version
node dist/bin.js --help
```

The first command prints one version number, such as `0.1.0`.
The help screen lists the commands and their options.

The build doesn't add a command to your terminal.
When this README says `agent-ledger scan`, type `node dist/bin.js scan`.

### Step 6: Read your first cost report

These commands only read local logs, the records your AI coding tools keep.
They make no network calls.

```sh
node dist/bin.js scan
```

The scan counts events. Each event records one AI reply.
You'll see one line per tool, in order:
Claude Code (`claude-code`), Codex CLI (`codex-cli`) and OpenCode (`opencode`).
Look for `status=ok` when the scan finds the tool's folder.
A missing default folder gives `status=not-found`.
The last line starts with `total: events=` followed by the count.

If you've never used these tools, expect `status=not-found` for each tool.
With no logs, every count is zero. That's normal.
An exit code of 0 means the scan succeeded.

```sh
node dist/bin.js cost
```

The first line starts with `cost:` and shows the event count.
Look for `total_usd` to see your estimated cost in US dollars.
The estimate uses tokens, small pieces of text that AI services count for billing.
This is an estimate. Your actual bill may differ.

The next lines break down token counts, tool calls (actions the AI requested)
and possible waste. A waste flag is a hint that a reply may have cost money for little result.
It cannot prove waste. See the [glossary](#cost-and-waste) for definitions.

```sh
node dist/bin.js report
```

You'll see the same totals, then four tables showing cost and possible waste.
Their headings are `By tool`, `By role`, `By branch` and `By PR`.
A branch is a separate line of work.
PR stands for pull request, a proposal to merge changes.
An empty table says `none`.

Reports can show branch names and project details. **Do not publish them.**

### No logs yet? Try the sample logs

These commands point to made-up logs included with the project.

```sh
node dist/bin.js scan --claude-dir test/fixtures/claude --codex-dir test/fixtures/codex --opencode-dir test/fixtures/opencode
node dist/bin.js cost --claude-dir test/fixtures/claude --codex-dir test/fixtures/codex --opencode-dir test/fixtures/opencode
node dist/bin.js report --claude-dir test/fixtures/claude --codex-dir test/fixtures/codex --opencode-dir test/fixtures/opencode
```

The scan finds a few events, and the report tables now have rows.
Why does the cost still show zero dollars?
The sample logs use made-up model names with no price in the table.
The summary marks those events as `unpriced`.
Their tokens count, but the estimate leaves out their cost.

### If something goes wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| `command not found` | Your terminal can't find Node.js, npm or Git. | Install the missing tool and open a new terminal window. |
| `Cannot find module` | You're in the wrong folder or haven't built the program (exit code 1). | From the folder where you cloned the project, run `cd agent-ledger`, then `npm run build`. |
| `not a directory` | A folder you specified doesn't exist (exit code 2). | Check the folder name and run the command again from the project folder. |
| `unknown command` | The command name has a typo (exit code 2). | Run `node dist/bin.js --help` to check the spelling. |

### What to read next

- [Scanning local logs](#scanning-local-logs) shows where to find your logs.
- [Cost and waste](#cost-and-waste) explains the estimates and flags.
- [Reports and dashboard](#reports-and-dashboard) shows how to explore your results.
- [Development](#development) lists the checks to run when changing the code.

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

You can estimate what your AI coding tools cost and see which work deserves a closer look.

- **Token**: A small piece of text that AI services count and bill for.
  At the same rate, more tokens cost more.
- **Model**: The specific AI system you use, such as `claude-opus-5-5`.
  Prices vary by model.
- **Input tokens**: Text you or your coding tool send to the model.
- **Output tokens**: Text the model writes back. The estimate also prices
  reasoning (the model's internal work) at the output rate.
- **Cache read**: The model reuses text stored earlier.
  This costs much less than sending the same text as ordinary input.
- **Cache write**: The model stores text for reuse.
  This costs a little more than ordinary input.
- **AI cost** (also called spend): An estimate in US dollars (USD).
  The tool multiplies each token count by its bundled price.
  Your actual bill may differ.
- **Provider**: The coding tool that wrote the log, `claude-code`,
  `codex-cli` or `opencode`. Reports call this column “tool”.
- **Session**: One continuous conversation with a single provider.
- **Tool call**: An action the AI asks a tool to perform, such as
  editing a file or running a command.
- **Event**: One model reply in the log, including token counts and tool calls.
- **Unpriced**: The table has no price for the model.
  Its tokens still count, but the estimate leaves out its cost.
- **Waste flag**: A hint that an event may have cost money for little result.
  A flag cannot prove waste.
- **Abandoned session**: A conversation ends on a project branch with
  no matching saved change or request to merge the work.
- **Retry**: A reply looks like a repeat because the model and token counts
  match the previous reply.
- **Cache miss**: A large request uses no stored text even though the
  session used the cache earlier.

### Read your cost summary

After building, run `agent-ledger cost` for a local, read-only report.
It uses the same logs and role rules as `attribute`.
Choose log folders with `--claude-dir`, `--codex-dir` or `--opencode-dir`.
Only `agent-ledger cost --with-gh` enables GitHub lookups for this summary.

The first lines show estimated spend, token counts, tool calls and possible waste.
Each event appears once in each breakdown by tool, role, branch or pull request.
A branch is a line of work in a project.
A pull request (PR) asks to merge changes.
The report groups branches and PRs by repository (the project under Git).
It shows only the folder name.

Each breakdown lists the top 20 groups by spend.
An “other” row combines the rest.
Labels appear as JSON strings (quoted text for programs), cut to 80 characters.
The report shows special characters as `\uXXXX` codes.
These include control characters, line separators and bidi controls
(characters that change text direction).

### Pricing snapshot

You can use this table to see how the estimate changes with the model and the kind of token.

Version 1 is dated 2026-12-13. Rates are USD per million tokens.
The bundled table can go stale.

| Model | Input | Output | Cache read | Short-lived cache write |
| --- | ---: | ---: | ---: | ---: |
| claude-fable-5-2 | 8 | 40 | 0.20 | 10 |
| claude-opus-5-5 | 4 | 20 | 0.20 | 5 |
| claude-sonnet-5-5 | 2 | 10 | 0.10 | 2.50 |
| gpt-6.3-astra | 8 | 40 | 0.40 | 10 |
| gpt-6.2-sol | 2 | 10 | 0.10 | 2.50 |
| gpt-6.1-terra | 1 | 5 | 0.05 | 1.25 |
| gpt-6-luna | 0.10 | 0.50 | 0.01 | 0.125 |

- Reasoning uses the output rate.
- An exact model name matches. A name also matches if it adds a hyphen
  followed by eight date digits.
- Unknown models and tiered models (those with multiple price levels)
  are unpriced. These include Haiku 5.5. Their tokens count, but their
  cost is excluded. The summary lists up to ten distinct unpriced names.
- Prices omit long-lived cache writes and adjustments for batch or priority work.
- The tool adds exact amounts in tiny units before rounding to six decimals.
  Rounding can make displayed rows add up to slightly more or less than the total.

### How to interpret waste

You can check why a reply or an entire conversation was flagged before deciding whether the work was useful.

A flag is a hint to investigate. It cannot prove waste.
The rules use token counts, timing and Git records of changes.
They never compare prompts (the requests you sent).
Within each provider's session, the first applicable rule wins.

1. **abandoned-session** counts the whole session if all these conditions hold.
   - The session has at least three events.
   - The final event has a known repository and branch.
     The rule excludes `main` and `master` as likely default branches
     (the project's usual starting point).
   - The final event has no matching commit (saved change) or PR.
     Its recorded reasons include `no-commit-after-event`.
2. **retry** counts the full cost of a nonempty repeat.
   - It follows the previous event within 120 seconds and uses the same model.
   - All five token counts match the previous event.
     These are input, output, cache read, cache write and reasoning.
   - At least one count is above zero.
3. **cache-miss** counts only the extra cost above the cache-read price.
   - The session had an earlier cache read or write.
   - At most 300 seconds have passed since the previous event.
   - The current event has no cache reads.
   - Input and cache-write tokens together total at least 5,000.

The waste percentage divides estimated waste cost by priced spend.
Unpriced events can still trigger flags and add waste tokens.

## Reports and dashboard

You can compare spending across projects, narrow the results and choose how to view them.

See [Cost and waste](#cost-and-waste) for definitions and flag rules.
Run `agent-ledger report` to compare cost and waste by tool, role, branch and pull request.
The terminal shows the first 20 groups by spend in each breakdown.
It combines the rest in one row.

The 20 largest waste flags give you hints about what to investigate.
They cannot prove waste. Cost estimates use the bundled 2026-12-13 prices.
Unpriced events still count toward usage.

| Column | What it tells you |
| --- | --- |
| `EVENTS` | How many replies the log recorded |
| `TOKENS` | Total tokens across all five counts |
| `COST_USD` | Estimated cost in dollars |
| `WASTE_USD` | Estimated cost flagged as possible waste |
| `WASTE_PCT` | Share of priced spend flagged as possible waste |
| `UNPRICED` | Number of events without a model price |

### Examples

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

Both commands accept the same log folder options as `scan`.
GitHub lookups are off by default. With `--with-gh`, your local `gh` command
may contact GitHub to match events to pull requests.
Both commands count lookup failures.

### Narrow the results

**Filters apply after waste detection.** A retry can count even if
the previous event falls outside your date range.

- Use UTC (Coordinated Universal Time) dates such as `YYYY-MM-DD`
  or timestamps such as `2026-02-01T12:00:00.500Z`.
  Both ends are inclusive.
- With a date alone, `--since` starts at midnight.
  The `--until` date includes the entire day.
  Fractional seconds take 1 to 9 digits. The tool drops digits beyond milliseconds.
- A repository name must match the exact directory name.
  Use a path such as `./demo` to select a particular copy.
  Reports show only base names (the final folder names).
- Repeat `--repo` or `--provider` to accept any listed value of that type.
  Different filter types must all match. Duplicates have no effect.

### Choose one output format per run

Reports can expose branch names and project details.

**Do not publish them.**

- **For programs**, `--json` prints JSON (structured data for programs)
  in the `agent-ledger.report/1` format. It includes all groups, token totals,
  waste rules, unpriced models and up to 20 flagged events.
  Counts and money appear as decimal text to preserve precision.
- **For spreadsheets**, `--csv` prints CSV (comma-separated values)
  with totals and all groups. Each row ends with CRLF (carriage return and line feed).
  The tool quotes fields containing commas and doubles embedded quotes.
  It adds a leading apostrophe to cells starting with `=`, `+`, `-` or `@`.
  This helps prevent spreadsheets from treating them as formulas.
- **For a browser**, `--html report.html` saves one self-contained file.
  Mode `0600` gives only the owner read and write access.
  The file includes charts and sortable tables with no external assets.
  Each table shows up to 100 groups plus a row combining the rest.
  A hash-based Content-Security-Policy (a browser rule that checks content
  fingerprints) limits which scripts and styles can run.

Use `--force` only to replace an existing regular file.
The writer refuses symlinks (paths pointing to other paths), directories
and multiply linked files (the same file under several names).
If writing fails, it removes a new file only if the path still identifies
the file it opened. With `--force`, the old contents may already be gone.

Labels use JSON codes for control characters, including DEL (delete)
and C1 (a set of control codes). The tool also encodes line separators,
text direction controls and zero-width characters (characters that take
no space), along with other invisible formatting characters.
Terminal and HTML labels stop at 80 UTF-16 units (a way to count text
where some characters use two units). HTML also encodes markup
so the browser displays it as text. JSON and CSV keep full labels.

### View the local dashboard

`agent-ledger serve` listens only on `127.0.0.1` (this computer).
The default port is 8787. Use `--port 0` for an available port
or choose a port from 1 to 65535.

There is **no authentication**.

Other users and processes on the same machine can read the page.
For a private copy, use `report --html` instead.

Open the printed address in a browser. The page shows a snapshot
with no automatic refresh. Press Ctrl-C to stop the server.
Restart it to refresh the data.

### Check the exit code

- `0` means success.
- `1` means the tool could not write the file or start the server.
- `2` means invalid options, input directories or role settings.
