import { BROWSERSTACK_PROJECTS, BROWSERSTACK_SCENARIOS } from '../types/scope';
import { BROWSERSTACK_SCENARIO_DEFINITIONS } from './browserstack-scenarios';
import { createTestId } from './test-identity';
import type { BrowserStackInventoryEntry, PlaywrightInventoryEntry } from './types';

export function buildBrowserStackInventory(
  playwrightInventory: readonly PlaywrightInventoryEntry[],
): BrowserStackInventoryEntry[] {
  const entries: BrowserStackInventoryEntry[] = [];
  const resolvedIds = new Set<string>();

  for (const scenario of BROWSERSTACK_SCENARIOS) {
    const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
    const testId = createTestId(definition.file, definition.titlePath);
    const matches = playwrightInventory.filter(entry =>
      entry.testId === testId || (
        entry.file === definition.file &&
        JSON.stringify(entry.titlePath) === JSON.stringify(definition.titlePath)
      ),
    );
    const canonical = matches[0];
    if (!canonical) throw new Error(`Missing BrowserStack scenario: ${scenario}`);
    const projects = new Set<string>();
    for (const match of matches) {
      if (match.testId !== testId || match.file !== definition.file ||
          JSON.stringify(match.titlePath) !== JSON.stringify(definition.titlePath) ||
          match.capabilityId !== canonical.capabilityId) {
        throw new Error(`Inconsistent BrowserStack scenario: ${scenario}`);
      }
      if (projects.has(match.project)) {
        throw new Error(`Duplicate Playwright execution for BrowserStack scenario: ${scenario}`);
      }
      projects.add(match.project);
    }
    if (resolvedIds.has(testId)) {
      throw new Error(`Duplicate BrowserStack scenario mapping: ${scenario}`);
    }
    resolvedIds.add(testId);

    for (const project of BROWSERSTACK_PROJECTS) {
      entries.push({
        source: 'browserstack',
        project,
        scenario,
        capabilityId: canonical.capabilityId,
        file: canonical.file,
        titlePath: [...canonical.titlePath],
        testId: canonical.testId,
      });
    }
  }
  return entries.sort((a, b) => {
    const left = `${a.project}:${a.scenario}`;
    const right = `${b.project}:${b.scenario}`;
    return left < right ? -1 : left > right ? 1 : 0;
  });
}
