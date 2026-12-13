import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { renderTable, renderCsv, renderHtml, renderJson } from '../../src/index.js';
import { item } from '../analysis/items.js';
import { sample, small, branches } from './sample.js';

it('matches the empty table exactly', () => {
  expect(renderTable(sample())).toBe(readFileSync('test/fixtures/report/empty.txt', 'utf8'));
});
it('aligns numbers and folds beyond 20 rows', () => {
  expect(renderTable(small)).toContain('"claude-code"       2     300  0.001400   0.000700       50.0         0');
  expect(renderTable(branches(25))).toMatch(/\(other 5\) +\(various\) +5 +750 /);
});
it.each([renderTable, renderCsv, renderHtml, renderJson])('renders deterministically and escapes hazard characters in %s', render => {
  const codes = [...Array.from({ length: 33 }, (_, i) => 127 + i), 0x61c, 0x200e, 0x200f,
    0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];
  const data = sample(item(0, { att: { branch: String.fromCharCode(...codes) } }));
  const output = render(data);
  expect(render(data)).toBe(output);
  for (const cp of codes) {
    expect(output).not.toContain(String.fromCharCode(cp));
    expect(output).toContain('\\u' + cp.toString(16).padStart(4, '0'));
  }
});
