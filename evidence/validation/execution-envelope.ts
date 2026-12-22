import type { ExecutionEvidence } from '../types/execution-evidence';
import type { SemanticValidationError } from './semantic-errors';

function compareTimestamps(
  left: string,
  right: string,
  leftMs: number,
  rightMs: number,
): number {
  if (leftMs !== rightMs) return leftMs - rightMs;

  // The schema permits fractional seconds beyond JavaScript's millisecond
  // precision. Preserve their ordering when the parsed milliseconds match.
  const leftFraction = /\.(\d+)Z$/.exec(left)?.[1] ?? '';
  const rightFraction = /\.(\d+)Z$/.exec(right)?.[1] ?? '';
  const length = Math.max(leftFraction.length, rightFraction.length);
  const a = leftFraction.padEnd(length, '0');
  const b = rightFraction.padEnd(length, '0');

  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Checks relationships within a structurally validated evidence envelope.
 * Individual outcomes and coverage are assessed by later validation stages.
 */
export function validateExecutionEnvelope(
  evidence: ExecutionEvidence,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];
  const started = Date.parse(evidence.startedAt);
  const finished = Date.parse(evidence.finishedAt);

  if (!Number.isFinite(started)) {
    errors.push({
      code: 'INVALID_EXECUTION_TIMESTAMP',
      instancePath: '/startedAt',
      message: 'Execution start timestamp cannot be interpreted.',
    });
  }

  if (!Number.isFinite(finished)) {
    errors.push({
      code: 'INVALID_EXECUTION_TIMESTAMP',
      instancePath: '/finishedAt',
      message: 'Execution finish timestamp cannot be interpreted.',
    });
  }

  if (
    Number.isFinite(started) &&
    Number.isFinite(finished) &&
    compareTimestamps(evidence.finishedAt, evidence.startedAt, finished, started) < 0
  ) {
    errors.push({
      code: 'INVALID_EXECUTION_CHRONOLOGY',
      instancePath: '/finishedAt',
      message: 'Execution finish must not precede execution start.',
    });
  }

  if (evidence.executionStatus !== 'failed-to-start') return errors;

  if (evidence.source !== 'k6') {
    evidence.capabilities.forEach((capability, index) => {
      if (capability.results.length > 0) {
        errors.push({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: `/capabilities/${index}/results`,
          message: 'An execution that failed to start cannot contain functional results.',
        });
      }
    });

    return errors;
  }

  evidence.capabilities.forEach((capability, capabilityIndex) => {
    capability.results.forEach((result, resultIndex) => {
      const path = `/capabilities/${capabilityIndex}/results/${resultIndex}`;

      if (result.executionStatus !== 'failed-to-start') {
        errors.push({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: `${path}/executionStatus`,
          message: 'A scenario cannot have started when the execution failed to start.',
        });
      }

      if (result.metrics !== undefined) {
        errors.push({
          code: 'EXECUTION_STATUS_MISMATCH',
          instancePath: `${path}/metrics`,
          message: 'A scenario that did not start cannot contain workload observations.',
        });
      }

      result.thresholds.forEach((threshold, thresholdIndex) => {
        if (threshold.outcome !== 'not-assessed' || threshold.actualValue !== undefined) {
          errors.push({
            code: 'EXECUTION_STATUS_MISMATCH',
            instancePath: `${path}/thresholds/${thresholdIndex}`,
            message: 'A scenario that did not start cannot contain assessed or observed thresholds.',
          });
        }
      });
    });
  });

  return errors;
}
