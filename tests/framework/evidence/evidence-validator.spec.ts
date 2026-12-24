import { expect, test } from '@playwright/test';

import { validateExecutionEvidenceAgainstInventory } from '../../../evidence/validation/evidence-validator';
import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';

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

test.describe('Common evidence validation entry point', () => {
  for (const { source, create } of factories) {
    test(`validates a complete ${source} document through both stages`, () => {
      const evidence = create();
      const result = validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory());

      expect(result).toMatchObject({
        valid: true,
        evidence,
        coverage: { expected: 1, complete: 1, completeness: 'complete' },
      });
    });
  }

  for (const input of [null, [], {}, 'invalid evidence']) {
    test(`rejects malformed input ${JSON.stringify(input)} at the schema stage`, () => {
      const result = validateExecutionEvidenceAgainstInventory(input, createSemanticInventory());

      expect(result).toMatchObject({ valid: false, stage: 'schema' });
      expect(result).not.toHaveProperty('coverage');
      expect(result).not.toHaveProperty('evidence');
    });
  }

  test('rejects unexpected properties rather than removing them', () => {
    const evidence = {
      ...createSemanticPlaywrightEvidence(),
      unexpectedProperty: true,
    };
    const result = validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory());

    expect(result).toMatchObject({ valid: false, stage: 'schema' });
    expect(evidence.unexpectedProperty).toBe(true);
  });

  test('stops before semantic validation for a structurally invalid timestamp', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.startedAt = 'invalid timestamp';
    evidence.provenance.framework.commitSha = 'c'.repeat(40);

    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toMatchObject({
      valid: false, stage: 'schema',
    });
  });

  test('rejects a structurally valid but semantically reversed timeline', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.finishedAt = '2026-12-21T17:59:59Z';

    expect(validateExecutionEvidence(evidence).valid).toBe(true);
    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toMatchObject({
      valid: false,
      stage: 'semantic',
      phase: 'execution',
      errors: expect.arrayContaining([expect.objectContaining({ code: 'INVALID_EXECUTION_CHRONOLOGY' })]),
    });
  });

  test('rejects a structurally valid but inconsistent functional outcome', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.capabilities[0].results[0].outcome = 'failed';

    expect(validateExecutionEvidence(evidence).valid).toBe(true);
    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toMatchObject({
      valid: false,
      stage: 'semantic',
      phase: 'outcomes',
      errors: expect.arrayContaining([expect.objectContaining({ code: 'FUNCTIONAL_OUTCOME_MISMATCH' })]),
    });
  });

  test('rejects structurally valid performance evidence with an incorrect observed threshold value', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.capabilities[0].results[0].thresholds[0].actualValue = 1;

    expect(validateExecutionEvidence(evidence).valid).toBe(true);
    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toMatchObject({
      valid: false,
      stage: 'semantic',
      phase: 'outcomes',
      errors: expect.arrayContaining([expect.objectContaining({ code: 'PERFORMANCE_THRESHOLD_VALUE_MISMATCH' })]),
    });
  });

  test('rejects structurally valid but exaggerated coverage', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };

    expect(validateExecutionEvidence(evidence).valid).toBe(true);
    const result = validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory());
    expect(result).toMatchObject({
      valid: false,
      stage: 'semantic',
      phase: 'completeness',
    });
    expect(result).not.toHaveProperty('coverage');
  });

  test('accepts a structurally and semantically valid missing execution record', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.completeness = 'missing';
    evidence.capabilities = [];

    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toMatchObject({
      valid: true,
      coverage: { expected: 1, missing: 1, completeness: 'missing' },
    });
  });

  test('returns structured schema diagnostics unchanged', () => {
    const evidence = { schemaVersion: 1 };
    const schema = validateExecutionEvidence(evidence);
    expect(schema.valid).toBe(false);
    if (schema.valid) throw new Error('Expected schema validation failure');
    expect(validateExecutionEvidenceAgainstInventory(evidence, createSemanticInventory())).toEqual({
      valid: false, stage: 'schema', errors: schema.errors,
    });
  });
});
