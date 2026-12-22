import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

export function isSafeArtifactIdentifier(identifier: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.exec(identifier)?.[0] === identifier;
}

export function artifactPath(outputDirectory: string, identifier: string): string {
  if (!isSafeArtifactIdentifier(identifier)) {
    throw new Error('Unsafe evidence file identifier');
  }
  return join(resolve(outputDirectory), `${identifier}.json`);
}

export function serialiseArtifactJson(data: unknown): string {
  const serialised = JSON.stringify(data, null, 2);
  if (serialised === undefined) throw new Error('Evidence file requires JSON-serialisable data');
  return `${serialised}\n`;
}

/**
 * Internal file-handling primitive. Publish a complete JSON file to the
 * supplied capture directory atomically, without replacing an existing file.
 * The caller must perform evidence validation before using this primitive.
 */
export function writeExclusiveJson(
  outputDirectory: string,
  identifier: string,
  data: unknown,
): string {
  const destination = artifactPath(outputDirectory, identifier);
  const serialised = serialiseArtifactJson(data);
  const directory = resolve(outputDirectory);
  const temporary = join(directory, `.${identifier}.${randomUUID()}.tmp`);

  mkdirSync(directory, { recursive: true, mode: 0o700 });

  // A temporary file in the destination directory ensures the final hard link
  // cannot cross filesystems. Create the final name exclusively and only after
  // all bytes are written and flushed.
  const descriptor = openSync(temporary, 'wx', 0o600);

  try {
    try {
      writeFileSync(descriptor, serialised, 'utf8');
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }

    linkSync(temporary, destination);
    return destination;
  } finally {
    unlinkSync(temporary);
  }
}
