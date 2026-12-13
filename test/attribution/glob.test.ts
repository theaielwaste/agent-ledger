import { expect, it } from 'vitest';
import { globMatch } from '../../src/index.js';

it('matches across slashes, with literal punctuation and exact case', () => {
  expect(globMatch('feat/*', 'feat/x/y')).toBe(true);
  expect(globMatch('(x)+.a', '(x)+.a')).toBe(true);
  expect(globMatch('a.c', 'abc')).toBe(false);
  expect(globMatch('A*', 'a')).toBe(false);
  expect(globMatch('?', 'x')).toBe(true);
  expect(globMatch('?', '')).toBe(false);
  expect(globMatch('?', 'xx')).toBe(false);
  expect(globMatch('*', '')).toBe(true);
  expect(globMatch('a*b?c*', 'abbcbdc')).toBe(true);
});

it('handles adjacent stars without exponential backtracking', () => {
  const start = Date.now();
  expect(globMatch('*'.repeat(200) + 'x', 'a'.repeat(255))).toBe(false);
  expect(Date.now() - start).toBeLessThan(1000);
});
