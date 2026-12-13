import { cpSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parseOpenCode } from '../../src/index.js';
import { check, database, temp } from './helpers.js';

const legacy = 'test/fixtures/opencode-legacy';

it('reads the SQLite fixture including malformed rows and session fallback', async () => {
  const dir = temp();
  database(dir);
  check(await parseOpenCode(dir), 'opencode', [
    ['ses_oc1','2026-01-02T00:00:00.000Z','/example/repo',null,'example-oc-1',100,50,10,2,5,2],
    ['ses_oc1','2026-01-02T00:01:00.000Z','/example/repo',null,'example-oc-2',7,8,0,0,0,0],
  ], [1,7,2,2,0,1,2,0]);
});

it('counts legacy parts and malformed JSON', async () => {
  check(await parseOpenCode(legacy), 'opencode',
    [['ses_leg1','2026-01-03T00:00:00.000Z','/example/repo',null,'example-oc-3',3,4,0,0,0,1]],
    [3,3,1,1,0,1,0,0]);
});

it('deduplicates legacy messages in favor of the first named database', async () => {
  const dir = temp();
  cpSync(legacy, dir, { recursive: true });
  database(dir, 'opencode-a.db');
  writeFileSync(join(dir, 'opencode-b.db'), 'broken');
  writeFileSync(join(dir, 'storage/message/ses_leg1/msg_m1.json'), '{"id":"msg_m1","role":"assistant","tokens":{}}');
  const result = await parseOpenCode(dir);
  expect(result.stats).toMatchObject({ files: 5, lines: 11, duplicates: 1, events: 3, unreadableFiles: 0 });
  expect(result.events[0]?.model).toBe('example-oc-1');
});

it('continues after an unreadable database and skips symlinked storage', async () => {
  const dir = temp();
  writeFileSync(join(dir, 'opencode.db'), 'bad');
  symlinkSync(join(dir, '..'), join(dir, 'storage'));
  check(await parseOpenCode(dir), 'opencode', [], [1,0,0,0,0,0,0,1]);
});
