import { expect, test } from '@playwright/test';

import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import type { IncompletePerformanceResult } from '../../../evidence/types/performance-result';
import type { SemanticValidationCode } from '../../../evidence/validation/semantic-errors';
import {
  validateSemanticExecutionEvidence,
  type SemanticValidationPhase,
} from '../../../evidence/validation/semantic-validator';

import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

const factories = [
  { source: 'Playwright', create: createSemanticPlaywrightEvidence },
  { source: 'BrowserStack', create: createSemanticBrowserStackEvidence },
  { source: 'k6', create: createSemanticPerformanceEvidence },
] as const;

function expectSemanticFailure(
  evidence: ExecutionEvidence,
  phase: SemanticValidationPhase,
  code: SemanticValidationCode,
  inventory = createSemanticInventory(),
): void {
  const result = validateSemanticExecutionEvidence(evidence, inventory);

  expect(result).toMatchObject({
    valid: false,
    stage: 'semantic',
    phase,
    errors: expect.arrayContaining([expect.objectContaining({ code })]),
  });
  expect(result).not.toHaveProperty('coverage');
  expect(result).not.toHaveProperty('evidence');
}

test.describe('Unified semantic execution evidence validation', () => {
  for (const { source, create } of factories) {
    test(`accepts consistent targeted ${source} evidence with derived coverage`, () => {
      const evidence = create();

      expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toEqual({
        valid: true,
        evidence,
        coverage: {
          expected: 1,
          complete: 1,
          partial: 0,
          missing: 0,
          completeness: 'complete',
          capabilities: [
            {
              capabilityId: evidence.capabilities[0].capabilityId,
              expected: 1,
              complete: 1,
              partial: 0,
              missing: 0,
              completeness: 'complete',
            },
          ],
        },
      });
    });
  }

  test('accepts a failed functional assessment without treating evidence as invalid', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const result = evidence.capabilities[0].results[0];
    result.attempts[0].status = 'failed';
    result.outcome = 'failed';

    expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toMatchObject({
      valid: true,
      coverage: { complete: 1, completeness: 'complete' },
    });
  });

  test('accepts an accurately reported expected-failure safeguard violation as a failed test', () => {
    const evidence = createSemanticBrowserStackEvidence();
    const result = evidence.capabilities[0].results[0];
    result.attempts[0].status = 'failed';
    result.attempts[0].expectedStatus = 'failed';
    result.attempts[0].expectedFailure = { status: 'violated' };
    result.outcome = 'failed';

    expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toMatchObject({
      valid: true,
      coverage: { complete: 1, completeness: 'complete' },
    });
  });

  test('accepts truthful partial full-regression evidence', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.completeness = 'partial';
    evidence.capabilities[0].completeness = 'partial';

    expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toMatchObject({
      valid: true,
      coverage: { expected: 3, complete: 1, missing: 2, completeness: 'partial' },
    });
  });

  test('accepts an explicitly skipped test without claiming complete evidence', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const result = evidence.capabilities[0].results[0];
    result.attempts[0].status = 'skipped';
    result.attempts[0].expectedStatus = 'skipped';
    result.outcome = 'skipped';
    evidence.capabilities[0].completeness = 'partial';
    evidence.completeness = 'partial';

    expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toMatchObject({
      valid: true,
      coverage: { expected: 1, partial: 1, completeness: 'partial' },
    });
  });

  for (const { source, create } of factories) {
    test(`accepts known revision ${source} startup failure with missing evidence`, () => {
      const evidence: ExecutionEvidence = create();
      evidence.executionStatus = 'failed-to-start';
      evidence.completeness = 'missing';
      evidence.capabilities = [];

      expect(validateSemanticExecutionEvidence(evidence, createSemanticInventory())).toMatchObject({
        valid: true,
        coverage: { expected: 1, missing: 1, completeness: 'missing' },
      });
    });
  }

  test('accepts a mixed full performance execution with a scenario that failed to start', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.scope = { source: 'k6', mode: 'full' };
    const inventory = createSemanticInventory();
    const product = inventory.performance.find(entry => entry.scenario === 'product-details')!;
    const incomplete: IncompletePerformanceResult = {
      kind: 'performance',
      source: 'k6',
      scenario: product.scenario,
      file: product.file,
      workload: { ...product.workload },
      executionStatus: 'failed-to-start',
      outcome: 'not-assessed',
      thresholds: product.thresholds.map(threshold => ({ ...threshold, outcome: 'not-assessed' })),
    };
    evidence.capabilities[0].results.push(incomplete);
    evidence.capabilities[0].completeness = 'partial';
    evidence.completeness = 'partial';

    expect(validateSemanticExecutionEvidence(evidence, inventory)).toMatchObject({
      valid: true,
      coverage: { expected: 2, complete: 1, missing: 1, completeness: 'partial' },
    });
  });

  test('accepts matched dirty provenance without claiming the revision is clean', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    evidence.provenance.framework.workingTreeState = 'dirty';
    inventory.framework.workingTreeState = 'dirty';

    expect(validateSemanticExecutionEvidence(evidence, inventory)).toMatchObject({
      valid: true,
      evidence: { provenance: { framework: { workingTreeState: 'dirty' } } },
    });
  });

  test('rejects unavailable framework identity before inventory reconciliation', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.provenance.framework = { commitSha: null, workingTreeState: 'unknown' };
    expectSemanticFailure(evidence, 'execution', 'UNVERIFIABLE_FRAMEWORK_REVISION');
  });

  test('stops before scope validation if execution chronology and provenance are invalid', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.finishedAt = '2026-12-21T17:59:00Z';
    evidence.provenance.framework.commitSha = 'c'.repeat(40);
    evidence.scope = { source: 'playwright', mode: 'targeted', projects: ['api'] };

    const result = validateSemanticExecutionEvidence(evidence, createSemanticInventory());
    expect(result).toMatchObject({
      valid: false,
      stage: 'semantic',
      phase: 'execution',
      errors: [
        expect.objectContaining({ code: 'INVALID_EXECUTION_CHRONOLOGY' }),
        expect.objectContaining({ code: 'FRAMEWORK_REVISION_MISMATCH' }),
      ],
    });
    expect(result).not.toHaveProperty('coverage');
  });

  test('stops before outcome assessment when scope cannot be established', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'targeted', projects: ['api'] };
    evidence.capabilities[0].results[0].outcome = 'failed';
    expectSemanticFailure(evidence, 'inventory', 'INVENTORY_SCOPE_MISMATCH');
  });

  test('rejects an out-of-scope result', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].project = 'firefox';
    expectSemanticFailure(evidence, 'inventory', 'UNEXPECTED_EXECUTION');
  });

  test('rejects duplicated results', () => {
    const evidence = createSemanticBrowserStackEvidence();
    evidence.capabilities[0].results.push(structuredClone(evidence.capabilities[0].results[0]));
    expectSemanticFailure(evidence, 'inventory', 'DUPLICATE_EXECUTION');
  });

  test('rejects an inconsistent functional outcome before accepting completeness', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'failed';
    evidence.completeness = 'missing';
    expectSemanticFailure(evidence, 'outcomes', 'FUNCTIONAL_OUTCOME_MISMATCH');
  });

  test('rejects a claimed expected failure without successful safeguard verification', () => {
    const evidence = createSemanticBrowserStackEvidence();
    const result = evidence.capabilities[0].results[0];
    result.attempts[0].status = 'failed';
    result.attempts[0].expectedStatus = 'failed';
    result.attempts[0].expectedFailure = { status: 'unverified' };
    result.outcome = 'expected-failure';
    expectSemanticFailure(evidence, 'outcomes', 'FUNCTIONAL_OUTCOME_MISMATCH');
  });

  test('rejects a mismatched k6 threshold value before accepting completeness', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.capabilities[0].results[0].thresholds[0].actualValue = 1;
    expectSemanticFailure(evidence, 'outcomes', 'PERFORMANCE_THRESHOLD_VALUE_MISMATCH');
  });

  test('rejects an unexpected k6 workload configuration', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.capabilities[0].results[0].workload.virtualUsers = 1;
    expectSemanticFailure(evidence, 'outcomes', 'PERFORMANCE_WORKLOAD_MISMATCH');
  });

  test('rejects exaggerated full-regression completeness', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    expectSemanticFailure(evidence, 'completeness', 'EXECUTION_COMPLETENESS_MISMATCH');
  });

  test('rejects independently overstated capability completeness', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.completeness = 'partial';
    expectSemanticFailure(evidence, 'completeness', 'CAPABILITY_COMPLETENESS_MISMATCH');
  });

  test('preserves input evidence and inventory during validation', () => {
    const evidence = createSemanticPerformanceEvidence();
    const inventory = createSemanticInventory();
    const evidenceBefore = structuredClone(evidence);
    const inventoryBefore = structuredClone(inventory);

    expect(validateSemanticExecutionEvidence(evidence, inventory).valid).toBe(true);
    expect(evidence).toEqual(evidenceBefore);
    expect(inventory).toEqual(inventoryBefore);
  });

  test('does not alter the result of subsequent independent validations', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    evidence.capabilities[0].results[0].outcome = 'failed';

    expect(validateSemanticExecutionEvidence(evidence, inventory).valid).toBe(false);
    expect(validateSemanticExecutionEvidence(createSemanticPlaywrightEvidence(), inventory).valid).toBe(true);
  });
});
