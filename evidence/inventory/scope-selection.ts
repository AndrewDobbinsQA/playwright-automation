import {
  PLAYWRIGHT_PROJECTS,
  BROWSERSTACK_PROJECTS,
  BROWSERSTACK_SCENARIOS,
  PERFORMANCE_SCENARIOS,
} from '../types/scope';
import type { ExecutionScope } from '../types/scope';
import type { ExpectedExecutionInventory, InventoryEntry } from './types';

function validateSelection<T extends string>(
  values: readonly T[],
  supported: readonly string[],
  label: string,
): void {
  if (!values.length) throw new Error(`Empty ${label} selection`);
  if (new Set(values).size !== values.length) {
    throw new Error(`Duplicate ${label} selection`);
  }
  for (const value of values) {
    if (!supported.includes(value)) {
      throw new Error(`Unsupported ${label}: ${value}`);
    }
  }
}

export function selectExpectedInventory(
  inventory: ExpectedExecutionInventory,
  scope: ExecutionScope,
): InventoryEntry[] {
  switch (scope.source) {
    case 'playwright': {
      if (scope.mode === 'full') {
        if (!inventory.playwright.length) throw new Error('Empty Playwright inventory');
        return [...inventory.playwright];
      }
      if (scope.mode !== 'targeted') throw new Error('Unsupported Playwright scope mode');
      validateSelection(scope.projects, PLAYWRIGHT_PROJECTS, 'Playwright project');
      const testIds = scope.testIds;
      if (testIds !== undefined) {
        validateSelection(testIds, inventory.playwright.map(entry => entry.testId), 'test identity');
      }
      const entries = inventory.playwright.filter(entry =>
        scope.projects.includes(entry.project) &&
        (testIds === undefined || testIds.includes(entry.testId)),
      );
      for (const project of scope.projects) {
        if (!entries.some(entry => entry.project === project)) {
          throw new Error(`No matching execution for Playwright project: ${project}`);
        }
      }
      for (const testId of testIds ?? []) {
        if (!entries.some(entry => entry.testId === testId)) {
          throw new Error(`No matching execution for test identity: ${testId}`);
        }
      }
      return entries;
    }
    case 'browserstack': {
      if (scope.mode !== 'targeted') throw new Error('Unsupported BrowserStack scope mode');
      validateSelection([scope.project], BROWSERSTACK_PROJECTS, 'BrowserStack project');
      validateSelection([scope.scenario], BROWSERSTACK_SCENARIOS, 'BrowserStack scenario');
      const entries = inventory.browserstack.filter(entry =>
        entry.project === scope.project && entry.scenario === scope.scenario,
      );
      if (entries.length !== 1) throw new Error('Expected exactly one BrowserStack execution');
      return entries;
    }
    case 'k6': {
      if (scope.mode !== 'full' && scope.mode !== 'targeted') {
        throw new Error('Unsupported performance scope mode');
      }
      const scenarios = scope.mode === 'full' ? PERFORMANCE_SCENARIOS : scope.scenarios;
      validateSelection(scenarios, PERFORMANCE_SCENARIOS, 'performance scenario');
      const entries = inventory.performance.filter(entry => scenarios.includes(entry.scenario));
      for (const scenario of scenarios) {
        if (entries.filter(entry => entry.scenario === scenario).length !== 1) {
          throw new Error(`Expected exactly one performance execution: ${scenario}`);
        }
      }
      return entries;
    }
    default:
      throw new Error('Unsupported execution source');
  }
}
