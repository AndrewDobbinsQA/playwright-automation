import { test, expect } from '@playwright/test';
import {
  getFunctionalSelection, listFunctionalSelections, validateExecutionRequest,
} from '../../../evidence/self-service/execution-contract';
import { resolveFunctionalScope } from '../../../evidence/self-service/functional-scope';
import { selectExpectedInventory } from '../../../evidence/inventory/scope-selection';
import { buildBrowserStackInventory } from '../../../evidence/inventory/browserstack-inventory';
import { buildPerformanceInventory } from '../../../evidence/inventory/performance-inventory';
import { BROWSERSTACK_SCENARIO_DEFINITIONS } from '../../../evidence/inventory/browserstack-scenarios';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from '../../../evidence/inventory/types';
import type { PlaywrightProject } from '../../../evidence/types/scope';

function fixture(): ExpectedExecutionInventory {
  const playwright: PlaywrightInventoryEntry[] = [];
  function add(project: PlaywrightProject, capabilityId: PlaywrightInventoryEntry['capabilityId'], file: string, titlePath: readonly string[]): void {
    playwright.push({ source: 'playwright', project, capabilityId, file, titlePath: [...titlePath], testId: createTestId(file, titlePath) });
  }
  add('api', 'standalone-api', 'tests/api/example.spec.ts', ['API test']);
  add('database', 'standalone-database', 'tests/database/example.spec.ts', ['Database test']);
  const homepage = BROWSERSTACK_SCENARIO_DEFINITIONS.homepage;
  for (const browser of ['chromium', 'firefox', 'webkit'] as const) {
    add(browser, 'standalone-ui', homepage.file, homepage.titlePath);
    add(browser, 'standalone-ui', 'tests/ui/example.spec.ts', ['Another UI test']);
    const combined = `combined-${browser}` as const;
    add(combined, 'combined-ui-api', 'tests/combined/example.spec.ts', ['UI and API test']);
    for (const scenario of ['customer-profile-persistence', 'customer-profile-integrity'] as const) {
      const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
      add(combined, 'combined-ui-api-database', definition.file, definition.titlePath);
    }
  }
  return {
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' },
    playwright,
    browserstack: buildBrowserStackInventory(playwright),
    performance: buildPerformanceInventory(),
  };
}

const functionalCases: Array<{
  selection: string; capabilityId: PlaywrightInventoryEntry['capabilityId'];
  projects: PlaywrightProject[]; perProject: number;
}> = [
  { selection: 'standalone-api', capabilityId: 'standalone-api', projects: ['api'], perProject: 1 },
  { selection: 'standalone-database', capabilityId: 'standalone-database', projects: ['database'], perProject: 1 },
];
for (const capabilityId of ['standalone-ui', 'combined-ui-api', 'combined-ui-api-database'] as const) {
  const projects: PlaywrightProject[] = capabilityId === 'standalone-ui'
    ? ['chromium', 'firefox', 'webkit']
    : ['combined-chromium', 'combined-firefox', 'combined-webkit'];
  const perProject = capabilityId === 'combined-ui-api' ? 1 : 2;
  for (const [index, browser] of ['chromium', 'firefox', 'webkit'].entries()) {
    functionalCases.push({ selection: `${capabilityId}-${browser}`, capabilityId, projects: [projects[index]], perProject });
  }
  functionalCases.push({ selection: `${capabilityId}-all`, capabilityId, projects, perProject });
}

for (const { selection, capabilityId, projects, perProject } of functionalCases) {
  test(`maps and isolates ${selection}`, () => {
    const request = { requestVersion: 1, kind: 'functional', selection };
    expect(validateExecutionRequest(request)).toEqual({
      valid: true, request,
      dispatch: { workflowId: 'targeted-functional.yml', ref: 'main', inputs: { selection } },
    });
    expect(getFunctionalSelection(selection)).toEqual({ capabilityId, projects });

    const inventory = fixture();
    const before = JSON.stringify(inventory);
    const scope = resolveFunctionalScope(selection, inventory);
    expect(scope).toMatchObject({ source: 'playwright', mode: 'targeted', projects });
    const expected = inventory.playwright.filter(entry => entry.capabilityId === capabilityId && projects.includes(entry.project));
    expect(selectExpectedInventory(inventory, scope)).toEqual(expected);
    expect(expected).toHaveLength(perProject * projects.length);
    if (capabilityId.startsWith('combined-')) {
      expect(scope.testIds).toEqual([...new Set(expected.map(entry => entry.testId))].sort());
    } else {
      expect(scope).not.toHaveProperty('testIds');
    }
    expect(JSON.stringify(inventory)).toBe(before);
  });
}

for (const browser of ['chrome', 'edge', 'firefox']) {
  for (const scenario of ['homepage', 'customer-profile-persistence', 'customer-profile-integrity']) {
    test(`maps BrowserStack ${browser} / ${scenario}`, () => {
      const request = { requestVersion: 1, kind: 'browserstack', browser, scenario };
      expect(validateExecutionRequest(request)).toEqual({
        valid: true, request,
        dispatch: { workflowId: 'browserstack.yml', ref: 'main', inputs: { browser, scenario } },
      });
    });
  }
}

for (const kind of ['performance', 'full-regression']) {
  test(`maps ${kind} with no custom workflow inputs`, () => {
    const request = { requestVersion: 1, kind };
    expect(validateExecutionRequest(request)).toEqual({
      valid: true, request,
      dispatch: { workflowId: `${kind}.yml`, ref: 'main', inputs: {} },
    });
  });
}

const validFunctional = { requestVersion: 1, kind: 'functional', selection: 'standalone-api' };
const invalidCases: Array<[string, unknown, string]> = [
  ['null', null, 'INVALID_REQUEST'],
  ['array', [validFunctional], 'INVALID_REQUEST'],
  ['missing version', { kind: 'performance' }, 'INVALID_REQUEST'],
  ['unsupported version', { requestVersion: 2, kind: 'performance' }, 'UNSUPPORTED_VERSION'],
  ['string version', { requestVersion: '1', kind: 'performance' }, 'UNSUPPORTED_VERSION'],
  ['unknown operation', { requestVersion: 1, kind: 'arbitrary' }, 'UNSUPPORTED_SELECTION'],
  ['missing selection', { requestVersion: 1, kind: 'functional' }, 'INVALID_REQUEST'],
  ['unknown selection', { ...validFunctional, selection: 'combined-chromium' }, 'UNSUPPORTED_SELECTION'],
  ['non-string selection', { ...validFunctional, selection: ['standalone-api'] }, 'UNSUPPORTED_SELECTION'],
  ['prototype property selection', { ...validFunctional, selection: 'constructor' }, 'UNSUPPORTED_SELECTION'],
  ['shell expression', { ...validFunctional, selection: 'standalone-api; echo unexpected' }, 'UNSUPPORTED_SELECTION'],
  ['custom branch', { ...validFunctional, ref: 'feature' }, 'INVALID_REQUEST'],
  ['custom workflow', { ...validFunctional, workflowId: 'other.yml' }, 'INVALID_REQUEST'],
  ['custom repository', { ...validFunctional, repository: 'another/repo' }, 'INVALID_REQUEST'],
  ['custom test filters', { ...validFunctional, grep: 'anything', testIds: ['other'] }, 'INVALID_REQUEST'],
  ['prototype injection', JSON.parse('{"requestVersion":1,"kind":"performance","__proto__":{"owner":true}}'), 'INVALID_REQUEST'],
  ['unapproved browser', { requestVersion: 1, kind: 'browserstack', browser: 'safari', scenario: 'homepage' }, 'UNSUPPORTED_SELECTION'],
  ['unapproved scenario', { requestVersion: 1, kind: 'browserstack', browser: 'chrome', scenario: 'other' }, 'UNSUPPORTED_SELECTION'],
  ['custom performance configuration', { requestVersion: 1, kind: 'performance', virtualUsers: 1000 }, 'INVALID_REQUEST'],
  ['custom regression selection', { requestVersion: 1, kind: 'full-regression', projects: ['api'] }, 'INVALID_REQUEST'],
];

for (const [name, input, code] of invalidCases) {
  test(`rejects ${name} without dispatch parameters`, () => {
    expect(validateExecutionRequest(input)).toEqual({ valid: false, code });
  });
}

test('normalises equivalent JSON objects for deterministic request identity', () => {
  const first = validateExecutionRequest(validFunctional);
  const second = validateExecutionRequest({ selection: 'standalone-api', kind: 'functional', requestVersion: 1 });
  expect(JSON.stringify(first)).toBe(JSON.stringify(second));
});

test('catalogue exposes exactly the supported functional options without sharing mutable arrays', () => {
  const catalogue = listFunctionalSelections();
  expect(catalogue.map(entry => entry.selection).sort()).toEqual(functionalCases.map(entry => entry.selection).sort());
  (catalogue[0].projects as PlaywrightProject[]).push('database');
  expect(getFunctionalSelection('standalone-api')?.projects).toEqual(['api']);
});

test('runner rejects an unapproved selection independently of request validation', () => {
  expect(() => resolveFunctionalScope('constructor', fixture())).toThrow('Unsupported self-service functional selection');
});

test('runner rejects a combined capability missing from one of its requested projects', () => {
  const inventory = fixture();
  inventory.playwright = inventory.playwright.filter(entry =>
    !(entry.project === 'combined-firefox' && entry.capabilityId === 'combined-ui-api'),
  );
  expect(() => resolveFunctionalScope('combined-ui-api-all', inventory)).toThrow('Selected capability is unavailable');
});

test('runner rejects inconsistent inventory rather than broadening the requested scope', () => {
  const inventory = fixture();
  inventory.playwright.push({ ...inventory.playwright[0] });
  expect(() => resolveFunctionalScope('standalone-api', inventory)).toThrow('Invalid expected execution inventory');
});

test('runner rejects inconsistent capability classification across browser projects', () => {
  const inventory = fixture();
  const entry = inventory.playwright.find(entry => entry.project === 'combined-firefox' && entry.capabilityId === 'combined-ui-api')!;
  entry.capabilityId = 'combined-ui-api-database';
  expect(() => resolveFunctionalScope('combined-ui-api-all', inventory)).toThrow('Invalid expected execution inventory');
});
