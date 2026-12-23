import { expect, test } from '@playwright/test';

import { validateExpectedInventory } from '../../../evidence/inventory/inventory-validator';
import type {
  BrowserStackInventoryEntry,
  ExpectedExecutionInventory,
  PerformanceInventoryEntry,
  PlaywrightInventoryEntry,
} from '../../../evidence/inventory/types';
import { createTestId } from '../../../evidence/inventory/test-identity';
import { createSemanticInventory } from './fixtures/semantic-evidence';

function playwright(change: (entry: PlaywrightInventoryEntry) => unknown) {
  const inventory = createSemanticInventory();
  return { ...inventory, playwright: [change(inventory.playwright[0]), ...inventory.playwright.slice(1)] };
}

function browserstack(change: (entry: BrowserStackInventoryEntry) => unknown) {
  const inventory = createSemanticInventory();
  return { ...inventory, browserstack: [change(inventory.browserstack[0]), ...inventory.browserstack.slice(1)] };
}

function performance(change: (entry: PerformanceInventoryEntry) => unknown) {
  const inventory = createSemanticInventory();
  return { ...inventory, performance: [change(inventory.performance[0]), ...inventory.performance.slice(1)] };
}

test.describe('Runtime expected inventory validation', () => {
  test('accepts the complete typed reference fixture without modifying it', () => {
    const inventory = createSemanticInventory();
    const original = structuredClone(inventory);
    expect(validateExpectedInventory(inventory)).toEqual({ valid: true, inventory: original });
    expect(inventory).toEqual(original);
  });

  for (const value of [null, [], 'inventory', {}]) {
    test(`rejects malformed inventory envelope ${JSON.stringify(value)}`, () => {
      expect(validateExpectedInventory(value)).toMatchObject({ valid: false, instancePath: '' });
    });
  }

  const topLevel: Array<{
    label: string;
    transform: (inventory: ExpectedExecutionInventory) => unknown;
    path: string;
  }> = [
    { label: 'additional envelope property', transform: i => ({ ...i, extra: true }), path: '' },
    { label: 'unknown framework revision', transform: i => ({ ...i, framework: { commitSha: null, workingTreeState: 'unknown' } }), path: '/framework' },
    { label: 'malformed SHA', transform: i => ({ ...i, framework: { ...i.framework, commitSha: 'bad' } }), path: '/framework' },
    { label: 'unsupported working tree state', transform: i => ({ ...i, framework: { ...i.framework, workingTreeState: 'other' } }), path: '/framework' },
    { label: 'empty Playwright entries', transform: i => ({ ...i, playwright: [] }), path: '/playwright' },
    { label: 'empty BrowserStack entries', transform: i => ({ ...i, browserstack: [] }), path: '/browserstack' },
    { label: 'empty performance entries', transform: i => ({ ...i, performance: [] }), path: '/performance' },
    { label: 'duplicate Playwright entry', transform: i => ({ ...i, playwright: [...i.playwright, i.playwright[0]] }), path: '/playwright/3' },
    { label: 'duplicate BrowserStack entry', transform: i => ({ ...i, browserstack: [...i.browserstack, i.browserstack[0]] }), path: '/browserstack/2' },
    { label: 'duplicate performance scenario', transform: i => ({ ...i, performance: [...i.performance, i.performance[0]] }), path: '/performance/2' },
  ];

  for (const { label, transform, path } of topLevel) {
    test(`rejects ${label}`, () => {
      expect(validateExpectedInventory(transform(createSemanticInventory()))).toMatchObject({
        valid: false, instancePath: path,
      });
    });
  }

  const invalidPlaywright = [
    { label: 'unsupported project', value: playwright(entry => ({ ...entry, project: 'safari' })) },
    { label: 'incorrect source', value: playwright(entry => ({ ...entry, source: 'k6' })) },
    { label: 'incorrect capability', value: playwright(entry => ({ ...entry, capabilityId: 'standalone-api' })) },
    { label: 'incorrect canonical identity', value: playwright(entry => ({ ...entry, testId: 'v1:invented' })) },
    { label: 'absolute specification', value: playwright(entry => ({ ...entry, file: '/tests/ui/homepage.spec.ts' })) },
    { label: 'path traversal', value: playwright(entry => ({ ...entry, file: 'tests/ui/../homepage.spec.ts' })) },
    { label: 'empty title hierarchy', value: playwright(entry => ({ ...entry, titlePath: [] })) },
    { label: 'unexpected metadata', value: playwright(entry => ({ ...entry, secret: 'invalid' })) },
  ];
  for (const { label, value } of invalidPlaywright) {
    test(`rejects Playwright ${label}`, () => {
      expect(validateExpectedInventory(value)).toMatchObject({ valid: false, instancePath: '/playwright/0' });
    });
  }

  const invalidBrowserStack = [
    { label: 'unsupported browser project', value: browserstack(entry => ({ ...entry, project: 'local-chrome' })) },
    { label: 'unsupported scenario', value: browserstack(entry => ({ ...entry, scenario: 'unknown' })) },
    { label: 'unrelated canonical test', value: browserstack(entry => {
      const file = 'tests/ui/another.spec.ts';
      return { ...entry, file, testId: createTestId(file, entry.titlePath) };
    }) },
  ];
  for (const { label, value } of invalidBrowserStack) {
    test(`rejects BrowserStack ${label}`, () => {
      expect(validateExpectedInventory(value)).toMatchObject({ valid: false, instancePath: '/browserstack/0' });
    });
  }

  test('rejects inconsistent BrowserStack scenario mapping across browsers', () => {
    const inventory = createSemanticInventory();
    inventory.browserstack[1].scenario = 'customer-profile-persistence';
    expect(validateExpectedInventory(inventory)).toMatchObject({ valid: false, instancePath: '/browserstack/1' });
  });

  const invalidPerformance = [
    { label: 'outside performance specifications', value: performance(e => ({ ...e, file: 'tests/api/catalogue.spec.ts' })), path: '' },
    { label: 'unknown scenario', value: performance(e => ({ ...e, scenario: 'unknown' })), path: '' },
    { label: 'unsupported executor', value: performance(e => ({ ...e, workload: { ...e.workload, executor: 'ramping-vus' } })), path: '/workload' },
    { label: 'nonpositive VUs', value: performance(e => ({ ...e, workload: { ...e.workload, virtualUsers: 0 } })), path: '/workload' },
    { label: 'negative think time', value: performance(e => ({ ...e, workload: { ...e.workload, thinkTimeMs: -1 } })), path: '/workload' },
    { label: 'duplicate check names', value: performance(e => ({ ...e, checks: [e.checks[0], e.checks[0]] })), path: '/checks' },
    { label: 'missing checks', value: performance(e => ({ ...e, checks: [] })), path: '/checks' },
    { label: 'missing thresholds', value: performance(e => ({ ...e, thresholds: [] })), path: '/thresholds' },
    { label: 'unsupported threshold expression', value: performance(e => ({ ...e, thresholds: [{ ...e.thresholds[0], expression: 'unrecognised' }] })), path: '/thresholds/0' },
    { label: 'incorrect threshold unit', value: performance(e => ({ ...e, thresholds: [{ ...e.thresholds[0], unit: 'count' }] })), path: '/thresholds/0' },
    { label: 'duplicate threshold', value: performance(e => ({ ...e, thresholds: [e.thresholds[0], e.thresholds[0]] })), path: '/thresholds/1' },
  ];
  for (const { label, value, path } of invalidPerformance) {
    test(`rejects performance ${label}`, () => {
      expect(validateExpectedInventory(value)).toMatchObject({ valid: false, instancePath: `/performance/0${path}` });
    });
  }
});
