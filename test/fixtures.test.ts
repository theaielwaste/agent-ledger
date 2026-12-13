import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// All fixtures are synthetic. Never copy real session logs into this directory.
it('keeps fixtures nonempty and free of personal paths and credentials', () => {
  const root = 'test/fixtures';
  const files = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile());
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(join(file.parentPath, file.name), 'utf8');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).not.toMatch(/\/(Users|home)\/|C:\\+Users|@[\w.-]+\.[\w-]+|sk-|ghp_|AKIA/i);
  }
});
