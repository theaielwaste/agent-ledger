import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { getVersion } from '../src/index.js';

it('matches the package version', () => {
  expect(getVersion()).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version);
  expect(getVersion()).toMatch(/^\d+\.\d+\.\d+/);
});
