import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, onTestFinished, it, vi } from 'vitest';
import { writeHtmlFile } from '../../src/report/write.js';

vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, writeSync: vi.fn(fs.writeSync) };
});

const full = Object.assign(new Error('disk full'), { code: 'ENOSPC' });
function output() {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-write-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'report.html');
}

afterEach(() => {
  vi.mocked(writeSync).mockReset();
});

function failWrite(swap?: () => void) {
  vi.mocked(writeSync).mockImplementationOnce((fd, data) => {
    writeSync(fd, Buffer.from(data).subarray(0, 2));
    swap?.();
    throw full;
  });
}

it('removes only the partial new file and rethrows ENOSPC', () => {
  const path = output();
  failWrite();
  expect(() => writeHtmlFile(path, 'abcdef')).toThrow(expect.objectContaining({ code: 'ENOSPC' }));
  expect(existsSync(path)).toBe(false);
});

it('keeps an existing file on --force failure even though its contents may be partial', () => {
  const path = output();
  writeFileSync(path, 'original');
  failWrite();
  expect(() => writeHtmlFile(path, 'abcdef', true)).toThrow(full);
  expect(readFileSync(path, 'utf8')).toBe('ab');
});

it('leaves a replacement inode alone', () => {
  const path = output();
  failWrite(() => {
    renameSync(path, path + '.old');
    writeFileSync(path, 'replacement');
  });
  expect(() => writeHtmlFile(path, 'abcdef')).toThrow(full);
  expect(readFileSync(path, 'utf8')).toBe('replacement');
});

it('removes a new file on a zero-byte write', () => {
  const path = output();
  vi.mocked(writeSync).mockReturnValueOnce(0);
  expect(() => writeHtmlFile(path, 'abc')).toThrow(expect.objectContaining({ code: 'EIO' }));
  expect(existsSync(path)).toBe(false);
});

it('writes all UTF-8 bytes with private permissions', () => {
  const path = output();
  const html = '<p>é</p>';
  expect(writeHtmlFile(path, html)).toBe(Buffer.byteLength(html));
  expect(readFileSync(path, 'utf8')).toBe(html);
  expect(statSync(path).mode & 0o777).toBe(0o600);
});
