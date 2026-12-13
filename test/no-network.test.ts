import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const networkModule = /['"`](?:(?:node:)?(?:https?|http2|net|tls|dgram|dns|inspector)|undici|axios|node-fetch)(?:\/|['"`])/;
const networkGlobal = /\b(?:fetch|WebSocket|XMLHttpRequest|EventSource)\b/;

it('keeps runtime code local-only', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const source = readFileSync(join('src', file), 'utf8');
    const listener = file === 'serve/server.ts';
    if (listener) expect(source.match(/'node:http'/g)).toHaveLength(1);
    expect(listener ? source.replace("'node:http'", '') : source, file).not.toMatch(networkModule);
    expect(source, file).not.toMatch(networkGlobal);
  }
});
