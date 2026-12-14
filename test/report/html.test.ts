import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { cspOf, renderHtml } from '../../src/index.js';
import { item } from '../analysis/items.js';
import { branches, sample, small } from './sample.js';

it('pins the only script and style by content hash and encodes hostile labels', () => {
  const html = renderHtml(sample(item(0, { att: { branch: '</script>"&\'' } })));
  expect(html).toContain('&lt;/script&gt;\\&quot;&amp;&#39;');
  expect(html).not.toMatch(/(?:src|href|style)=|url\(|@import|:\/\//i);
  const hashes = ['style', 'script'].map(tag => {
    const blocks = [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))];
    expect(blocks).toHaveLength(1);
    return createHash('sha256').update(blocks[0]![1]!).digest('base64');
  });
  expect(cspOf(html)).toBe(`default-src 'none'; style-src 'sha256-${hashes[0]}'; script-src 'sha256-${hashes[1]}'; base-uri 'none'; form-action 'none'`);
});
it('shows numeric sort values and scaled chart bars', () => {
  const html = renderHtml(small);
  expect(html).toContain('<td class="num" data-v="1400000">0.001400</td>');
  expect(html).toContain('<rect class="cost" x="0" y="19" width="300" height="10"/>');
  expect(html).toContain('<rect class="waste" x="0" y="19" width="150" height="10"/>');
  expect(renderHtml(sample(item(0, { model: 'other' })))).toContain('width="0" height="10"');
});
it('shows empty placeholders and folds only beyond 100 rows', () => {
  expect(renderHtml(sample()).match(/<p class="empty">none<\/p>/g)).toHaveLength(5);
  expect(renderHtml(branches(25))).not.toContain('<tr class="fold">');
  expect(renderHtml(branches(102))).toContain('<tr class="fold"><td data-v="(other 2)">(other 2)</td>');
});

it('keeps URL and active attribute fragments out of the HTML source', () => {
  const html = renderHtml(sample(item(0, { att: { branch: 'https://example.invalid src=x onload=x' } })));
  expect(html).not.toMatch(/:\/\/|src=|onload=/);
});

for (const dimension of ['branch', 'role']) {
  // The suffix in metadata:x is also encoded. It renders identically.
  it.each(['javascript:alert(1)', 'JaVaScRiPt:x', 'data:text/html,x', 'DATA:x',
    'vbscript:x', 'VbScRiPt:x', 'prefix/javascript:x', 'metadata:x', 'feat/login'])(
    'neutralises schemes throughout the HTML for ' + dimension + ' %s', label => {
      const row = item(0, dimension === 'branch' ? { att: { branch: label } } : { role: label });
      const html = renderHtml(sample(row));
      expect(html).not.toMatch(/(?:javascript|data|vbscript):/i);
      expect(html).toContain(label.replace(':', '&#58;'));
    });
}
