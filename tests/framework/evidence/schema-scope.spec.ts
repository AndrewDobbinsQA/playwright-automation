import { expect, test } from '@playwright/test';
import { expectInvalidEvidence } from './schema-assertions';

import { validateExecutionEvidence } from '../../../evidence/validation/schema-validator';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';

test.describe('Execution evidence scope validation', () => {
  test.describe('Playwright scope', () => {
    test('accepts full scope without explicit selections', () => {
      const evidence = { ...createPlaywrightEvidence(), scope: { source: 'playwright', mode: 'full' } };
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    test('accepts targeted project scope without test IDs', () => {
      const evidence = { ...createPlaywrightEvidence(), scope: { source: 'playwright', mode: 'targeted', projects: ['chromium', 'api'] } };
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    const invalidScopes = [
      { name: 'empty projects', overrides: { projects: [] }, path: '/projects', keyword: 'minItems' },
      { name: 'duplicate projects', overrides: { projects: ['chromium', 'chromium'] }, path: '/projects', keyword: 'uniqueItems' },
      { name: 'unknown project', overrides: { projects: ['unknown'] }, path: '/projects/0', keyword: 'enum' },
      { name: 'empty test IDs', overrides: { testIds: [] }, path: '/testIds', keyword: 'minItems' },
      { name: 'duplicate test IDs', overrides: { testIds: ['test-a', 'test-a'] }, path: '/testIds', keyword: 'uniqueItems' },
      { name: 'blank test ID', overrides: { testIds: ['   '] }, path: '/testIds/0', keyword: 'pattern' },
      { name: 'unsupported mode', overrides: { mode: 'unknown' }, path: '/mode', keyword: 'const' },
    ];

    for (const { name, overrides, path, keyword } of invalidScopes) {
      test(`rejects ${name}`, () => {
        const baseline = createPlaywrightEvidence();
        expectInvalidEvidence({ ...baseline, scope: { ...baseline.scope, ...overrides } }, `/scope${path}`, keyword);
      });
    }

    test('rejects targeted scope without projects', () => {
      expectInvalidEvidence({ ...createPlaywrightEvidence(), scope: { source: 'playwright', mode: 'targeted' } }, '/scope', 'required');
    });

    test('rejects explicit project selections in full scope', () => {
      expectInvalidEvidence({ ...createPlaywrightEvidence(), scope: { source: 'playwright', mode: 'full', projects: ['chromium'] } }, '/scope', 'additionalProperties');
    });
  });

  test.describe('BrowserStack scope', () => {
    const invalidScopes = [
      { name: 'full mode', overrides: { mode: 'full' }, path: '/mode', keyword: 'const' },
      { name: 'unknown project', overrides: { project: 'unknown' }, path: '/project', keyword: 'enum' },
      { name: 'local Playwright project', overrides: { project: 'chromium' }, path: '/project', keyword: 'enum' },
      { name: 'unknown scenario', overrides: { scenario: 'unknown' }, path: '/scenario', keyword: 'enum' },
      { name: 'multiple project selection', overrides: { projects: ['browserstack-chrome-windows'] }, path: '', keyword: 'additionalProperties' },
    ];

    for (const { name, overrides, path, keyword } of invalidScopes) {
      test(`rejects ${name}`, () => {
        const baseline = createBrowserStackEvidence();
        expectInvalidEvidence({ ...baseline, scope: { ...baseline.scope, ...overrides } }, `/scope${path}`, keyword);
      });
    }

    test('rejects scope without a scenario', () => {
      const { scenario, ...scope } = createBrowserStackEvidence().scope;
      expectInvalidEvidence({ ...createBrowserStackEvidence(), scope }, '/scope', 'required');
    });
  });

  test.describe('Performance scope', () => {
    test('accepts full scope without explicit scenario selections', () => {
      const evidence = { ...createPerformanceEvidence(), scope: { source: 'k6', mode: 'full' } };
      expect(validateExecutionEvidence(evidence)).toEqual({ valid: true, evidence });
    });

    const invalidScopes = [
      { name: 'empty scenarios', overrides: { scenarios: [] }, path: '/scenarios', keyword: 'minItems' },
      { name: 'duplicate scenarios', overrides: { scenarios: ['catalogue-browsing', 'catalogue-browsing'] }, path: '/scenarios', keyword: 'uniqueItems' },
      { name: 'unknown scenario', overrides: { scenarios: ['unknown'] }, path: '/scenarios/0', keyword: 'enum' },
      { name: 'unsupported mode', overrides: { mode: 'unknown' }, path: '/mode', keyword: 'const' },
    ];

    for (const { name, overrides, path, keyword } of invalidScopes) {
      test(`rejects ${name}`, () => {
        const baseline = createPerformanceEvidence();
        expectInvalidEvidence({ ...baseline, scope: { ...baseline.scope, ...overrides } }, `/scope${path}`, keyword);
      });
    }

    test('rejects targeted scope without scenarios', () => {
      expectInvalidEvidence({ ...createPerformanceEvidence(), scope: { source: 'k6', mode: 'targeted' } }, '/scope', 'required');
    });

    test('rejects explicit scenario selections in full scope', () => {
      expectInvalidEvidence({ ...createPerformanceEvidence(), scope: { source: 'k6', mode: 'full', scenarios: ['catalogue-browsing'] } }, '/scope', 'additionalProperties');
    });
  });
});
