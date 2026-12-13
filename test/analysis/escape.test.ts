import { describe, expect, it } from 'vitest';
import { analyze, formatSummary, type NormalizedEvent } from '../../src/index.js';
import { item } from './items.js';

function report(label: string) {
  const row = item(0, {
    provider: label as NormalizedEvent['provider'], role: label, branch: label, model: label,
    att: { branch: label, repoRoot: '/r/' + label },
  });
  return formatSummary(analyze([row]), null);
}

describe('label escaping', () => {
  const points = [
    0x7f, ...Array.from({ length: 32 }, (_, i) => 0x80 + i),
    0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e,
    0x2066, 0x2067, 0x2068, 0x2069, 0x2028, 0x2029,
  ];
  it.each(points.map(cp => cp.toString(16).padStart(4, '0').toUpperCase()))('escapes U+%s', hex => {
    const char = String.fromCharCode(parseInt(hex, 16));
    const label = 'x' + char + 'y';
    const text = report(label);
    expect(text).not.toContain(char);
    for (const line of text.split('\n')) expect(line).toMatch(/^[\x20-\x7e]*$/);
    expect(text.split('x\\u' + hex.toLowerCase() + 'y')).toHaveLength(7);
    const branch = text.split('\nbranch ')[1]?.split(' repo=')[0];
    expect(JSON.parse(branch ?? '')).toBe(label);
  });

  it('cuts before escaping at 80 UTF-16 units', () => {
    const prefix = 'a'.repeat(79);
    expect(report(prefix + '\u0085z')).toContain('branch "' + prefix + '\\u0085"');
    expect(report(prefix + 'b\u0085')).toContain('branch "' + prefix + 'b"');
    expect(report('\u0085'.repeat(81))).toContain('branch "' + '\\u0085'.repeat(80) + '"');
  });

  it('keeps readable Unicode', () => {
    expect(report('é\u00a0中文🙂')).toContain('branch "é\u00a0中文🙂"');
  });

  it('distinguishes typed backslashes from escapes', () => {
    expect(report('\\u0085')).toContain('branch "\\\\u0085"');
  });

  it('retains JSON escaping for lone surrogates', () => {
    expect(report('\ud800')).toContain('branch "\\ud800"');
  });
});
