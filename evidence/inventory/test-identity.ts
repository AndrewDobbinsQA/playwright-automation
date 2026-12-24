import { createHash } from 'node:crypto';

export function createTestId(file: string, titlePath: readonly string[]): string {
  const canonicalFile = file.replace(/\\/g, '/');
  const segments = canonicalFile.split('/');

  if (
    !canonicalFile.startsWith('tests/') ||
    segments.some(segment => !segment.trim() || segment === '.' || segment === '..') ||
    /[:\x00-\x1f\x7f]/.test(canonicalFile) ||
    !canonicalFile.endsWith('.spec.ts')
  ) {
    throw new Error('Expected a repository-relative test specification path');
  }

  if (!titlePath.length || titlePath.some(title => !title.trim())) {
    throw new Error('Expected a non-empty test title hierarchy');
  }

  const input = JSON.stringify(['v1', canonicalFile, titlePath]);
  return `v1:${createHash('sha256').update(input, 'utf8').digest('hex')}`;
}
