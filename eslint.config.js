import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const message = 'agent-ledger is local-only; network access is not allowed';
const builtins = ['http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns', 'inspector'];
const modules = [
  ...builtins, ...builtins.map(name => 'node:' + name), 'undici', 'axios', 'node-fetch',
];

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', '.npm-cache/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: modules.map(name => ({ name, message })),
        patterns: [{ group: modules.map(name => name + '/**'), message }],
      }],
      'no-restricted-globals': ['error', {
        globals: ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource']
          .map(name => ({ name, message })),
        checkGlobalObject: true,
      }],
    },
  },
];
