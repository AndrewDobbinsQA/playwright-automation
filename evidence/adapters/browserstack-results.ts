import { classifyPlaywrightCapability } from '../inventory/capability-classification';
import type { BrowserStackInventoryEntry } from '../inventory/types';
import type { BrowserStackExecutionEvidence } from '../types/execution-evidence';
import { deriveFunctionalOutcome, validateFunctionalResult } from '../validation/functional-outcomes';
import { createFunctionalHistory } from './functional-history';
import type { DiscoveredPlaywrightExecution } from './playwright-results';

type CapabilityEvidence = BrowserStackExecutionEvidence['capabilities'][number];

/** A BrowserStack invocation is one configured browser and one named scenario. */
export function createBrowserStackResults(
  expected: readonly BrowserStackInventoryEntry[],
  discovered: readonly DiscoveredPlaywrightExecution[],
) {
  if (expected.length !== 1 || discovered.length !== 1) {
    throw new Error('BrowserStack evidence requires exactly one expected and discovered execution');
  }

  const entry = structuredClone(expected[0]);
  const test = discovered[0];
  if (!test.nativeId || test.project !== entry.project || test.testId !== entry.testId ||
      test.file !== entry.file || JSON.stringify(test.titlePath) !== JSON.stringify(entry.titlePath)) {
    throw new Error('Discovered BrowserStack execution does not match the selected inventory');
  }

  // BrowserStack is the execution platform, not the capability. The same
  // functional classification rules still apply to UI and combined tests.
  const project = test.file.startsWith('tests/ui/') ? 'chromium'
    : test.file.startsWith('tests/combined/') ? 'combined-chromium'
    : undefined;
  if (!project || classifyPlaywrightCapability(project, test.tags) !== entry.capabilityId) {
    throw new Error('BrowserStack capability does not match the expected inventory');
  }

  const nativeId = test.nativeId;
  const histories = createFunctionalHistory([nativeId]);

  return {
    record: histories.record,

    get observationCount(): number {
      return histories.observationCount;
    },

    get hasStarted(): boolean {
      return histories.hasStarted;
    },

    get hasSafeguardViolation(): boolean {
      return histories.hasSafeguardViolation;
    },

    capabilities(): CapabilityEvidence[] {
      const attempts = histories.snapshot(nativeId);
      if (!attempts) return [];

      const result: CapabilityEvidence['results'][number] = {
        kind: 'functional',
        source: 'browserstack',
        project: entry.project,
        testId: entry.testId,
        file: entry.file,
        titlePath: [...entry.titlePath],
        attempts,
        outcome: deriveFunctionalOutcome(attempts),
      };

      if (validateFunctionalResult(result, '').length) {
        throw new Error('Invalid BrowserStack functional attempt history');
      }

      return [{
        kind: 'functional',
        capabilityId: entry.capabilityId,
        completeness: 'missing',
        results: [result],
      }];
    },
  };
}
