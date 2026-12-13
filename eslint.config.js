import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const message = 'agent-ledger is local-only; network access is not allowed';
const builtins = ['http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns', 'inspector'];
const network = [
  ...builtins, ...builtins.map(name => 'node:' + name), 'undici', 'axios', 'node-fetch',
];

const aliases = name => [name, 'node:' + name];
const restricted = names => ['error', {
  paths: names.map(name => ({ name, message })),
  patterns: [{ group: names.map(name => name + '/**'), message }],
}];
const common = [...network, ...aliases('module'), ...aliases('vm')];

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', '.npm-cache/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': restricted([...common, ...aliases('child_process')]),
      'no-restricted-syntax': ['error', {
        selector: 'ImportExpression', message: 'dynamic import() is not allowed',
      }],
      'no-restricted-globals': ['error', {
        globals: ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource']
          .map(name => ({ name, message })),
        checkGlobalObject: true,
      }],
    },
  },
  {
    files: ['src/git/runner.ts'],
    rules: { 'no-restricted-imports': restricted(common) },
  },
  {
    // Only OpenCode loads node:sqlite lazily, when a database exists.
    files: ['src/parsers/opencode.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    files: ['src/serve/server.ts'],
    rules: {
      'no-restricted-imports': restricted([...common, ...aliases('child_process')]
        .filter(name => !aliases('http').includes(name))),
    },
  },
];
