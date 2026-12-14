import { expect, it } from 'vitest';
import { analyze, formatSummary, renderCsv, renderJson } from '../../src/index.js';
import { sample } from '../report/sample.js';
import { item } from './items.js';

function outputs(label: string) {
  const row = item(0, { att: { branch: label } });
  const report = sample(row);
  return { text: formatSummary(analyze([row]), null), json: renderJson(report), csv: renderCsv(report) };
}

it.each([0xad, 0x600, 0x200b, 0x200c, 0x200d, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064,
  0x206a, 0xfeff, 0xfff9, 0xe0001, 0xe0041, 0xe007f])('escapes format code point %i', point => {
  const char = String.fromCodePoint(point);
  const label = 'x' + char + 'y';
  const { text, json, csv } = outputs(label);
  for (const output of [text, json, csv]) expect(output).not.toContain(char);
  for (const line of text.split('\n')) expect(line).toMatch(/^[\x20-\x7e]*$/);
  const branch = text.split('\nbranch ')[1]?.split(' repo=')[0];
  expect(JSON.parse(branch ?? '')).toBe(label);
  expect(JSON.parse(json).groups.branch[0].key).toBe(label);
  const cell = csv.split('\r\n').find(line => line.startsWith('branch,'))?.split(',')[1];
  expect(JSON.parse('"' + cell + '"')).toBe(label);
});

it('uses lowercase UTF-16 escapes, including surrogate pairs', () => {
  for (const value of Object.values(outputs('x\u200b\u{e0041}y'))) {
    expect(value).toContain('x\\u200b\\udb40\\udc41y');
  }
});

it.each(['\u00a0', 'é', '中文', '🙂', '\ufe0f'])('preserves ordinary Unicode %s', char => {
  const label = 'x' + char + 'y';
  for (const value of Object.values(outputs(label))) expect(value).toContain(label);
});
