import { buildPerformanceInventory } from '../../../../evidence/inventory/performance-inventory';
import { createTestId } from '../../../../evidence/inventory/test-identity';
import type {
  BrowserStackInventoryEntry,
  ExpectedExecutionInventory,
  PlaywrightInventoryEntry,
} from '../../../../evidence/inventory/types';

import { createBrowserStackEvidence } from './browserstack-evidence';
import { createPerformanceEvidence } from './performance-evidence';
import { createPlaywrightEvidence } from './playwright-evidence';

const homepage = {
  file: 'tests/ui/homepage.spec.ts',
  titlePath: ['homepage loads successfully'],
  capabilityId: 'standalone-ui',
} as const;

const catalogueIntegrity = {
  file: 'tests/database/products/catalogue-integrity.spec.ts',
  titlePath: ['Product catalogue integrity', 'Product catalogue contains products'],
  capabilityId: 'standalone-database',
} as const;

export const HOMEPAGE_TEST_ID = createTestId(homepage.file, homepage.titlePath);
export const CATALOGUE_INTEGRITY_TEST_ID = createTestId(
  catalogueIntegrity.file,
  catalogueIntegrity.titlePath,
);

export function createSemanticInventory(): ExpectedExecutionInventory {
  // A small, deterministic reference inventory for isolated contract tests.
  const playwright: PlaywrightInventoryEntry[] = [
    {
      source: 'playwright',
      project: 'chromium',
      ...homepage,
      titlePath: [...homepage.titlePath],
      testId: HOMEPAGE_TEST_ID,
    },
    {
      source: 'playwright',
      project: 'firefox',
      ...homepage,
      titlePath: [...homepage.titlePath],
      testId: HOMEPAGE_TEST_ID,
    },
    {
      source: 'playwright',
      project: 'database',
      ...catalogueIntegrity,
      titlePath: [...catalogueIntegrity.titlePath],
      testId: CATALOGUE_INTEGRITY_TEST_ID,
    },
  ];

  const browserstack: BrowserStackInventoryEntry[] = [
    {
      source: 'browserstack',
      project: 'browserstack-chrome-windows',
      scenario: 'homepage',
      ...homepage,
      titlePath: [...homepage.titlePath],
      testId: HOMEPAGE_TEST_ID,
    },
    {
      source: 'browserstack',
      project: 'browserstack-edge-windows',
      scenario: 'homepage',
      ...homepage,
      titlePath: [...homepage.titlePath],
      testId: HOMEPAGE_TEST_ID,
    },
  ];

  return {
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' },
    playwright,
    browserstack,
    performance: buildPerformanceInventory(),
  };
}

export function createSemanticPlaywrightEvidence() {
  const evidence = createPlaywrightEvidence();
  evidence.capabilities[0].results[0].testId = HOMEPAGE_TEST_ID;
  evidence.scope = {
    source: 'playwright',
    mode: 'targeted',
    projects: ['chromium'],
    testIds: [HOMEPAGE_TEST_ID],
  };
  return evidence;
}

export function createSemanticBrowserStackEvidence() {
  const evidence = createBrowserStackEvidence();
  evidence.capabilities[0].results[0].testId = HOMEPAGE_TEST_ID;
  return evidence;
}

export { createPerformanceEvidence as createSemanticPerformanceEvidence };
