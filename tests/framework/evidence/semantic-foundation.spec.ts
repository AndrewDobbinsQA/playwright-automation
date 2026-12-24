import { expect, test } from '@playwright/test';

import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import type { IncompletePerformanceResult } from '../../../evidence/types/performance-result';
import type { RepositoryRevision } from '../../../evidence/types/provenance';
import { validateExecutionEnvelope } from '../../../evidence/validation/execution-envelope';
import { validateExecutionProvenance } from '../../../evidence/validation/provenance-validator';

import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';

const factories = [
  { source: 'Playwright', create: createPlaywrightEvidence },
  { source: 'BrowserStack', create: createBrowserStackEvidence },
  { source: 'k6', create: createPerformanceEvidence },
] as const;

function createReferenceInventory(
  framework: RepositoryRevision = {
    commitSha: 'a'.repeat(40),
    workingTreeState: 'clean',
  },
): ExpectedExecutionInventory {
  // Only the recorded revision is relevant to this validation stage.
  return { framework, playwright: [], browserstack: [], performance: [] };
}

function failedPerformanceEvidence() {
  const evidence = createPerformanceEvidence();
  const original = evidence.capabilities[0].results[0];
  const result: IncompletePerformanceResult = {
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

  evidence.executionStatus = 'failed-to-start';
  evidence.completeness = 'missing';
  evidence.capabilities[0].completeness = 'missing';
  evidence.capabilities[0].results = [result];

  return { evidence, result };
}

test.describe('Execution evidence semantic foundation', () => {
  test.describe('Execution envelope', () => {
    for (const { source, create } of factories) {
      test(`accepts a completed ${source} execution`, () => {
        expect(validateExecutionEnvelope(create())).toEqual([]);
      });

      test(`rejects a reversed ${source} execution timeline`, () => {
        const evidence = create();
        evidence.finishedAt = '2026-12-21T17:59:59Z';

        expect(validateExecutionEnvelope(evidence)).toEqual([
          expect.objectContaining({
            code: 'INVALID_EXECUTION_CHRONOLOGY',
            instancePath: '/finishedAt',
          }),
        ]);
      });

      test(`accepts a ${source} startup failure without results`, () => {
        const evidence: ExecutionEvidence = create();
        evidence.executionStatus = 'failed-to-start';
        evidence.completeness = 'missing';
        evidence.capabilities = [];

        expect(validateExecutionEnvelope(evidence)).toEqual([]);
      });
    }

    test('accepts equal start and finish timestamps', () => {
      const evidence = createPlaywrightEvidence();
      evidence.finishedAt = evidence.startedAt;
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });

    test('accepts chronology across midnight', () => {
      const evidence = createPlaywrightEvidence();
      evidence.startedAt = '2026-12-21T23:59:59Z';
      evidence.finishedAt = '2026-12-22T00:00:00Z';
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });

    test('accepts equivalent fractional-second timestamps', () => {
      const evidence = createPlaywrightEvidence();
      evidence.startedAt = '2026-12-21T18:00:00.123Z';
      evidence.finishedAt = '2026-12-21T18:00:00.123000Z';
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });

    test('rejects reversed chronology below millisecond precision', () => {
      const evidence = createPlaywrightEvidence();
      evidence.startedAt = '2026-12-21T18:00:00.1239Z';
      evidence.finishedAt = '2026-12-21T18:00:00.1238Z';
      expect(validateExecutionEnvelope(evidence)).toContainEqual(
        expect.objectContaining({
          code: 'INVALID_EXECUTION_CHRONOLOGY',
          instancePath: '/finishedAt',
        }),
      );
    });

    test('reports both uninterpretable timestamps', () => {
      const evidence = createPlaywrightEvidence();
      evidence.startedAt = 'invalid';
      evidence.finishedAt = 'invalid';

      expect(validateExecutionEnvelope(evidence)).toEqual([
        expect.objectContaining({
          code: 'INVALID_EXECUTION_TIMESTAMP',
          instancePath: '/startedAt',
        }),
        expect.objectContaining({
          code: 'INVALID_EXECUTION_TIMESTAMP',
          instancePath: '/finishedAt',
        }),
      ]);
    });

    for (const { source, create } of factories.slice(0, 2)) {
      test(`rejects ${source} results in a failed-to-start execution`, () => {
        const evidence = create();
        evidence.executionStatus = 'failed-to-start';

        expect(validateExecutionEnvelope(evidence)).toContainEqual(
          expect.objectContaining({
            code: 'EXECUTION_STATUS_MISMATCH',
            instancePath: '/capabilities/0/results',
          }),
        );
      });
    }

    test('accepts a k6 startup failure with an unassessed scenario record', () => {
      const { evidence } = failedPerformanceEvidence();
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });

    test('rejects a completed scenario in a failed-to-start k6 execution', () => {
      const evidence = createPerformanceEvidence();
      evidence.executionStatus = 'failed-to-start';

      expect(validateExecutionEnvelope(evidence)).toContainEqual(
        expect.objectContaining({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: '/capabilities/0/results/0/executionStatus',
        }),
      );
    });

    test('rejects workload metrics in a failed-to-start k6 execution', () => {
      const { evidence, result } = failedPerformanceEvidence();
      result.metrics = createPerformanceEvidence().capabilities[0].results[0].metrics;

      expect(validateExecutionEnvelope(evidence)).toContainEqual(
        expect.objectContaining({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: '/capabilities/0/results/0/metrics',
        }),
      );
    });

    test('rejects assessed thresholds in a failed-to-start k6 execution', () => {
      const { evidence, result } = failedPerformanceEvidence();
      result.thresholds[0] = {
        ...result.thresholds[0],
        outcome: 'passed',
        actualValue: 0,
      };

      expect(validateExecutionEnvelope(evidence)).toContainEqual(
        expect.objectContaining({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: '/capabilities/0/results/0/thresholds/0',
        }),
      );
    });

    test('rejects observed values on unassessed startup-failure thresholds', () => {
      const { evidence, result } = failedPerformanceEvidence();
      result.thresholds[0].actualValue = 0;

      expect(validateExecutionEnvelope(evidence)).toContainEqual(
        expect.objectContaining({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: '/capabilities/0/results/0/thresholds/0',
        }),
      );
    });

    test('allows an orchestrated completed k6 execution to contain a scenario startup failure', () => {
      const { evidence } = failedPerformanceEvidence();
      evidence.executionStatus = 'completed';
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });

    for (const executionStatus of ['interrupted', 'cancelled'] as const) {
      test(`preserves observed results from an ${executionStatus} execution`, () => {
        const evidence = createPlaywrightEvidence();
        evidence.executionStatus = executionStatus;
        evidence.completeness = 'partial';
        expect(validateExecutionEnvelope(evidence)).toEqual([]);
      });
    }

    test('does not interpret an ordinary failed test as invalid execution evidence', () => {
      const evidence = createPlaywrightEvidence();
      const result = evidence.capabilities[0].results[0];
      result.outcome = 'failed';
      result.attempts[0].status = 'failed';
      expect(validateExecutionEnvelope(evidence)).toEqual([]);
    });
  });

  test.describe('Execution provenance', () => {
    for (const { source, create } of factories) {
      test(`accepts matching ${source} framework provenance`, () => {
        expect(validateExecutionProvenance(create(), createReferenceInventory())).toEqual([]);
      });
    }

    test('rejects a different framework commit', () => {
      const evidence = createPlaywrightEvidence();
      evidence.provenance.framework.commitSha = 'c'.repeat(40);

      expect(validateExecutionProvenance(evidence, createReferenceInventory())).toEqual([
        expect.objectContaining({
          code: 'FRAMEWORK_REVISION_MISMATCH',
          instancePath: '/provenance/framework/commitSha',
        }),
      ]);
    });

    for (const workingTreeState of ['dirty', 'unknown'] as const) {
      test(`accepts matching recorded ${workingTreeState} working tree states`, () => {
        const evidence = createPlaywrightEvidence();
        const revision = { commitSha: 'a'.repeat(40), workingTreeState };
        evidence.provenance.framework = { ...revision };

        expect(validateExecutionProvenance(evidence, createReferenceInventory(revision))).toEqual([]);
      });

      test(`does not treat a ${workingTreeState} recorded tree as clean`, () => {
        const evidence = createPlaywrightEvidence();
        evidence.provenance.framework.workingTreeState = workingTreeState;

        expect(validateExecutionProvenance(evidence, createReferenceInventory())).toEqual([
          expect.objectContaining({
            code: 'FRAMEWORK_WORKING_TREE_MISMATCH',
            instancePath: '/provenance/framework/workingTreeState',
          }),
        ]);
      });
    }

    test('does not claim a clean revision for an inventory captured from a dirty tree', () => {
      const evidence = createPlaywrightEvidence();
      const inventory = createReferenceInventory({
        commitSha: 'a'.repeat(40),
        workingTreeState: 'dirty',
      });

      expect(validateExecutionProvenance(evidence, inventory)).toContainEqual(
        expect.objectContaining({ code: 'FRAMEWORK_WORKING_TREE_MISMATCH' }),
      );
    });

    for (const unavailable of ['evidence', 'inventory', 'both'] as const) {
      test(`rejects an unverifiable framework association with unavailable ${unavailable} revision`, () => {
        const evidence = createPlaywrightEvidence();
        const inventory = createReferenceInventory();
        const unknown: RepositoryRevision = { commitSha: null, workingTreeState: 'unknown' };

        if (unavailable !== 'inventory') evidence.provenance.framework = { ...unknown };
        if (unavailable !== 'evidence') inventory.framework = { ...unknown };

        expect(validateExecutionProvenance(evidence, inventory)).toContainEqual(
          expect.objectContaining({
            code: 'UNVERIFIABLE_FRAMEWORK_REVISION',
            instancePath: '/provenance/framework/commitSha',
          }),
        );
      });
    }

    test('reports revision and tree state mismatches independently', () => {
      const evidence = createPlaywrightEvidence();
      evidence.provenance.framework = {
        commitSha: 'c'.repeat(40),
        workingTreeState: 'dirty',
      };

      expect(validateExecutionProvenance(evidence, createReferenceInventory())).toEqual([
        expect.objectContaining({ code: 'FRAMEWORK_REVISION_MISMATCH' }),
        expect.objectContaining({ code: 'FRAMEWORK_WORKING_TREE_MISMATCH' }),
      ]);
    });

    test('does not infer application revision from framework revision', () => {
      const evidence = createPlaywrightEvidence();
      evidence.provenance.application = { commitSha: null, workingTreeState: 'unknown' };
      expect(validateExecutionProvenance(evidence, createReferenceInventory())).toEqual([]);
    });
  });

  test('does not modify evidence or reference inventory', () => {
    const evidence = createPlaywrightEvidence();
    evidence.finishedAt = '2026-12-21T17:59:59Z';
    const inventory = createReferenceInventory({
      commitSha: 'c'.repeat(40),
      workingTreeState: 'dirty',
    });
    const originalEvidence = structuredClone(evidence);
    const originalInventory = structuredClone(inventory);

    validateExecutionEnvelope(evidence);
    validateExecutionProvenance(evidence, inventory);

    expect(evidence).toEqual(originalEvidence);
    expect(inventory).toEqual(originalInventory);
  });

  test('does not retain errors between validations', () => {
    const invalid = createPlaywrightEvidence();
    invalid.finishedAt = '2026-12-21T17:59:59Z';
    expect(validateExecutionEnvelope(invalid)).not.toEqual([]);
    expect(validateExecutionEnvelope(createPlaywrightEvidence())).toEqual([]);

    invalid.provenance.framework.commitSha = 'c'.repeat(40);
    expect(validateExecutionProvenance(invalid, createReferenceInventory())).not.toEqual([]);
    expect(validateExecutionProvenance(createPlaywrightEvidence(), createReferenceInventory())).toEqual([]);
  });
});
