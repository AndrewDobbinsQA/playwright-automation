import { expect, test } from '@playwright/test';
import { expectInvalidEvidence } from './schema-assertions';

import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';

test.describe('Execution evidence schema validation', () => {
  test.describe('Valid execution evidence', () => {
    const fixtures = [
      { source: 'Playwright', createEvidence: createPlaywrightEvidence },
      { source: 'BrowserStack', createEvidence: createBrowserStackEvidence },
      { source: 'k6', createEvidence: createPerformanceEvidence },
    ];

    for (const { source, createEvidence } of fixtures) {
      test(`accepts valid ${source} execution evidence`, () => {
        const evidence = createEvidence();
        expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
      });
    }
  });

  test.describe('Validator behaviour', () => {
    test('does not modify valid execution evidence', () => {
      const evidence = createPlaywrightEvidence();
      const original = structuredClone(evidence);
      expect(validateExecutionEvidence(evidence).valid).toBe(true);
      expect(evidence).toEqual(original);
    });

    test('does not remove unexpected properties', () => {
      const evidence = { ...createPlaywrightEvidence(), unexpectedProperty: 'unexpected value' };
      const original = structuredClone(evidence);
      expect(validateExecutionEvidence(evidence).valid).toBe(false);
      expect(evidence).toEqual(original);
    });

    test('does not coerce invalid property types', () => {
      const evidence = { ...createPlaywrightEvidence(), schemaVersion: '1' };
      const original = structuredClone(evidence);
      expect(validateExecutionEvidence(evidence).valid).toBe(false);
      expect(evidence).toEqual(original);
    });

    test('does not populate missing required properties', () => {
      const { schemaVersion, ...evidence } = createPlaywrightEvidence();
      const original = structuredClone(evidence);
      expect(validateExecutionEvidence(evidence).valid).toBe(false);
      expect(evidence).toEqual(original);
    });

    test('returns structured validation errors', () => {
      const result = validateExecutionEvidence({ ...createPlaywrightEvidence(), schemaVersion: 2 });
      expect(result.valid).toBe(false);
      if (result.valid) throw new Error('Expected schema validation to fail');
      expect(result.errors).toContainEqual({
        instancePath: '/schemaVersion',
        schemaPath: expect.any(String),
        keyword: 'const',
        message: expect.any(String),
      });
    });

    test('reports multiple validation errors', () => {
      const result = validateExecutionEvidence({ ...createPlaywrightEvidence(), schemaVersion: 2, executionId: '' });
      expect(result.valid).toBe(false);
      if (result.valid) throw new Error('Expected schema validation to fail');
      expect(result.errors).toEqual(expect.arrayContaining([
        expect.objectContaining({ instancePath: '/schemaVersion', keyword: 'const' }),
        expect.objectContaining({ instancePath: '/executionId', keyword: 'minLength' }),
      ]));
    });

    test('does not retain errors between validations', () => {
      const evidence = createPlaywrightEvidence();
      expect(validateExecutionEvidence({ ...evidence, schemaVersion: 2 }).valid).toBe(false);
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });
  });

  test.describe('Execution envelope', () => {
    const invalidDocuments = [
      { name: 'an empty object', evidence: {}, keyword: 'required' },
      { name: 'a null value', evidence: null, keyword: 'type' },
      { name: 'an array', evidence: [], keyword: 'type' },
      { name: 'a string', evidence: 'invalid evidence', keyword: 'type' },
    ];
    for (const { name, evidence, keyword } of invalidDocuments) {
      test(`rejects ${name} as execution evidence`, () => {
        expectInvalidEvidence(evidence, '', keyword);
      });
    }

    const invalidProperties = [
      { name: 'an unsupported schema version', overrides: { schemaVersion: 2 }, instancePath: '/schemaVersion', keyword: 'const' },
      { name: 'an empty execution identifier', overrides: { executionId: '' }, instancePath: '/executionId', keyword: 'minLength' },
      { name: 'a whitespace-only execution identifier', overrides: { executionId: '   ' }, instancePath: '/executionId', keyword: 'pattern' },
      { name: 'an unsupported execution source', overrides: { source: 'unknown' }, instancePath: '/source', keyword: 'enum' },
      { name: 'an invalid start timestamp', overrides: { startedAt: 'invalid-timestamp' }, instancePath: '/startedAt', keyword: 'format' },
      { name: 'an invalid finish timestamp', overrides: { finishedAt: 'invalid-timestamp' }, instancePath: '/finishedAt', keyword: 'format' },
      { name: 'a non-UTC timestamp', overrides: { startedAt: '2026-12-21T18:00:00+01:00' }, instancePath: '/startedAt', keyword: 'pattern' },
      { name: 'an unsupported execution status', overrides: { executionStatus: 'unknown' }, instancePath: '/executionStatus', keyword: 'enum' },
      { name: 'an unsupported completeness status', overrides: { completeness: 'unknown' }, instancePath: '/completeness', keyword: 'enum' },
    ];
    for (const { name, overrides, instancePath, keyword } of invalidProperties) {
      test(`rejects ${name}`, () => {
        expectInvalidEvidence({ ...createPlaywrightEvidence(), ...overrides }, instancePath, keyword);
      });
    }

    test('accepts a failed-to-start execution without capability evidence', () => {
      const evidence = { ...createPlaywrightEvidence(), executionStatus: 'failed-to-start', completeness: 'missing', capabilities: [] };
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });
  });

  test.describe('Execution provenance', () => {
    test('accepts unavailable repository revisions', () => {
      const evidence = createPlaywrightEvidence();
      evidence.executionStatus = 'failed-to-start';
      evidence.completeness = 'missing';
      evidence.capabilities = [];
      evidence.provenance.framework = { commitSha: null, workingTreeState: 'unknown' };
      evidence.provenance.application = { commitSha: null, workingTreeState: 'unknown' };
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    test('accepts a dirty working tree', () => {
      const evidence = createPlaywrightEvidence();
      evidence.provenance.framework.workingTreeState = 'dirty';
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    const invalidRevisions = [
      { name: 'a malformed commit SHA', revision: { commitSha: 'abc123', workingTreeState: 'clean' }, path: '/commitSha', keyword: 'pattern' },
      { name: 'an uppercase commit SHA', revision: { commitSha: 'A'.repeat(40), workingTreeState: 'clean' }, path: '/commitSha', keyword: 'pattern' },
      { name: 'an unsupported working tree state', revision: { commitSha: 'a'.repeat(40), workingTreeState: 'unknown-state' }, path: '/workingTreeState', keyword: 'enum' },
      { name: 'an unavailable revision marked clean', revision: { commitSha: null, workingTreeState: 'clean' }, path: '/workingTreeState', keyword: 'const' },
      { name: 'an unavailable revision marked dirty', revision: { commitSha: null, workingTreeState: 'dirty' }, path: '/workingTreeState', keyword: 'const' },
    ];
    for (const { name, revision, path, keyword } of invalidRevisions) {
      for (const repository of ['framework', 'application'] as const) {
        test(`rejects ${name} for the ${repository} repository`, () => {
          const baseline = createPlaywrightEvidence();
          const evidence = { ...baseline, provenance: { ...baseline.provenance, [repository]: revision } };
          expectInvalidEvidence(evidence, `/provenance/${repository}${path}`, keyword);
        });
      }
    }

    test('rejects GitHub Actions metadata in local provenance', () => {
      const baseline = createPlaywrightEvidence();
      expectInvalidEvidence({ ...baseline, provenance: { ...baseline.provenance, runId: '123456789' } }, '/provenance', 'additionalProperties');
    });

    const invalidCiProperties = [
      { name: 'a zero run attempt', overrides: { runAttempt: 0 }, path: '/runAttempt', keyword: 'minimum' },
      { name: 'a fractional run attempt', overrides: { runAttempt: 1.5 }, path: '/runAttempt', keyword: 'type' },
      { name: 'a malformed run identifier', overrides: { runId: 'invalid-id' }, path: '/runId', keyword: 'pattern' },
      { name: 'a numeric run identifier', overrides: { runId: 123456789 }, path: '/runId', keyword: 'type' },
      { name: 'an empty workflow name', overrides: { workflow: '' }, path: '/workflow', keyword: 'minLength' },
      { name: 'an empty Git reference', overrides: { ref: '' }, path: '/ref', keyword: 'minLength' },
      { name: 'an empty event name', overrides: { eventName: '' }, path: '/eventName', keyword: 'minLength' },
    ];
    for (const { name, overrides, path, keyword } of invalidCiProperties) {
      test(`rejects ${name} in GitHub Actions provenance`, () => {
        const baseline = createBrowserStackEvidence();
        const evidence = { ...baseline, provenance: { ...baseline.provenance, ...overrides } };
        expectInvalidEvidence(evidence, `/provenance${path}`, keyword);
      });
    }

    test('rejects GitHub Actions provenance without a run identifier', () => {
      const baseline = createBrowserStackEvidence();
      if (baseline.provenance.origin !== 'github-actions') {
        throw new Error('Expected GitHub Actions fixture provenance');
      }
      const { runId, ...provenance } = baseline.provenance;
      expectInvalidEvidence({ ...baseline, provenance }, '/provenance', 'required');
    });
  });
});
