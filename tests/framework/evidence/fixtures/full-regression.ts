import { createTestId } from '../../../../evidence/inventory/test-identity';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from '../../../../evidence/inventory/types';
import { createFullRegressionManifest, createFullRegressionPlan } from '../../../../evidence/regression/validate-regression';
import { FULL_REGRESSION_WORKFLOW } from '../../../../evidence/regression/types';
import type { PerformanceThresholdResult } from '../../../../evidence/types/performance-result';
import type { ExecutionProvenance } from '../../../../evidence/types/provenance';
import { createSemanticInventory, createSemanticPlaywrightEvidence } from './semantic-evidence';
import { createPerformanceEvidence } from './performance-evidence';

export const START = '2026-12-27T10:00:00.000Z';
export const FUNCTIONAL_START = '2026-12-27T10:00:01.000Z';
const FUNCTIONAL_FINISH = '2026-12-27T10:03:00.000Z';
const PERFORMANCE_START = '2026-12-27T10:03:01.000Z';
const PERFORMANCE_FINISH = '2026-12-27T10:05:10.000Z';
export const FINISH = '2026-12-27T10:05:11.000Z';

export function fullInventory(): ExpectedExecutionInventory {
  const inventory = createSemanticInventory();
  function add(project: PlaywrightInventoryEntry['project'], capabilityId: PlaywrightInventoryEntry['capabilityId'], file: string) {
    const titlePath = ['Example test'];
    inventory.playwright.push({
      source: 'playwright', project, capabilityId, file, titlePath,
      testId: createTestId(file, titlePath),
    });
  }
  inventory.playwright.push({ ...inventory.playwright[0], project: 'webkit' });
  add('api', 'standalone-api', 'tests/api/example.spec.ts');
  for (const project of ['combined-chromium', 'combined-firefox', 'combined-webkit'] as const) {
    add(project, 'combined-ui-api', 'tests/combined/example-api.spec.ts');
    add(project, 'combined-ui-api-database', 'tests/combined/example-database.spec.ts');
  }
  return inventory;
}

export function localProvenance(): ExecutionProvenance {
  return {
    origin: 'local',
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' },
  };
}

export function ciProvenance(): ExecutionProvenance {
  return {
    ...localProvenance(),
    origin: 'github-actions',
    workflow: FULL_REGRESSION_WORKFLOW,
    runId: '123456790',
    runAttempt: 1,
    ref: 'refs/heads/main',
    eventName: 'workflow_dispatch',
  };
}

export function fixture(provenance = localProvenance()) {
  const plan = createFullRegressionPlan(fullInventory(), provenance, START);
  const manifest = createFullRegressionManifest(plan, 'completed', FINISH);

  const playwright = createSemanticPlaywrightEvidence();
  const prototype = playwright.capabilities[0].results[0];
  playwright.executionId = plan.components.playwright.executionId;
  playwright.regressionId = plan.regressionId;
  playwright.scope = plan.components.playwright.scope;
  playwright.provenance = structuredClone(plan.provenance);
  playwright.startedAt = FUNCTIONAL_START;
  playwright.finishedAt = FUNCTIONAL_FINISH;
  playwright.capabilities = [];
  for (const { capabilityId, ...entry } of plan.inventory.playwright) {
    let capability = playwright.capabilities.find(capability => capability.capabilityId === capabilityId);
    if (!capability) {
      capability = { kind: 'functional', capabilityId, completeness: 'complete', results: [] };
      playwright.capabilities.push(capability);
    }
    capability.results.push({ ...structuredClone(prototype), ...structuredClone(entry) });
  }

  const performance = createPerformanceEvidence();
  performance.executionId = plan.components.k6.executionId;
  performance.regressionId = plan.regressionId;
  performance.scope = plan.components.k6.scope;
  performance.provenance = structuredClone(plan.provenance);
  performance.startedAt = PERFORMANCE_START;
  performance.finishedAt = PERFORMANCE_FINISH;
  const scenario = structuredClone(performance.capabilities[0].results[0]);
  const product = plan.inventory.performance.find(entry => entry.scenario === 'product-details')!;
  scenario.scenario = product.scenario;
  scenario.file = product.file;
  scenario.workload = structuredClone(product.workload);
  scenario.metrics!.checks = product.checks.map(name => ({ name, passedCount: 590, failedCount: 0 }));
  scenario.thresholds = product.thresholds.map((threshold, index): PerformanceThresholdResult => ({
    ...threshold,
    outcome: 'passed',
    actualValue: performance.capabilities[0].results[0].thresholds[index].actualValue!,
  }));
  performance.capabilities[0].results.push(scenario);

  return {
    plan, manifest, playwright, performance,
    associate: (evidence: unknown) => ({ evidence, referenceInventory: structuredClone(plan.inventory) }),
  };
}
