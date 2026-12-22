import { test, expect } from '@playwright/test';
import { buildBrowserStackInventory } from '../../../evidence/inventory/browserstack-inventory';
import { BROWSERSTACK_SCENARIO_DEFINITIONS } from '../../../evidence/inventory/browserstack-scenarios';
import { createTestId } from '../../../evidence/inventory/test-identity';
import { BROWSERSTACK_PROJECTS, BROWSERSTACK_SCENARIOS } from '../../../evidence/types/scope';
import type { PlaywrightInventoryEntry } from '../../../evidence/inventory/types';

function fixture(): PlaywrightInventoryEntry[] {
  return BROWSERSTACK_SCENARIOS.flatMap(scenario => {
    const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
    const projects = scenario === 'homepage'
      ? (['chromium', 'firefox', 'webkit'] as const)
      : (['combined-chromium', 'combined-firefox', 'combined-webkit'] as const);
    return projects.map((project): PlaywrightInventoryEntry => ({
      source: 'playwright', project,
      capabilityId: scenario === 'homepage' ? 'standalone-ui' : 'combined-ui-api-database',
      file: definition.file, titlePath: [...definition.titlePath],
      testId: createTestId(definition.file, definition.titlePath),
    }));
  });
}

test.describe('BrowserStack inventory builder', () => {
  test('expands the supported browser and scenario matrix', () => {
    const result = buildBrowserStackInventory(fixture());
    expect(result).toHaveLength(BROWSERSTACK_PROJECTS.length * BROWSERSTACK_SCENARIOS.length);
    for (const project of BROWSERSTACK_PROJECTS) {
      for (const scenario of BROWSERSTACK_SCENARIOS) {
        expect(result.filter(entry => entry.project === project && entry.scenario === scenario)).toHaveLength(1);
      }
    }
  });
  test('preserves canonical identities and metadata', () => {
    const input = fixture();
    for (const entry of buildBrowserStackInventory(input)) {
      const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[entry.scenario];
      const original = input.find(item => item.testId === createTestId(definition.file, definition.titlePath));
      expect(original).toBeDefined();
      expect(entry).toMatchObject({ source: 'browserstack', testId: original!.testId, file: original!.file, titlePath: original!.titlePath, capabilityId: original!.capabilityId });
    }
  });
  test('sorts independently of discovery order', () => {
    const input = fixture();
    expect(buildBrowserStackInventory([...input].reverse())).toEqual(buildBrowserStackInventory(input));
  });
  test('copies title hierarchies without mutating input', () => {
    const input = fixture();
    const before = JSON.stringify(input);
    const result = buildBrowserStackInventory(input);
    result[0].titlePath.push('changed');
    expect(JSON.stringify(input)).toBe(before);
    expect(result.slice(1).every(entry => !entry.titlePath.includes('changed'))).toBe(true);
  });
  test('ignores unrelated application coverage', () => {
    const input = fixture();
    const file = 'tests/api/example.spec.ts';
    const titlePath = ['unrelated test'];
    const extra: PlaywrightInventoryEntry = { source: 'playwright', project: 'api', capabilityId: 'standalone-api', file, titlePath, testId: createTestId(file, titlePath) };
    expect(buildBrowserStackInventory([...input, extra])).toEqual(buildBrowserStackInventory(input));
  });
  test('rejects empty inventory', () => {
    expect(() => buildBrowserStackInventory([])).toThrow('Missing BrowserStack scenario');
  });
  for (const scenario of BROWSERSTACK_SCENARIOS) {
    test(`rejects missing scenario ${scenario}`, () => {
      const definition = BROWSERSTACK_SCENARIO_DEFINITIONS[scenario];
      const id = createTestId(definition.file, definition.titlePath);
      expect(() => buildBrowserStackInventory(fixture().filter(entry => entry.testId !== id))).toThrow(`Missing BrowserStack scenario: ${scenario}`);
    });
  }
  test('rejects duplicate Playwright executions', () => {
    const input = fixture();
    expect(() => buildBrowserStackInventory([...input, input[0]])).toThrow('Duplicate Playwright execution');
  });
  test('rejects inconsistent capability classification', () => {
    const input = fixture();
    input[1].capabilityId = 'standalone-api';
    expect(() => buildBrowserStackInventory(input)).toThrow('Inconsistent BrowserStack scenario');
  });
  test('rejects inconsistent canonical identity', () => {
    const input = fixture();
    input[0].testId = 'invalid';
    expect(() => buildBrowserStackInventory(input)).toThrow('Inconsistent BrowserStack scenario');
  });
  test('rejects inconsistent title hierarchy', () => {
    const input = fixture();
    input[0].titlePath = ['changed'];
    expect(() => buildBrowserStackInventory(input)).toThrow('Inconsistent BrowserStack scenario');
  });
  test('rejects inconsistent specification path', () => {
    const input = fixture();
    input[0].file = 'tests/ui/changed.spec.ts';
    expect(() => buildBrowserStackInventory(input)).toThrow('Inconsistent BrowserStack scenario');
  });
});
