import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';

import { resolveRegressionReservation } from '../regression/reservation';
import { selectExpectedInventory } from '../inventory/scope-selection';
import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  EVIDENCE_SCHEMA_VERSION,
  EXECUTION_STATUSES,
  type ExecutionStatus,
} from '../types/common';
import type { ExecutionProvenance, RepositoryRevision } from '../types/provenance';
import type { ExecutionScope } from '../types/scope';
import { createExecutionProvenance } from './execution-provenance';
import {
  captureRepositoryRevision,
  sameRepositoryRevision,
} from './repository-revision';

export interface ExecutionCaptureOptions<TScope extends ExecutionScope> {
  frameworkRoot: string;
  applicationRoot?: string;
  scope: TScope;
  inventory: ExpectedExecutionInventory;
  environment?: NodeJS.ProcessEnv;
}

export interface ExecutionCaptureContext<TScope extends ExecutionScope = ExecutionScope> {
  schemaVersion: typeof EVIDENCE_SCHEMA_VERSION;
  executionId: string;
  regressionId?: string;
  scope: TScope;
  provenance: ExecutionProvenance;
  startedAt: string;
}

export interface FinishedExecutionCapture<TScope extends ExecutionScope = ExecutionScope>
  extends ExecutionCaptureContext<TScope> {
  finishedAt: string;
  executionStatus: ExecutionStatus;
}

export interface ExecutionCaptureSession<TScope extends ExecutionScope = ExecutionScope> {
  readonly context: ExecutionCaptureContext<TScope>;
  readonly inventory: ExpectedExecutionInventory;
  finish(status: ExecutionStatus): FinishedExecutionCapture<TScope>;
}

/**
 * Starts a single capture session after scope and inventory preflight.
 * The supplied inventory and scope are snapshotted for the complete session.
 * A deliberately unavailable application checkout is recorded as unknown.
 */
export function beginExecutionCapture<TScope extends ExecutionScope>(
  options: ExecutionCaptureOptions<TScope>,
): ExecutionCaptureSession<TScope> {
  const inventory = structuredClone(options.inventory);
  const scope = structuredClone(options.scope);

  selectExpectedInventory(inventory, scope);

  const frameworkRoot = realpathSync(options.frameworkRoot);
  const applicationRoot = options.applicationRoot === undefined
    ? undefined
    : realpathSync(options.applicationRoot);

  if (frameworkRoot === applicationRoot) {
    throw new Error('Framework and application must be separate repository roots');
  }

  const framework = captureRepositoryRevision(frameworkRoot);

  if (
    inventory.framework.commitSha === null ||
    !sameRepositoryRevision(framework, inventory.framework)
  ) {
    throw new Error('Framework revision does not match the expected execution inventory');
  }

  const application: RepositoryRevision = applicationRoot === undefined
    ? { commitSha: null, workingTreeState: 'unknown' }
    : captureRepositoryRevision(applicationRoot);

  const environment = options.environment ?? process.env;
  const provenance = createExecutionProvenance(framework, application, environment);
  const startedAt = new Date().toISOString();
  const reservation = resolveRegressionReservation(environment, scope, inventory, provenance, startedAt);
  const context: ExecutionCaptureContext<TScope> = {
    schemaVersion: EVIDENCE_SCHEMA_VERSION,
    executionId: reservation?.executionId ?? randomUUID(),
    ...(reservation === undefined ? {} : { regressionId: reservation.regressionId }),
    scope,
    provenance,
    startedAt,
  };

  let finished = false;

  return {
    get context() {
      return structuredClone(context);
    },
    get inventory() {
      return structuredClone(inventory);
    },
    finish(status) {
      if (finished) throw new Error('Execution capture session has already finished');
      if (!EXECUTION_STATUSES.includes(status)) throw new Error('Unsupported execution status');

      // A changed checkout invalidates the capture. It must not be possible
      // to retry finalisation later after restoring the previous recorded state.
      finished = true;

      if (!sameRepositoryRevision(framework, captureRepositoryRevision(frameworkRoot))) {
        throw new Error('Framework revision or working tree state changed during execution');
      }

      if (
        applicationRoot !== undefined &&
        !sameRepositoryRevision(application, captureRepositoryRevision(applicationRoot))
      ) {
        throw new Error('Application revision or working tree state changed during execution');
      }

      const finishedAt = new Date().toISOString();

      if (Date.parse(finishedAt) < Date.parse(context.startedAt)) {
        throw new Error('Execution finish timestamp precedes the start timestamp');
      }

      return {
        ...structuredClone(context),
        finishedAt,
        executionStatus: status,
      };
    },
  };
}
