import { expect, test } from '@playwright/test';
import { expectInvalidEvidence } from './schema-assertions';

import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';

test.describe('Capability and cross-source schema validation', () => {
  test.describe('Capability evidence', () => {
    const invalidCapabilities = [
      { name: 'unknown capability ID', overrides: { capabilityId: 'unknown' }, path: '/capabilityId', keyword: 'enum' },
      { name: 'performance capability ID on functional evidence', overrides: { capabilityId: 'api-performance' }, path: '/capabilityId', keyword: 'enum' },
      { name: 'unknown capability kind', overrides: { kind: 'unknown' }, path: '/kind', keyword: 'const' },
      { name: 'unknown capability completeness', overrides: { completeness: 'unknown' }, path: '/completeness', keyword: 'enum' },
      { name: 'unexpected aggregate counts', overrides: { passedCount: 1 }, path: '', keyword: 'additionalProperties' },
      { name: 'non-array results', overrides: { results: {} }, path: '/results', keyword: 'type' },
    ];

    for (const { name, overrides, path, keyword } of invalidCapabilities) {
      test(`rejects ${name}`, () => {
        const evidence = createPlaywrightEvidence();
        expectInvalidEvidence({ ...evidence, capabilities: [{ ...evidence.capabilities[0], ...overrides }] }, `/capabilities/0${path}`, keyword);
      });
    }

    test('rejects functional capability ID on performance evidence', () => {
      const evidence = createPerformanceEvidence();
      expectInvalidEvidence({ ...evidence, capabilities: [{ ...evidence.capabilities[0], capabilityId: 'standalone-api' }] }, '/capabilities/0/capabilityId', 'const');
    });

    test('rejects capability without results', () => {
      const evidence = createPlaywrightEvidence();
      const { results, ...capability } = evidence.capabilities[0];
      expectInvalidEvidence({ ...evidence, capabilities: [capability] }, '/capabilities/0', 'required');
    });

    test('accepts missing capability evidence with no results', () => {
      const evidence = createPlaywrightEvidence();
      evidence.completeness = 'missing';
      evidence.executionStatus = 'failed-to-start';
      evidence.capabilities[0].completeness = 'missing';
      evidence.capabilities[0].results = [];
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    test('rejects performance result within functional capability', () => {
      const evidence = createPlaywrightEvidence();
      expectInvalidEvidence({ ...evidence, capabilities: [{ ...evidence.capabilities[0], results: createPerformanceEvidence().capabilities[0].results }] }, '/capabilities/0/results/0/kind', 'const');
    });

    test('rejects functional result within performance capability', () => {
      const evidence = createPerformanceEvidence();
      expectInvalidEvidence({ ...evidence, capabilities: [{ ...evidence.capabilities[0], results: createPlaywrightEvidence().capabilities[0].results }] }, '/capabilities/0/results/0/kind', 'const');
    });
  });

  test.describe('Cross-source consistency', () => {
    const factories = [createPlaywrightEvidence, createBrowserStackEvidence, createPerformanceEvidence];
    for (const createEvidence of factories) {
      for (const createOtherEvidence of factories) {
        const source = createEvidence().source;
        const otherSource = createOtherEvidence().source;
        if (source === otherSource) continue;

        test(`rejects ${otherSource} scope within ${source} execution`, () => {
          const evidence = createEvidence();
          expectInvalidEvidence({ ...evidence, scope: createOtherEvidence().scope }, '/scope/source', 'const');
        });

        test(`rejects ${otherSource} capability evidence within ${source} execution`, () => {
          const evidence = createEvidence();
          const path = source === 'k6' || otherSource === 'k6'
            ? '/capabilities/0/kind'
            : '/capabilities/0/results/0/source';
          expectInvalidEvidence({ ...evidence, capabilities: createOtherEvidence().capabilities }, path, 'const');
        });
      }
    }
  });
});
