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
