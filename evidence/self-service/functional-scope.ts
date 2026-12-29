import { isDeepStrictEqual } from 'node:util';
import { validateExpectedInventory } from '../inventory/inventory-validator';
import { selectExpectedInventory } from '../inventory/scope-selection';
import type { TargetedPlaywrightScope } from '../types/scope';
import { getFunctionalSelection, listFunctionalSelections } from './execution-contract';

/**
 * Resolve the allowlisted selection against the independently discovered
 * inventory at the trusted runner's revision. Combined browser projects
 * contain two distinct capabilities, so project selection alone is insufficient.
 */
export function resolveFunctionalScope(selection: unknown, inventory: unknown): TargetedPlaywrightScope {
  const definition = getFunctionalSelection(selection);
  if (!definition) throw new Error('Unsupported self-service functional selection');

  const validated = validateExpectedInventory(inventory);
  if (!validated.valid) throw new Error('Invalid expected execution inventory');

  const { capabilityId, projects } = definition;
  const expected = validated.inventory.playwright.filter(entry =>
    entry.capabilityId === capabilityId && projects.includes(entry.project),
  );
  if (projects.some(project => !expected.some(entry => entry.project === project))) {
    throw new Error('Selected capability is unavailable in a requested project');
  }

  const scope: TargetedPlaywrightScope = {
    source: 'playwright',
    mode: 'targeted',
    projects: [...projects],
  };
  if (capabilityId.startsWith('combined-')) {
    scope.testIds = [...new Set(expected.map(entry => entry.testId))].sort();
  }

  const selected = selectExpectedInventory(validated.inventory, scope);
  if (selected.length !== expected.length || selected.some(entry =>
    entry.capabilityId !== capabilityId || entry.source !== 'playwright',
  )) throw new Error('Resolved execution scope does not match the selected capability');

  return scope;
}

/** Publication may admit only the exact canonical scope of an allowlisted
 * selection, reconciled against its independently verified revision. */
export function isAllowedFunctionalScope(scope: unknown, inventory: unknown): boolean {
  if (!scope || typeof scope !== 'object' || !('source' in scope) || scope.source !== 'playwright' ||
      !('mode' in scope) || scope.mode !== 'targeted' || !('projects' in scope)) return false;
  return listFunctionalSelections().some(({ selection, projects }) => {
    if (!isDeepStrictEqual(scope.projects, projects)) return false;
    try {
      return isDeepStrictEqual(scope, resolveFunctionalScope(selection, inventory));
    } catch {
      return false;
    }
  });
}
