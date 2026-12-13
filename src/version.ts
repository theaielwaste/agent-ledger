import { readFileSync } from 'node:fs';

export function getVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  if (typeof pkg?.version !== 'string') {
    throw new TypeError('package.json version must be a string');
  }
  return pkg.version;
}
