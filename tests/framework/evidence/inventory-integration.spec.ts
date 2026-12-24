import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { generateExpectedInventory } from '../../../evidence/inventory/generate-inventory';
import { selectExpectedInventory } from '../../../evidence/inventory/scope-selection';
import { PLAYWRIGHT_PROJECTS, BROWSERSTACK_PROJECTS, BROWSERSTACK_SCENARIOS, PERFORMANCE_SCENARIOS } from '../../../evidence/types/scope';
import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';

const root = resolve(__dirname, '../../..');
let inventory: ExpectedExecutionInventory;

test.beforeAll(() => {
  test.setTimeout(150_000);
  inventory = generateExpectedInventory(root);
});

test('captures actual framework provenance', () => {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const changes = execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], { cwd: root, encoding: 'utf8' }).trim();
  expect(inventory.framework).toEqual({ commitSha: sha, workingTreeState: changes ? 'dirty' : 'clean' });
});

test('discovers all standard projects without duplicate executions', () => {
  expect(new Set(inventory.playwright.map(entry => entry.project))).toEqual(new Set(PLAYWRIGHT_PROJECTS));
  expect(new Set(inventory.playwright.map(entry => JSON.stringify([entry.project, entry.testId]))).size).toBe(inventory.playwright.length);
});

test('selects full and targeted Playwright scopes', () => {
  expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'full' })).toEqual(inventory.playwright);
  for (const project of PLAYWRIGHT_PROJECTS) {
    const expected = inventory.playwright.filter(entry => entry.project === project);
    expect(expected.length).toBeGreaterThan(0);
    expect(selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: [project] })).toEqual(expected);
  }
});

test('selects canonical identities across browser projects', () => {
  const homepage = inventory.browserstack.find(entry => entry.scenario === 'homepage')!;
  expect(homepage).toBeDefined();
  const selected = selectExpectedInventory(inventory, { source: 'playwright', mode: 'targeted', projects: ['chromium', 'firefox', 'webkit'], testIds: [homepage.testId] });
  expect(selected).toHaveLength(3);
  expect(selected.every(entry => entry.source === 'playwright' && entry.testId === homepage.testId)).toBe(true);
});

test('selects every supported BrowserStack combination', () => {
  expect(inventory.browserstack).toHaveLength(BROWSERSTACK_PROJECTS.length * BROWSERSTACK_SCENARIOS.length);
  for (const project of BROWSERSTACK_PROJECTS) {
    for (const scenario of BROWSERSTACK_SCENARIOS) {
      const selected = selectExpectedInventory(inventory, { source: 'browserstack', mode: 'targeted', project, scenario });
      expect(selected).toHaveLength(1);
      expect(selected[0]).toMatchObject({ source: 'browserstack', project, scenario });
    }
  }
});

test('selects full and targeted performance scopes', () => {
  expect(inventory.performance.map(entry => entry.scenario)).toEqual([...PERFORMANCE_SCENARIOS]);
  expect(selectExpectedInventory(inventory, { source: 'k6', mode: 'full' })).toEqual(inventory.performance);
  for (const scenario of PERFORMANCE_SCENARIOS) {
    expect(selectExpectedInventory(inventory, { source: 'k6', mode: 'targeted', scenarios: [scenario] })).toEqual(inventory.performance.filter(entry => entry.scenario === scenario));
  }
});

test('generates deterministic inventory for an unchanged working tree', () => {
  test.setTimeout(150_000);
  expect(generateExpectedInventory(root)).toEqual(inventory);
});

test('rejects generation outside the repository root', () => {
  expect(() => generateExpectedInventory(resolve(root, 'evidence'))).toThrow('Inventory generation requires the repository root');
});

test('reports current inventory totals', () => {
  const entries = [...inventory.playwright, ...inventory.browserstack, ...inventory.performance];
  const capabilities: Record<string, number> = {};
  for (const entry of entries) capabilities[entry.capabilityId] = (capabilities[entry.capabilityId] ?? 0) + 1;
  console.log(JSON.stringify({ framework: inventory.framework, playwright: inventory.playwright.length, browserstack: inventory.browserstack.length, performance: inventory.performance.length, total: entries.length, capabilities }, null, 2));
});
