import { isDeepStrictEqual } from 'node:util';

import { createPlaywrightResults, type DiscoveredPlaywrightExecution } from '../adapters/playwright-results';
import type { ExecutionSummary } from '../aggregation/types';
import { createExecutionProvenance } from '../capture/execution-provenance';
import { selectExpectedInventory } from '../inventory/scope-selection';
import type { ExpectedExecutionInventory, PlaywrightInventoryEntry } from '../inventory/types';
import type { TargetedPlaywrightScope } from '../types/scope';
import {
  getFunctionalSelection, TARGETED_FUNCTIONAL_WORKFLOW_NAME,
  validateExecutionRequest, type FunctionalSelection,
} from './execution-contract';
import { resolveFunctionalScope } from './functional-scope';

type Browser = 'chromium' | 'firefox' | 'webkit';

export function selectedBrowsers(selection: unknown): Browser[] {
  const definition = getFunctionalSelection(selection);
  if (!definition) throw new Error('Unsupported targeted functional selection');
  const browsers = ['chromium', 'firefox', 'webkit'] as const;
  return browsers.filter(browser => definition.projects.some(project =>
    project === browser || project === `combined-${browser}`,
  ));
}

/** The workflow supplies one selection through the environment, never CLI
 * fragments. Recheck both the event and exact trusted workflow before execution. */
export function requireTargetedFunctionalContext(environment: NodeJS.ProcessEnv): FunctionalSelection {
  if (environment.GITHUB_ACTIONS !== 'true' ||
      environment.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      environment.GITHUB_REF !== 'refs/heads/main' ||
      environment.GITHUB_WORKFLOW !== TARGETED_FUNCTIONAL_WORKFLOW_NAME ||
      !/^[a-f0-9]{40}$/.test(environment.GITHUB_SHA ?? '') ||
      !/^[1-9][0-9]*$/.test(environment.GITHUB_RUN_ID ?? '') ||
      !/^[1-9][0-9]*$/.test(environment.GITHUB_RUN_ATTEMPT ?? '') ||
      !Number.isSafeInteger(Number(environment.GITHUB_RUN_ATTEMPT))) {
    throw new Error('Targeted functional execution requires the trusted main dispatch workflow');
  }
  const result = validateExecutionRequest({
    requestVersion: 1, kind: 'functional', selection: environment.SELF_SERVICE_SELECTION,
  });
  if (!result.valid || result.request.kind !== 'functional') {
    throw new Error('Unsupported targeted functional selection');
  }
  return result.request.selection;
}

export interface TargetedFunctionalPlan {
  scope: TargetedPlaywrightScope;
  args: string[];
  expected: PlaywrightInventoryEntry[];
}

/** Build arguments exclusively from the allowlist and the independently
 * generated inventory. Combined capability tags are matched as whole tokens,
 * not substrings (the UI/API tag is a prefix of the UI/API/database tag). */
export function buildTargetedFunctionalPlan(
  selection: unknown, inventory: ExpectedExecutionInventory,
): TargetedFunctionalPlan {
  const scope = resolveFunctionalScope(selection, inventory);
  const definition = getFunctionalSelection(selection)!;
  const args = [
    'test', '--config=playwright.evidence.config.ts', '--forbid-only', '--no-deps',
    ...scope.projects.map(project => `--project=${project}`),
  ];
  if (definition.capabilityId.startsWith('combined-')) {
    args.push(`--grep=(?:^|\\s)@${definition.capabilityId}(?:\\s|$)`);
  }
  const expected = selectExpectedInventory(inventory, scope)
    .filter((entry): entry is PlaywrightInventoryEntry => entry.source === 'playwright');
  return { scope, args, expected };
}

/** Check the exact runtime selectors in list-only mode before allowing test
 * execution. The existing evidence adapter checks the actual discovery again. */
export function verifyTargetedDiscovery(plan: TargetedFunctionalPlan, discovered: unknown): void {
  if (!Array.isArray(discovered)) throw new Error('Invalid targeted discovery');
  createPlaywrightResults(plan.expected, discovered as DiscoveredPlaywrightExecution[]);
}

export function verifyTargetedCapture(
  execution: ExecutionSummary, scope: TargetedPlaywrightScope, environment: NodeJS.ProcessEnv,
): void {
  requireTargetedFunctionalContext(environment);
  const provenance = execution.provenance;
  if (execution.source !== 'playwright' || execution.regressionId !== undefined ||
      !isDeepStrictEqual(execution.scope, scope) ||
      provenance.framework.commitSha !== environment.GITHUB_SHA ||
      provenance.framework.workingTreeState !== 'clean' ||
      provenance.application.commitSha === null ||
      !['clean', 'dirty'].includes(provenance.application.workingTreeState) ||
      !isDeepStrictEqual(provenance, createExecutionProvenance(
        provenance.framework, provenance.application, environment,
      ))) throw new Error('Captured evidence does not match the targeted workflow selection and provenance');
}
