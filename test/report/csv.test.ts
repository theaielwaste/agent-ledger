import { expect, it } from 'vitest';
import { renderCsv } from '../../src/index.js';
import { item } from '../analysis/items.js';
import { branches, sample, small } from './sample.js';

it('writes exact CRLF records for every dimension', () => {
  expect(renderCsv(small)).toBe([
    'dimension,key,repo,events,tokens,tool_calls,cost_usd,unpriced,waste_events,waste_usd',
    ...['total,,', 'tool,claude-code,', 'role,,', 'branch,feat/x,example', 'pr,,example']
      .map(prefix => prefix + ',2,300,0,0.001400,0,1,0.000700'), '',
  ].join('\r\n'));
  expect(renderCsv(branches(25)).match(/^branch,/gm)).toHaveLength(25);
});
it.each(['=', '+', '-', '@'])('guards spreadsheet formulas starting with %s', prefix => {
  const data = sample(item(0, { att: { branch: prefix + 'a,b"c\n', repoRoot: '/r/' + prefix + 'a' } }));
  expect(renderCsv(data)).toContain(`branch,"'${prefix}a,b\\""c\\n",'${prefix}a,`);
});
