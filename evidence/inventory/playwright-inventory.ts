import { classifyPlaywrightCapability } from './capability-classification';
import type { PlaywrightMetadata } from './playwright-metadata';
import { createTestId } from './test-identity';
import { PLAYWRIGHT_PROJECTS } from '../types/scope';
import type { PlaywrightInventoryEntry } from './types';

export function buildPlaywrightInventory(
  metadata: readonly PlaywrightMetadata[],
): PlaywrightInventoryEntry[] {
  if (!metadata.length) throw new Error('Empty Playwright discovery');
  const executions = new Set<string>();
  const logicalTests = new Map<string, PlaywrightInventoryEntry>();
  const entries = metadata.map(item => {
    const project = PLAYWRIGHT_PROJECTS.find(name => name === item.project);
    if (!project) throw new Error(`Unsupported Playwright project: ${item.project}`);
    const capabilityId = classifyPlaywrightCapability(project, item.tags);
    const directory = capabilityId.startsWith('combined-') ? 'combined' : capabilityId.slice('standalone-'.length);
    if (!item.file.startsWith(`tests/${directory}/`)) throw new Error('Specification directory does not match capability');
    if (createTestId(item.file, item.titlePath) !== item.testId) throw new Error('Invalid canonical test identity');
    const key = JSON.stringify([project, item.testId]);
    if (executions.has(key)) throw new Error('Duplicate Playwright execution');
    executions.add(key);
    const entry: PlaywrightInventoryEntry = {
      source: 'playwright', project, capabilityId,
      file: item.file, titlePath: [...item.titlePath], testId: item.testId,
    };
    const previous = logicalTests.get(item.testId);
    if (previous && (previous.capabilityId !== capabilityId || previous.file !== entry.file ||
        JSON.stringify(previous.titlePath) !== JSON.stringify(entry.titlePath))) {
      throw new Error('Inconsistent logical test metadata');
    }
    logicalTests.set(item.testId, entry);
    return entry;
  });
  for (const project of PLAYWRIGHT_PROJECTS) {
    if (!entries.some(entry => entry.project === project)) throw new Error(`Missing Playwright project: ${project}`);
  }
  const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return entries.sort((a, b) => compare(a.project, b.project) || compare(a.testId, b.testId));
}
