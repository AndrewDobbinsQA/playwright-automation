import { basename, isAbsolute } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { readBoundedArtifact } from '../ingestion/read-artifact';
import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionProvenance } from '../types/provenance';
import type { ExecutionScope } from '../types/scope';
import { FULL_REGRESSION_WORKFLOW } from './types';
import { validateFullRegressionPlan } from './validate-regression';

export const REGRESSION_PLAN_ENVIRONMENT_VARIABLE = 'EVIDENCE_REGRESSION_PLAN';

/**
 * Use a reserved identity only when explicitly given the pre-existing plan.
 * The runner still discovers its inventory and captures its own provenance.
 */
export function resolveRegressionReservation(
  environment: NodeJS.ProcessEnv,
  scope: ExecutionScope,
  inventory: ExpectedExecutionInventory,
  provenance: ExecutionProvenance,
  startedAt: string,
): { regressionId: string; executionId: string } | undefined {
  const path = environment[REGRESSION_PLAN_ENVIRONMENT_VARIABLE];
  if (path === undefined) {
    if (provenance.origin === 'github-actions' && provenance.workflow === FULL_REGRESSION_WORKFLOW) {
      throw new Error('Coordinated CI capture requires its reserved regression plan');
    }
    return undefined;
  }
  if (scope.source === 'browserstack' || scope.mode !== 'full') {
    throw new Error('Only full Playwright and k6 captures can use a regression reservation');
  }
  if (!isAbsolute(path)) throw new Error('Regression plan path must be absolute');
  const bytes = readBoundedArtifact(path);
  if (!bytes.valid) throw new Error('Unable to read regression plan: ' + bytes.code);
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.bytes));
  } catch {
    throw new Error('Regression plan must contain valid UTF-8 JSON');
  }
  const validation = validateFullRegressionPlan(input);
  if (!validation.valid) throw new Error('Invalid regression plan: ' + validation.instancePath);
  const plan = validation.value;
  if (basename(path) !== plan.regressionId + '.json') {
    throw new Error('Regression plan filename does not match its identity');
  }
  if (!isDeepStrictEqual(plan.components[scope.source].scope, scope)) {
    throw new Error('Capture scope differs from reserved component scope');
  }
  if (!isDeepStrictEqual(plan.provenance, provenance)) {
    throw new Error('Capture provenance differs from reserved regression provenance');
  }
  if (!isDeepStrictEqual(plan.inventory, inventory)) {
    throw new Error('Capture inventory differs from reserved regression inventory');
  }
  if (startedAt < plan.startedAt) throw new Error('Capture predates its regression reservation');

  return { regressionId: plan.regressionId, executionId: plan.components[scope.source].executionId };
}
