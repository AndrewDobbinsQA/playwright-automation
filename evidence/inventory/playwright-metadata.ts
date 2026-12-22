import { relative, resolve, sep } from 'node:path';
import type { TestCase } from '@playwright/test/reporter';
import { createTestId } from './test-identity';

export interface PlaywrightMetadata {
  file: string;
  titlePath: string[];
  testId: string;
  project: string;
  tags: string[];
}

export type MetadataTest = Pick<TestCase, 'location' | 'titlePath' | 'title' | 'tags' | 'repeatEachIndex'> & {
  parent: Pick<TestCase['parent'], 'project'>;
};

export function extractPlaywrightMetadata(
  repositoryRoot: string,
  test: MetadataTest,
): PlaywrightMetadata {
  const project = test.parent.project();
  if (!project) throw new Error('Missing Playwright project');
  if (test.repeatEachIndex !== 0) throw new Error('Repeated executions are unsupported');

  const file = relative(resolve(repositoryRoot), test.location.file).split(sep).join('/');
  if (!/^tests\/(ui|api|database|combined)\//.test(file)) {
    throw new Error(`Unsupported application specification: ${file}`);
  }
  const suiteFile = relative(project.testDir, test.location.file).split(sep).join('/');
  const nativePath = test.titlePath();
  if (nativePath.length < 4 || nativePath[0] !== '' ||
      nativePath[1] !== project.name || nativePath[2].replace(/\\/g, '/') !== suiteFile ||
      nativePath[nativePath.length - 1] !== test.title) {
    throw new Error('Unexpected Playwright title hierarchy');
  }
  const titlePath = nativePath.slice(3);
  return {
    file,
    titlePath,
    testId: createTestId(file, titlePath),
    project: project.name,
    tags: [...test.tags],
  };
}
