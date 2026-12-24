import { test, expect } from '@playwright/test';
import { selectExpectedInventory } from '../../../evidence/inventory/scope-selection';
import { buildBrowserStackInventory } from '../../../evidence/inventory/browserstack-inventory';
import { buildPerformanceInventory } from '../../../evidence/inventory/performance-inventory';
import { BROWSERSTACK_SCENARIO_DEFINITIONS } from '../../../evidence/inventory/browserstack-scenarios';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from '../../../evidence/inventory/types';
import type { ExecutionScope, PlaywrightProject } from '../../../evidence/types/scope';

function functional(project: PlaywrightProject, file: string, titlePath: readonly string[], capabilityId: PlaywrightInventoryEntry['capabilityId']): PlaywrightInventoryEntry {
  return { source: 'playwright', project, file, titlePath: [...titlePath], capabilityId, testId: createTestId(file, titlePath) };
}

function fixture(): ExpectedExecutionInventory {
  const homepage = BROWSERSTACK_SCENARIO_DEFINITIONS.homepage;
  const persistence = BROWSERSTACK_SCENARIO_DEFINITIONS['customer-profile-persistence'];
  const integrity = BROWSERSTACK_SCENARIO_DEFINITIONS['customer-profile-integrity'];
  const playwright = [
    functional('api', 'tests/api/example.spec.ts', ['API example'], 'standalone-api'),
    functional('chromium', homepage.file, homepage.titlePath, 'standalone-ui'),
    functional('combined-chromium', integrity.file, integrity.titlePath, 'combined-ui-api-database'),
    functional('combined-chromium', persistence.file, persistence.titlePath, 'combined-ui-api-database'),
    functional('firefox', homepage.file, homepage.titlePath, 'standalone-ui'),
  ];
  return { framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' }, playwright, browserstack: buildBrowserStackInventory(playwright), performance: buildPerformanceInventory() };
}

test('selects full Playwright inventory only', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'full' })).toEqual(inventory.playwright);
});

test('selects all tests in requested projects in inventory order', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['firefox', 'chromium'] })).toEqual([inventory.playwright[1], inventory.playwright[4]]);
});

test('intersects project and identity selectors', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['combined-chromium'], testIds: [inventory.playwright[2].testId] })).toEqual([inventory.playwright[2]]);
});

test('allows identities belonging to different selected projects', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['chromium', 'api'], testIds: [inventory.playwright[1].testId, inventory.playwright[0].testId] })).toEqual(inventory.playwright.slice(0, 2));
});

test('selects exactly one BrowserStack combination', () => {
  const inventory = fixture();
  const expected = inventory.browserstack.find(entry => entry.project === 'browserstack-edge-windows' && entry.scenario === 'homepage');
  expect(expected).toBeDefined();
  expect(selectExpectedInventory(inventory, { source: 'browserstack', mode: 'targeted', project: 'browserstack-edge-windows', scenario: 'homepage' })).toEqual([expected]);
});

test('selects full performance inventory only', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'k6', mode: 'full' })).toEqual(inventory.performance);
});

test('selects one targeted performance scenario', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'k6', mode: 'targeted', scenarios: ['product-details'] })).toEqual([inventory.performance[1]]);
});

test('preserves inventory order for reversed performance selectors', () => {
  const inventory = fixture();
  expect(selectExpectedInventory(inventory, { source: 'k6', mode: 'targeted', scenarios: ['product-details', 'catalogue-browsing'] })).toEqual(inventory.performance);
});

test('does not mutate inventory or scope and returns a separate array', () => {
  const inventory = fixture();
  const scope: ExecutionScope = { source: 'playwright', mode: 'full' };
  const before = JSON.stringify({ inventory, scope });
  const selected = selectExpectedInventory(inventory, scope);
  expect(selected).not.toBe(inventory.playwright);
  selected.reverse();
  expect(JSON.stringify({ inventory, scope })).toBe(before);
});

const invalidScopes: { name: string; scope: unknown; error: string }[] = [
  { name: 'empty projects', scope: { source: 'playwright', mode: 'targeted', projects: [] }, error: 'Empty Playwright project selection' },
  { name: 'duplicate projects', scope: { source: 'playwright', mode: 'targeted', projects: ['api', 'api'] }, error: 'Duplicate Playwright project selection' },
  { name: 'unsupported project', scope: { source: 'playwright', mode: 'targeted', projects: ['unknown'] }, error: 'Unsupported Playwright project' },
  { name: 'empty identities', scope: { source: 'playwright', mode: 'targeted', projects: ['api'], testIds: [] }, error: 'Empty test identity selection' },
  { name: 'duplicate identities', scope: { source: 'playwright', mode: 'targeted', projects: ['api'], testIds: ['x', 'x'] }, error: 'Duplicate test identity selection' },
  { name: 'unknown identity', scope: { source: 'playwright', mode: 'targeted', projects: ['api'], testIds: ['unknown'] }, error: 'Unsupported test identity' },
  { name: 'project without matching execution', scope: { source: 'playwright', mode: 'targeted', projects: ['webkit'] }, error: 'No matching execution for Playwright project' },
  { name: 'unsupported BrowserStack project', scope: { source: 'browserstack', mode: 'targeted', project: 'chromium', scenario: 'homepage' }, error: 'Unsupported BrowserStack project' },
  { name: 'unsupported BrowserStack scenario', scope: { source: 'browserstack', mode: 'targeted', project: 'browserstack-edge-windows', scenario: 'unknown' }, error: 'Unsupported BrowserStack scenario' },
  { name: 'empty performance scenarios', scope: { source: 'k6', mode: 'targeted', scenarios: [] }, error: 'Empty performance scenario selection' },
  { name: 'duplicate performance scenarios', scope: { source: 'k6', mode: 'targeted', scenarios: ['product-details', 'product-details'] }, error: 'Duplicate performance scenario selection' },
  { name: 'unsupported performance scenario', scope: { source: 'k6', mode: 'targeted', scenarios: ['unknown'] }, error: 'Unsupported performance scenario' },
  { name: 'unsupported execution source', scope: { source: 'unknown', mode: 'full' }, error: 'Unsupported execution source' },
  { name: 'unsupported Playwright mode', scope: { source: 'playwright', mode: 'unknown' }, error: 'Unsupported Playwright scope mode' },
  { name: 'unsupported BrowserStack mode', scope: { source: 'browserstack', mode: 'full' }, error: 'Unsupported BrowserStack scope mode' },
  { name: 'unsupported performance mode', scope: { source: 'k6', mode: 'unknown' }, error: 'Unsupported performance scope mode' },
];

for (const { name, scope, error } of invalidScopes) {
  test(`rejects ${name}`, () => {
    expect(() => selectExpectedInventory(fixture(), scope as ExecutionScope)).toThrow(error);
  });
}

test('rejects a known identity outside selected projects', () => {
  const inventory = fixture();
  expect(() => selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['api'], testIds: [inventory.playwright[0].testId, inventory.playwright[1].testId] })).toThrow('No matching execution for test identity');
});

test('rejects a selected project excluded by identity filtering', () => {
  const inventory = fixture();
  expect(() => selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['api', 'chromium'], testIds: [inventory.playwright[0].testId] })).toThrow('No matching execution for Playwright project');
});

test('rejects empty full Playwright inventory', () => {
  const inventory = fixture();
  inventory.playwright = [];
  expect(() => selectExpectedInventory(inventory, { source: 'playwright', mode: 'full' })).toThrow('Empty Playwright inventory');
});

for (const count of [0, 2]) {
  test(`rejects ${count} matching BrowserStack executions`, () => {
    const inventory = fixture();
    const entry = inventory.browserstack.find(item => item.project === 'browserstack-edge-windows' && item.scenario === 'homepage')!;
    inventory.browserstack = Array.from({ length: count }, () => ({ ...entry }));
    expect(() => selectExpectedInventory(inventory, { source: 'browserstack', mode: 'targeted', project: entry.project, scenario: entry.scenario })).toThrow('Expected exactly one BrowserStack execution');
  });
  test(`rejects ${count} matching performance executions`, () => {
    const inventory = fixture();
    const entry = inventory.performance[0];
    inventory.performance = Array.from({ length: count }, () => ({ ...entry }));
    expect(() => selectExpectedInventory(inventory, { source: 'k6', mode: 'targeted', scenarios: [entry.scenario] })).toThrow('Expected exactly one performance execution');
  });
}

test('rejects incomplete full performance inventory', () => {
  const inventory = fixture();
  inventory.performance.pop();
  expect(() => selectExpectedInventory(inventory, { source: 'k6', mode: 'full' })).toThrow('Expected exactly one performance execution');
});
