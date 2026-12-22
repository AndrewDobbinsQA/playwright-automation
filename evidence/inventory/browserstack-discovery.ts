import { classifyPlaywrightCapability } from './capability-classification';
import { createTestId } from './test-identity';
import type { PlaywrightMetadata } from './playwright-metadata';
import type { BrowserStackInventoryEntry } from './types';

export function validateBrowserStackDiscovery(
  inventory: readonly BrowserStackInventoryEntry[],
  metadata: readonly PlaywrightMetadata[],
): void {
  if (!inventory.length || !metadata.length) throw new Error('Empty BrowserStack inventory or discovery');
  const discovered = new Map<string, PlaywrightMetadata>();
  for (const entry of metadata) {
    if (entry.project !== '') throw new Error('Unexpected BrowserStack discovery project');
    if (!/^tests\/(ui|combined)\//.test(entry.file)) throw new Error('Unsupported BrowserStack specification');
    if (createTestId(entry.file, entry.titlePath) !== entry.testId) throw new Error('Invalid BrowserStack discovery identity');
    if (discovered.has(entry.testId)) throw new Error('Duplicate BrowserStack discovery identity');
    discovered.set(entry.testId, entry);
  }
  for (const expected of inventory) {
    const actual = discovered.get(expected.testId);
    if (!actual) throw new Error(`Missing BrowserStack discovery scenario: ${expected.scenario}`);
    if (actual.file !== expected.file || JSON.stringify(actual.titlePath) !== JSON.stringify(expected.titlePath)) {
      throw new Error(`Inconsistent BrowserStack discovery metadata: ${expected.scenario}`);
    }
    const project = actual.file.startsWith('tests/combined/') ? 'combined-chromium' : 'chromium';
    if (classifyPlaywrightCapability(project, actual.tags) !== expected.capabilityId) {
      throw new Error(`Inconsistent BrowserStack discovery capability: ${expected.scenario}`);
    }
  }
}
