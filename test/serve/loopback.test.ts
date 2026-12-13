import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('allows only the single hard-coded IPv4 loopback listener', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'));
  const listeners: string[] = [];
  for (const file of files) {
    const code = readFileSync(join('src', file), 'utf8');
    if (code.includes('node:http')) listeners.push(file);
    expect(code).not.toMatch(/0\.0\.0\.0|['"`]::['"`]|--host\b/);
    if (file === 'cli.ts') expect(code).not.toMatch(/\bhost\b/i);
    const calls = code.match(/\.listen\s*\([^)]*/g) ?? [];
    expect(calls).toHaveLength(file === 'serve/server.ts' ? 1 : 0);
    if (calls.length) expect(calls[0]).toContain("'127.0.0.1'");
  }
  expect(listeners).toEqual(['serve/server.ts']);
});
