import { join } from 'node:path';

import { artifactPath } from '../capture/artifact-file';
import {
  INVENTORY_DIRECTORY,
  verifyExecutionInventoryAssociation,
} from '../capture/inventory-association';
import { readBoundedArtifact } from '../ingestion/read-artifact';
import type { ExecutionStatus } from '../types/common';
import {
  FULL_REGRESSION_COMPONENTS,
  type FullRegressionAssessment,
  type FullRegressionPlan,
  type FullRegressionSource,
} from './types';
import { createFullRegressionManifest, reconcileFullRegression, validateFullRegressionPlan } from './validate-regression';

export interface ComponentProcessResult {
  started: boolean;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}

export interface CoordinatedRunOptions {
  plan: FullRegressionPlan;
  outputDirectory: string;
  runComponent(source: FullRegressionSource): Promise<ComponentProcessResult>;
  cancellationSignal(): NodeJS.Signals | undefined;
  now?: () => string;
}

export interface CoordinatedRunResult {
  assessment: FullRegressionAssessment;
  processes: Partial<Record<FullRegressionSource, ComponentProcessResult>>;
  exitCode: number;
}

/** Inspect only the two reserved artifact pairs, never search for latest evidence. */
export function readReservedComponent(
  outputDirectory: string, executionId: string,
): { evidence: unknown; referenceInventory: unknown } | undefined {
  const evidence = readBoundedArtifact(artifactPath(outputDirectory, executionId));
  const inventory = readBoundedArtifact(artifactPath(join(outputDirectory, INVENTORY_DIRECTORY), executionId));
  if (!evidence.valid && evidence.code === 'MISSING_ARTIFACT' &&
      !inventory.valid && inventory.code === 'MISSING_ARTIFACT') return undefined;
  if (!evidence.valid || !inventory.valid) {
    throw new Error('Missing or unreadable reserved component artifact pair: ' + executionId);
  }
  const associated = verifyExecutionInventoryAssociation(executionId, evidence.bytes, inventory.bytes);
  if (!associated.matched) throw new Error('Invalid reserved component artifact association: ' + associated.code);
  return { evidence: associated.evidence, referenceInventory: associated.inventory };
}

/**
 * Wait for each native runner to close before starting the next. Ordinary
 * test failures do not suppress independent performance testing. Cancellation
 * prevents any additional component launch. Evidence and exit codes remain
 * independent; the manifest never promotes missing coverage into a pass.
 */
export async function runCoordinatedRegression(options: CoordinatedRunOptions): Promise<CoordinatedRunResult> {
  const validation = validateFullRegressionPlan(options.plan);
  if (!validation.valid) throw new Error('Invalid regression reservation: ' + validation.instancePath);
  const plan = validation.value;
  // Do not reuse a previously captured reservation, even with identical evidence.
  for (const source of FULL_REGRESSION_COMPONENTS) {
    if (readReservedComponent(options.outputDirectory, plan.components[source].executionId) !== undefined) {
      throw new Error('Reserved component artifact already exists');
    }
  }

  const processes: CoordinatedRunResult['processes'] = {};
  for (const source of FULL_REGRESSION_COMPONENTS) {
    if (options.cancellationSignal() !== undefined) break;
    const result = await options.runComponent(source);
    processes[source] = result;
    // A runner killed externally may not have shut down its descendants.
    // Do not launch the subsequent workload in that uncertain environment.
    if (result.signal !== null) break;
  }

  const inputs = FULL_REGRESSION_COMPONENTS.flatMap(source => {
    const associated = readReservedComponent(options.outputDirectory, plan.components[source].executionId);
    if (associated === undefined) return [];
    if (!processes[source]?.started) throw new Error('Evidence exists for a runner that did not start');
    return [associated];
  });

  const finishedAt = (options.now ?? (() => new Date().toISOString()))();
  const preliminary = reconcileFullRegression(createFullRegressionManifest(plan, 'completed', finishedAt), inputs);
  if (!preliminary.valid) throw new Error('Regression evidence rejected: ' + preliminary.instancePath + ': ' + preliminary.message);

  const cancellation = options.cancellationSignal();
  const started = Object.values(processes).some(process => process?.started === true);
  const completeRuns = FULL_REGRESSION_COMPONENTS.every(source =>
    processes[source]?.started === true && processes[source]?.signal === null &&
    preliminary.value.components.find(component => component.source === source)?.evidence?.executionStatus === 'completed',
  );
  const executionStatus: ExecutionStatus = cancellation !== undefined ? 'cancelled'
    : !started ? 'failed-to-start' : completeRuns ? 'completed' : 'interrupted';
  const assessment = reconcileFullRegression(createFullRegressionManifest(plan, executionStatus, finishedAt), inputs);
  if (!assessment.valid) throw new Error('Regression manifest rejected: ' + assessment.message);

  // Preserve the first native nonzero exit code. Signal, missing evidence,
  // infrastructure or incomplete assessments cannot be interpreted as success.
  let exitCode = cancellation === 'SIGINT' ? 130 : cancellation === 'SIGTERM' ? 143 : cancellation ? 1 : 0;
  for (const source of FULL_REGRESSION_COMPONENTS) {
    const process = processes[source];
    if (!exitCode) exitCode = !process?.started || process.signal !== null || process.exitCode === null
      ? 1 : process.exitCode;
  }
  const failedAssessment = assessment.value.components.some(component =>
    component.evidence?.capabilities.some(capability => capability.results.some(
      result => ['failed', 'unexpected-pass', 'timed-out'].includes(result.outcome),
    )),
  );
  if (!exitCode && (executionStatus !== 'completed' || assessment.value.completeness !== 'complete' || failedAssessment)) exitCode = 1;

  return { assessment: assessment.value, processes, exitCode };
}
