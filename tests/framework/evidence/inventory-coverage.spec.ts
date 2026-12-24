import { expect, test } from '@playwright/test';

import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import type { IncompletePerformanceResult } from '../../../evidence/types/performance-result';
import type { SemanticValidationCode } from '../../../evidence/validation/semantic-errors';
import {
  reconcileExecutionInventory,
  validateInventoryCoverage,
} from '../../../evidence/validation/inventory-coverage';

import {
  CATALOGUE_INTEGRITY_TEST_ID,
  HOMEPAGE_TEST_ID,
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

function expectError(
  evidence: ExecutionEvidence,
  code: SemanticValidationCode,
  instancePath: string,
  inventory = createSemanticInventory(),
): void {
  expect(validateInventoryCoverage(evidence, inventory)).toContainEqual(
    expect.objectContaining({ code, instancePath }),
  );
}

function coverageFor(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory = createSemanticInventory(),
) {
  const result = reconcileExecutionInventory(evidence, inventory);
  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error('Expected inventory reconciliation to succeed');
  return result.coverage;
}

function createFullPlaywrightEvidence() {
  const evidence = createSemanticPlaywrightEvidence();
  evidence.scope = { source: 'playwright', mode: 'full' };
  const homepage = evidence.capabilities[0].results[0];
  evidence.capabilities[0].results.push({
    ...structuredClone(homepage),
    project: 'firefox',
  });
  evidence.capabilities.push({
    kind: 'functional',
    capabilityId: 'standalone-database',
    completeness: 'complete',
    results: [{
      ...structuredClone(homepage),
      project: 'database',
      file: 'tests/database/products/catalogue-integrity.spec.ts',
      testId: CATALOGUE_INTEGRITY_TEST_ID,
      titlePath: ['Product catalogue integrity', 'Product catalogue contains products'],
    }],
  });
  return evidence;
}

const factories = [
  { source: 'Playwright', create: createSemanticPlaywrightEvidence },
  { source: 'BrowserStack', create: createSemanticBrowserStackEvidence },
  { source: 'k6', create: createSemanticPerformanceEvidence },
] as const;

function unassessedPerformanceResult(
  evidence: ReturnType<typeof createSemanticPerformanceEvidence>,
): IncompletePerformanceResult {
  const original = evidence.capabilities[0].results[0];
  return {
    kind: original.kind,
    source: original.source,
    scenario: original.scenario,
    file: original.file,
    workload: original.workload,
    executionStatus: 'failed-to-start',
    outcome: 'not-assessed',
    thresholds: original.thresholds.map(({ metric, expression, unit }) => ({
      metric,
      expression,
      unit,
      outcome: 'not-assessed',
    })),
  };
}

test.describe('Execution inventory coverage', () => {
  test.describe('Scope and identity', () => {
    for (const { source, create } of factories) {
      test(`accepts complete targeted ${source} evidence`, () => {
        const evidence = create();
        expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
        expect(coverageFor(evidence)).toMatchObject({
          expected: 1, complete: 1, partial: 0, missing: 0, completeness: 'complete',
        });
      });
    }

    test('accepts a complete full Playwright scope', () => {
      const evidence = createFullPlaywrightEvidence();
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
      expect(coverageFor(evidence)).toEqual({
        expected: 3,
        complete: 3,
        partial: 0,
        missing: 0,
        completeness: 'complete',
        capabilities: [
          {
            capabilityId: 'standalone-database',
            expected: 1, complete: 1, partial: 0, missing: 0, completeness: 'complete',
          },
          {
            capabilityId: 'standalone-ui',
            expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete',
          },
        ],
      });
    });

    test('does not mistake a logical test executed in two projects for a duplicate', () => {
      const evidence = createFullPlaywrightEvidence();
      evidence.scope = {
        source: 'playwright',
        mode: 'targeted',
        projects: ['chromium', 'firefox'],
        testIds: [HOMEPAGE_TEST_ID],
      };
      evidence.capabilities.pop();
      expect(coverageFor(evidence).complete).toBe(2);
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('rejects an unresolved targeted test identity', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.scope = {
        source: 'playwright',
        mode: 'targeted',
        projects: ['chromium'],
        testIds: ['unknown-test'],
      };

      expectError(evidence, 'INVENTORY_SCOPE_MISMATCH', '/scope');
    });

    test('rejects a BrowserStack scenario absent from the reference inventory', () => {
      const evidence = createSemanticBrowserStackEvidence();
      evidence.scope.scenario = 'customer-profile-integrity';
      expectError(evidence, 'INVENTORY_SCOPE_MISMATCH', '/scope');
    });

    test('rejects an empty reference inventory for full Playwright scope', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.scope = { source: 'playwright', mode: 'full' };
      const inventory = createSemanticInventory();
      inventory.playwright = [];
      expectError(evidence, 'INVENTORY_SCOPE_MISMATCH', '/scope', inventory);
    });

    test('rejects duplicate reference execution identities', () => {
      const evidence = createSemanticPlaywrightEvidence();
      const inventory = createSemanticInventory();
      inventory.playwright.push(structuredClone(inventory.playwright[0]));
      expectError(evidence, 'DUPLICATE_EXPECTED_EXECUTION', '/scope', inventory);
    });

    test('rejects a Playwright result from a project outside the targeted scope', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].project = 'firefox';
      expectError(evidence, 'UNEXPECTED_EXECUTION', '/capabilities/0/results/0');
    });

    test('rejects an unselected logical test', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].testId = CATALOGUE_INTEGRITY_TEST_ID;
      expectError(evidence, 'UNEXPECTED_EXECUTION', '/capabilities/0/results/0');
    });

    test('rejects a BrowserStack result outside the selected platform', () => {
      const evidence = createSemanticBrowserStackEvidence();
      evidence.capabilities[0].results[0].project = 'browserstack-edge-windows';
      expectError(evidence, 'UNEXPECTED_EXECUTION', '/capabilities/0/results/0');
    });

    test('rejects a performance result outside the selected scenario', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.capabilities[0].results[0].scenario = 'product-details';
      expectError(evidence, 'UNEXPECTED_EXECUTION', '/capabilities/0/results/0');
    });

    for (const { source, create } of factories) {
      test(`rejects a mismatched ${source} specification path`, () => {
        const evidence = create();
        evidence.capabilities[0].results[0].file = 'unexpected.spec.ts';
        expectError(evidence, 'EXECUTION_METADATA_MISMATCH', '/capabilities/0/results/0');
      });
    }

    test('rejects a functional title hierarchy inconsistent with the canonical test', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].titlePath = ['different title'];
      expectError(evidence, 'EXECUTION_METADATA_MISMATCH', '/capabilities/0/results/0');
    });

    test('rejects a different title hierarchy with the same leaf title', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].titlePath.unshift('Unexpected suite');
      expectError(evidence, 'EXECUTION_METADATA_MISMATCH', '/capabilities/0/results/0');
    });

    test('rejects a result attributed to the wrong capability', () => {
      const evidence = createFullPlaywrightEvidence();
      const result = evidence.capabilities[0].results.shift()!;
      evidence.capabilities[1].results.push(result);
      expectError(evidence, 'EXECUTION_METADATA_MISMATCH', '/capabilities/1/results/1');
    });

    test('rejects even an empty capability group outside the scope', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities.push({
        kind: 'functional',
        capabilityId: 'standalone-database',
        completeness: 'missing',
        results: [],
      });
      expectError(evidence, 'UNEXPECTED_CAPABILITY', '/capabilities/1/capabilityId');
    });

    test('rejects duplicate capability groups', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities.push({
        ...structuredClone(evidence.capabilities[0]),
        results: [],
      });
      expectError(evidence, 'DUPLICATE_CAPABILITY', '/capabilities/1/capabilityId');
    });

    test('rejects duplicate functional executions within a capability', () => {
      const evidence = createSemanticPlaywrightEvidence();
      const results = evidence.capabilities[0].results;
      results.push(structuredClone(results[0]));
      expectError(evidence, 'DUPLICATE_EXECUTION', '/capabilities/0/results/1');
    });

    test('rejects duplicate functional executions across capability groups', () => {
      const evidence = createFullPlaywrightEvidence();
      evidence.capabilities[1].results.push(structuredClone(evidence.capabilities[0].results[0]));
      expectError(evidence, 'DUPLICATE_EXECUTION', '/capabilities/1/results/1');
    });

    test('rejects duplicate BrowserStack executions', () => {
      const evidence = createSemanticBrowserStackEvidence();
      const results = evidence.capabilities[0].results;
      results.push(structuredClone(results[0]));
      expectError(evidence, 'DUPLICATE_EXECUTION', '/capabilities/0/results/1');
    });

    test('rejects duplicate performance executions', () => {
      const evidence = createSemanticPerformanceEvidence();
      const results = evidence.capabilities[0].results;
      results.push(structuredClone(results[0]));
      expectError(evidence, 'DUPLICATE_EXECUTION', '/capabilities/0/results/1');
    });
  });

  test.describe('Derived completeness', () => {
    test('rejects targeted results presented as complete full regression evidence', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.scope = { source: 'playwright', mode: 'full' };
      expect(coverageFor(evidence)).toMatchObject({
        expected: 3, complete: 1, partial: 0, missing: 2, completeness: 'partial',
      });
      expectError(evidence, 'EXECUTION_COMPLETENESS_MISMATCH', '/completeness');
      expectError(evidence, 'CAPABILITY_COMPLETENESS_MISMATCH', '/capabilities/0/completeness');
    });

    test('accepts truthful partial full-regression evidence', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.scope = { source: 'playwright', mode: 'full' };
      evidence.completeness = 'partial';
      evidence.capabilities[0].completeness = 'partial';
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('calculates missing coverage for an omitted expected capability', () => {
      const evidence = createFullPlaywrightEvidence();
      evidence.capabilities.pop();
      evidence.completeness = 'partial';
      expect(coverageFor(evidence).capabilities).toContainEqual({
        capabilityId: 'standalone-database',
        expected: 1, complete: 0, partial: 0, missing: 1, completeness: 'missing',
      });
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    for (const { source, create } of factories) {
      test(`accepts honest missing ${source} evidence without capability groups`, () => {
        const evidence: ExecutionEvidence = create();
        evidence.capabilities = [];
        evidence.executionStatus = 'failed-to-start';
        evidence.completeness = 'missing';
        expect(coverageFor(evidence)).toMatchObject({
          expected: 1, complete: 0, partial: 0, missing: 1, completeness: 'missing',
        });
        expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
      });
    }

    test('accepts an explicitly missing empty capability group', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results = [];
      evidence.capabilities[0].completeness = 'missing';
      evidence.completeness = 'missing';
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('rejects overstated completeness when all results are absent', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results = [];
      expectError(evidence, 'EXECUTION_COMPLETENESS_MISMATCH', '/completeness');
      expectError(evidence, 'CAPABILITY_COMPLETENESS_MISMATCH', '/capabilities/0/completeness');
    });

    test('rejects understated execution completeness', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.completeness = 'partial';
      expectError(evidence, 'EXECUTION_COMPLETENESS_MISMATCH', '/completeness');
    });

    test('rejects understated capability completeness', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].completeness = 'missing';
      expectError(evidence, 'CAPABILITY_COMPLETENESS_MISMATCH', '/capabilities/0/completeness');
    });

    for (const outcome of ['passed', 'failed', 'flaky', 'expected-failure', 'unexpected-pass', 'timed-out'] as const) {
      test(`counts a recorded ${outcome} functional outcome as complete evidence`, () => {
        const evidence = createSemanticPlaywrightEvidence();
        // Outcome/attempt consistency is verified in its own validation stage.
        evidence.capabilities[0].results[0].outcome = outcome;
        expect(coverageFor(evidence).completeness).toBe('complete');
      });
    }

    for (const outcome of ['skipped', 'interrupted'] as const) {
      test(`counts an explicit ${outcome} functional outcome as partial evidence`, () => {
        const evidence = createSemanticPlaywrightEvidence();
        const result = evidence.capabilities[0].results[0];
        result.outcome = outcome;
        result.attempts[0].status = outcome;
        expect(coverageFor(evidence)).toMatchObject({
          expected: 1, complete: 0, partial: 1, missing: 0, completeness: 'partial',
        });
        expectError(evidence, 'EXECUTION_COMPLETENESS_MISMATCH', '/completeness');
        evidence.capabilities[0].completeness = 'partial';
        evidence.completeness = 'partial';
        expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
      });
    }

    test('keeps completeness independent from the orchestration execution status', () => {
      const evidence = createFullPlaywrightEvidence();
      evidence.executionStatus = 'interrupted';
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('counts an assessed failed performance result as complete evidence', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.capabilities[0].results[0].outcome = 'failed';
      expect(coverageFor(evidence).completeness).toBe('complete');
    });

    test('counts an unassessed scenario without observations as missing', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.capabilities[0].results = [unassessedPerformanceResult(evidence)];
      evidence.executionStatus = 'failed-to-start';
      evidence.capabilities[0].completeness = 'missing';
      evidence.completeness = 'missing';
      expect(coverageFor(evidence)).toMatchObject({
        expected: 1, complete: 0, partial: 0, missing: 1, completeness: 'missing',
      });
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('counts an interrupted performance scenario with metrics as partial evidence', () => {
      const evidence = createSemanticPerformanceEvidence();
      const metrics = evidence.capabilities[0].results[0].metrics;
      const result = unassessedPerformanceResult(evidence);
      result.executionStatus = 'interrupted';
      result.metrics = metrics;
      evidence.capabilities[0].results = [result];
      evidence.executionStatus = 'interrupted';
      evidence.capabilities[0].completeness = 'partial';
      evidence.completeness = 'partial';
      expect(coverageFor(evidence)).toMatchObject({
        expected: 1, complete: 0, partial: 1, missing: 0, completeness: 'partial',
      });
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('does not treat a completed but unassessed scenario as complete', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.capabilities[0].results[0].outcome = 'not-assessed';
      expect(coverageFor(evidence).completeness).toBe('partial');
      expectError(evidence, 'EXECUTION_COMPLETENESS_MISMATCH', '/completeness');
    });

    test('distinguishes a recorded zero threshold value from no observation', () => {
      const evidence = createSemanticPerformanceEvidence();
      const result = unassessedPerformanceResult(evidence);
      result.executionStatus = 'interrupted';
      result.thresholds[0].actualValue = 0;
      evidence.capabilities[0].results = [result];
      expect(coverageFor(evidence).completeness).toBe('partial');
    });

    test('reports a missing performance scenario in full performance scope', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.scope = { source: 'k6', mode: 'full' };
      evidence.completeness = 'partial';
      evidence.capabilities[0].completeness = 'partial';
      expect(coverageFor(evidence)).toMatchObject({
        expected: 2, complete: 1, partial: 0, missing: 1, completeness: 'partial',
      });
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('recognises a complete assessment of both performance scenarios', () => {
      const evidence = createSemanticPerformanceEvidence();
      evidence.scope = { source: 'k6', mode: 'full' };
      const original = evidence.capabilities[0].results[0];
      evidence.capabilities[0].results.push({
        ...structuredClone(original),
        scenario: 'product-details',
        file: 'performance/tests/api/product-details.ts',
      });
      expect(coverageFor(evidence)).toMatchObject({
        expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete',
      });
      expect(validateInventoryCoverage(evidence, createSemanticInventory())).toEqual([]);
    });

    test('derives the same coverage regardless of declared completeness', () => {
      const evidence = createSemanticPlaywrightEvidence();
      const expected = coverageFor(evidence);
      evidence.completeness = 'missing';
      evidence.capabilities[0].completeness = 'partial';
      expect(coverageFor(evidence)).toEqual(expected);
    });
  });

  test('reconciliation is deterministic across inventory and capability ordering', () => {
    const evidence = createFullPlaywrightEvidence();
    const inventory = createSemanticInventory();
    const expected = coverageFor(evidence, inventory);

    inventory.playwright.reverse();
    evidence.capabilities.reverse();
    evidence.capabilities[1].results.reverse();

    expect(coverageFor(evidence, inventory)).toEqual(expected);
  });

  test('does not modify evidence or inventory during reconciliation', () => {
    const evidence = createFullPlaywrightEvidence();
    const inventory = createSemanticInventory();
    const originalEvidence = structuredClone(evidence);
    const originalInventory = structuredClone(inventory);

    validateInventoryCoverage(evidence, inventory);

    expect(evidence).toEqual(originalEvidence);
    expect(inventory).toEqual(originalInventory);
  });

  test('does not expose coverage totals after an identity reconciliation error', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].testId = 'unknown';
    const result = reconcileExecutionInventory(evidence, createSemanticInventory());
    expect(result.valid).toBe(false);
    expect(result).not.toHaveProperty('coverage');
  });
});
