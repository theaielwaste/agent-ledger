import { closeSync, constants, fchmodSync, fstatSync, ftruncateSync, lstatSync, openSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { quote } from '../analysis/summary.js';

export function validateHtmlPath(path: string, force: boolean) {
  if (!path) throw new Error('--html: path must not be empty');
  const dir = dirname(path);
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('--html: directory does not exist: ' + quote(dir));
  }
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing && !force) throw new Error(`--html: ${quote(path)} already exists (use --force to replace it)`);
  if (existing && !existing.isFile()) throw new Error(`--html: refusing to replace ${quote(path)}: not a regular file`);
  return existing;
}

export function writeHtmlFile(path: string, html: string, force = false) {
  const existing = validateHtmlPath(path, force);
  const bytes = Buffer.from(html);
  const fd = existing
    ? openSync(path, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    : openSync(path, 'wx', 0o600);
  let info: ReturnType<typeof fstatSync> | undefined;
  let failed = false;
  try {
    // Verify the opened inode before changing permissions or truncating anything.
    info = fstatSync(fd);
    if (!info.isFile() || info.nlink !== 1 || (existing && (info.dev !== existing.dev || info.ino !== existing.ino))) {
      throw Object.assign(new Error('Unsafe target'), { code: 'EPERM' });
    }
    fchmodSync(fd, 0o600);
    if (existing) ftruncateSync(fd);
    for (let pos = 0; pos < bytes.length;) {
      const count = writeSync(fd, bytes, pos, bytes.length - pos);
      if (!count) throw Object.assign(new Error('Short write'), { code: 'EIO' });
      pos += count;
    }
    return bytes.length;
  } catch (error) {
    failed = true;
    if (!existing && info) {
      try {
        const current = lstatSync(path);
        if (current.dev === info.dev && current.ino === info.ino) unlinkSync(path);
      } catch {
        // Cleanup is best effort. Preserve the original write error.
      }
    }
    throw error;
  } finally {
    if (failed) {
      try { closeSync(fd); } catch { /* Preserve the original error. */ }
    } else {
      closeSync(fd);
    }
  }
}
