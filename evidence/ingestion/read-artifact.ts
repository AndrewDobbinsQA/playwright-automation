import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from 'node:fs';

export const MAX_ARTIFACT_BYTES = 16 * 1024 * 1024;

export type ArtifactReadResult =
  | { valid: true; bytes: Buffer }
  | { valid: false; code: 'MISSING_ARTIFACT' | 'UNSAFE_ARTIFACT' | 'ARTIFACT_TOO_LARGE' | 'ARTIFACT_READ_FAILED' };

export function isRealDirectory(path: string): boolean {
  try {
    return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
  } catch {
    return false;
  }
}

/** Local controlled input boundary. The containing repository is trusted. */
export function readBoundedArtifact(path: string): ArtifactReadResult {
  let descriptor: number | undefined;
  try {
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (!entry) return { valid: false, code: 'MISSING_ARTIFACT' };
    if (!entry.isFile()) return { valid: false, code: 'UNSAFE_ARTIFACT' };

    // Refuse destination symlinks even if the entry is replaced after lstat.
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = fstatSync(descriptor);
    if (!stat.isFile()) return { valid: false, code: 'UNSAFE_ARTIFACT' };
    if (stat.size > MAX_ARTIFACT_BYTES) return { valid: false, code: 'ARTIFACT_TOO_LARGE' };

    // Read only the observed size, plus one byte to detect file growth.
    const buffer = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const count = readSync(descriptor, buffer, offset, buffer.length - offset, null);
      if (count === 0) break;
      offset += count;
    }
    if (offset !== stat.size) return { valid: false, code: 'ARTIFACT_READ_FAILED' };
    const after = fstatSync(descriptor);
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs) {
      return { valid: false, code: 'ARTIFACT_READ_FAILED' };
    }

    return { valid: true, bytes: buffer.subarray(0, offset) };
  } catch {
    return { valid: false, code: 'ARTIFACT_READ_FAILED' };
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}
