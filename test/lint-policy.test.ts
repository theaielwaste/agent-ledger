import { readdirSync } from 'node:fs';
import { ESLint } from 'eslint';
import { expect, it } from 'vitest';

it('restricts imports on every source file with exactly the two scoped exceptions', async () => {
  const eslint = new ESLint();
  async function check(filePath: string, code: string, expected: string | null) {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result?.messages.map(m => m.ruleId), filePath + ' ' + code).toEqual(expected ? [expected] : []);
  }
  const paths = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter(name => name.endsWith('.ts')).map(name => 'src/' + name);
  const runner = 'src/git/runner.ts';
  const sqlite = 'src/parsers/opencode.ts';
  expect(paths).toContain(runner);
  expect(paths).toContain(sqlite);
  for (const path of paths) {
    await check(path, "import 'node:child_process';", path === runner ? null : 'no-restricted-imports');
    await check(path, "export const m = import('x');", path === sqlite ? null : 'no-restricted-syntax');
    for (const name of ['node:http', 'node:module', 'node:vm']) {
      await check(path, "import '" + name + "';", 'no-restricted-imports');
    }
    await check(path, "fetch('x');", 'no-restricted-globals');
  }
  await check('test/x.ts', "import 'node:child_process';", null);
  await check('test/x.ts', "export const m = import('x');", null);
}, 20000);
