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
