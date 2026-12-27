import type {
  ExpectedExecutionInventory,
  ExpectedPerformanceThreshold,
  PerformanceInventoryEntry,
} from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import type {
  PerformanceMetrics,
  PerformanceResult,
  PerformanceWorkload,
} from '../types/performance-result';
import { validateResponseTimeSeries } from './response-time-series';
import { evaluatePerformanceThreshold } from './performance-thresholds';
import type { SemanticValidationError } from './semantic-errors';

const WORKLOAD_FIELDS = [
  'executor',
  'virtualUsers',
  'durationMs',
  'gracefulStopMs',
  'thinkTimeMs',
] as const satisfies readonly (keyof PerformanceWorkload)[];

function thresholdKey(threshold: ExpectedPerformanceThreshold): string {
  return JSON.stringify([threshold.metric, threshold.expression, threshold.unit]);
}

function finiteCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

interface MetricsValidation {
  errors: SemanticValidationError[];
  completeChecks: boolean;
}

function validateMetrics(
  metrics: PerformanceMetrics,
  expected: PerformanceInventoryEntry,
  requireCompleteChecks: boolean,
  path: string,
): MetricsValidation {
  const errors: SemanticValidationError[] = [];
  const { responseTime, requests, checks } = metrics;
  const ordered = [
    responseTime.minimumMs,
    responseTime.medianMs,
    responseTime.p90Ms,
    responseTime.p95Ms,
    responseTime.p99Ms,
    responseTime.maximumMs,
  ];

  if (
    ordered.some((value, index) => index > 0 && value < ordered[index - 1]) ||
    (responseTime.averageMs < responseTime.minimumMs &&
      !valuesMatch(responseTime.averageMs, responseTime.minimumMs, 'milliseconds')) ||
    (responseTime.averageMs > responseTime.maximumMs &&
      !valuesMatch(responseTime.averageMs, responseTime.maximumMs, 'milliseconds'))
  ) {
    errors.push({
      code: 'PERFORMANCE_METRIC_INCONSISTENCY',
      instancePath: `${path}/responseTime`,
      message: 'Response-time statistics must be ordered and the mean must lie within the observed range.',
    });
  }

  if (
    !finiteCount(responseTime.count) ||
    !finiteCount(requests.count) ||
    responseTime.count !== requests.count ||
    requests.count === 0
  ) {
    errors.push({
      code: 'PERFORMANCE_METRIC_INCONSISTENCY',
      instancePath: `${path}/responseTime/count`,
      message: 'Response-time observations must match the positive workload request count.',
    });
  }

  if (!finiteCount(requests.failedCount) || requests.failedCount > requests.count) {
    errors.push({
      code: 'PERFORMANCE_METRIC_INCONSISTENCY',
      instancePath: `${path}/requests/failedCount`,
      message: 'Failed requests cannot exceed the workload request count.',
    });
  }

  if (
    !Number.isFinite(requests.ratePerSecond) ||
    (requests.count > 0 && requests.ratePerSecond <= 0) ||
    (requests.count === 0 && requests.ratePerSecond !== 0)
  ) {
    errors.push({
      code: 'PERFORMANCE_METRIC_INCONSISTENCY',
      instancePath: `${path}/requests/ratePerSecond`,
      message: 'Request rate must be compatible with observed request activity.',
    });
  }

  if (metrics.responseTimeSeries !== undefined) {
    errors.push(...validateResponseTimeSeries(
      metrics.responseTimeSeries,
      responseTime,
      expected.workload,
      `${path}/responseTimeSeries`,
    ));
  }

  const expectedNames = new Set(expected.checks);
  const seenNames = new Set<string>();
  let checkObservations = 0;
  let completeChecks = true;

  checks.forEach((check, index) => {
    const checkPath = `${path}/checks/${index}`;
    const count = check.passedCount + check.failedCount;

    if (!expectedNames.has(check.name)) {
      errors.push({
        code: 'UNEXPECTED_PERFORMANCE_CHECK',
        instancePath: `${checkPath}/name`,
        message: 'Response check does not belong to the expected performance scenario.',
      });
    }

    if (seenNames.has(check.name)) {
      errors.push({
        code: 'DUPLICATE_PERFORMANCE_CHECK',
        instancePath: `${checkPath}/name`,
        message: 'Response check observations must be reported once per check.',
      });
    }
    seenNames.add(check.name);

    if (
      !finiteCount(check.passedCount) ||
      !finiteCount(check.failedCount) ||
      !finiteCount(count) ||
      count > requests.count
    ) {
      errors.push({
        code: 'PERFORMANCE_CHECK_COUNT_MISMATCH',
        instancePath: checkPath,
        message: 'A response check cannot have more observations than workload requests.',
      });
    } else if (requireCompleteChecks && count !== requests.count) {
      errors.push({
        code: 'PERFORMANCE_CHECK_COUNT_MISMATCH',
        instancePath: checkPath,
        message: 'A definitively assessed workload requires one observation per expected check per request.',
      });
    }

    if (count !== requests.count) completeChecks = false;
    checkObservations += count;
  });

  for (const name of expectedNames) {
    if (seenNames.has(name)) continue;

    completeChecks = false;
    if (requireCompleteChecks) {
      errors.push({
        code: 'MISSING_PERFORMANCE_CHECK',
        instancePath: `${path}/checks`,
        message: 'An expected response check is missing from an assessed workload.',
      });
    }
  }

  if (!Number.isSafeInteger(checkObservations)) {
    errors.push({
      code: 'PERFORMANCE_METRIC_INCONSISTENCY',
      instancePath: `${path}/checks`,
      message: 'Total response check observations exceed safe integer precision.',
    });
  }

  return {
    errors,
    completeChecks: completeChecks && errors.length === 0,
  };
}

function valuesMatch(actual: number, expected: number, unit: ExpectedPerformanceThreshold['unit']): boolean {
  if (unit === 'count') return actual === expected;
  // Permit insignificant floating-point representation differences, not
  // rounded display values. Decisions are always recomputed from the metrics.
  return Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
}

export function validatePerformanceResult(
  result: PerformanceResult,
  expected: PerformanceInventoryEntry,
  path: string,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];

  if (result.scenario !== expected.scenario || result.file !== expected.file) {
    return [{
      code: 'PERFORMANCE_INVENTORY_MISMATCH',
      instancePath: path,
      message: 'Performance scenario or specification does not match the expected inventory.',
    }];
  }

  for (const field of WORKLOAD_FIELDS) {
    if (result.workload[field] !== expected.workload[field]) {
      errors.push({
        code: 'PERFORMANCE_WORKLOAD_MISMATCH',
        instancePath: `${path}/workload/${field}`,
        message: 'Recorded workload configuration does not match the expected scenario.',
      });
    }
  }

  if (!expected.checks.length || new Set(expected.checks).size !== expected.checks.length) {
    errors.push({
      code: 'PERFORMANCE_INVENTORY_MISMATCH',
      instancePath: `${path}/metrics/checks`,
      message: 'The expected scenario must define a non-empty, unique response check inventory.',
    });
  }

  const definitive = result.executionStatus === 'completed' && result.outcome !== 'not-assessed';

  if (result.executionStatus === 'failed-to-start' && result.metrics !== undefined) {
    errors.push({
      code: 'EXECUTION_STATUS_MISMATCH',
      instancePath: `${path}/metrics`,
      message: 'A performance scenario that failed to start cannot contain workload metrics.',
    });
  }

  const metricsValidation = result.metrics
    ? validateMetrics(result.metrics, expected, definitive, `${path}/metrics`)
    : undefined;

  if (metricsValidation) errors.push(...metricsValidation.errors);

  const metrics = metricsValidation?.errors.length === 0 ? result.metrics : undefined;
  const expectedThresholds = new Map<string, ExpectedPerformanceThreshold>();

  for (const threshold of expected.thresholds) {
    const key = thresholdKey(threshold);
    if (expectedThresholds.has(key) || !evaluatePerformanceThreshold(threshold).supported) {
      errors.push({
        code: 'UNSUPPORTED_PERFORMANCE_THRESHOLD',
        instancePath: `${path}/thresholds`,
        message: 'The expected scenario contains an unsupported or duplicate threshold definition.',
      });
    }
    expectedThresholds.set(key, threshold);
  }

  if (expectedThresholds.size === 0) {
    errors.push({
      code: 'UNSUPPORTED_PERFORMANCE_THRESHOLD',
      instancePath: `${path}/thresholds`,
      message: 'The expected scenario does not define any performance thresholds.',
    });
  }

  const seen = new Set<string>();
  const verifiedAssessments = new Map<string, 'passed' | 'failed'>();

  result.thresholds.forEach((threshold, index) => {
    const thresholdPath = `${path}/thresholds/${index}`;
    const key = thresholdKey(threshold);
    const definition = expectedThresholds.get(key);

    if (seen.has(key)) {
      errors.push({
        code: 'DUPLICATE_PERFORMANCE_THRESHOLD',
        instancePath: thresholdPath,
        message: 'A threshold must occur once per performance scenario.',
      });
      return;
    }
    seen.add(key);

    if (!definition) {
      errors.push({
        code: 'UNEXPECTED_PERFORMANCE_THRESHOLD',
        instancePath: thresholdPath,
        message: 'Threshold metric, expression or unit does not match the expected scenario.',
      });
      return;
    }

    if (result.executionStatus === 'failed-to-start' && threshold.actualValue !== undefined) {
      errors.push({
        code: 'EXECUTION_STATUS_MISMATCH',
        instancePath: `${thresholdPath}/actualValue`,
        message: 'A scenario that failed to start cannot contain observed threshold values.',
      });
    }

    const evaluation = evaluatePerformanceThreshold(definition, metrics);
    const assessment = evaluation.supported ? evaluation.assessment : undefined;

    if (
      threshold.actualValue !== undefined &&
      assessment &&
      !valuesMatch(threshold.actualValue, assessment.actualValue, definition.unit)
    ) {
      errors.push({
        code: 'PERFORMANCE_THRESHOLD_VALUE_MISMATCH',
        instancePath: `${thresholdPath}/actualValue`,
        message: 'Reported threshold value does not match the recorded workload metrics.',
      });
    }

    if (threshold.outcome === 'not-assessed') {
      if (definitive) {
        errors.push({
          code: 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE',
          instancePath: `${thresholdPath}/outcome`,
          message: 'A definitive performance outcome requires every threshold to be assessed.',
        });
      }
      return;
    }

    if (
      result.executionStatus !== 'completed' ||
      !assessment ||
      (definition.metric === 'checks{phase:workload}' && !metricsValidation?.completeChecks)
    ) {
      errors.push({
        code: 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE',
        instancePath: `${thresholdPath}/outcome`,
        message: 'A definitive threshold outcome requires a completed workload and sufficient supporting metrics.',
      });
      return;
    }

    if (threshold.outcome !== assessment.outcome) {
      errors.push({
        code: 'PERFORMANCE_THRESHOLD_OUTCOME_MISMATCH',
        instancePath: `${thresholdPath}/outcome`,
        message: `Threshold outcome must be ${assessment.outcome} for its measured value.`,
      });
    }

    verifiedAssessments.set(key, assessment.outcome);
  });

  if (definitive) {
    if (!result.metrics) {
      errors.push({
        code: 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE',
        instancePath: `${path}/metrics`,
        message: 'A definitive performance outcome requires workload metrics.',
      });
    }

    for (const key of expectedThresholds.keys()) {
      if (!seen.has(key)) {
        errors.push({
          code: 'MISSING_PERFORMANCE_THRESHOLD',
          instancePath: `${path}/thresholds`,
          message: 'An expected threshold is missing from an assessed workload.',
        });
      }
    }
  }

  if (
    result.executionStatus === 'completed' &&
    metricsValidation?.completeChecks &&
    expectedThresholds.size > 0 &&
    verifiedAssessments.size === expectedThresholds.size
  ) {
    const derived = [...verifiedAssessments.values()].includes('failed') ? 'failed' : 'passed';

    if (result.outcome !== derived) {
      errors.push({
        code: 'PERFORMANCE_OUTCOME_MISMATCH',
        instancePath: `${path}/outcome`,
        message: `Performance outcome must be ${derived} for the assessed thresholds.`,
      });
    }
  }

  return errors;
}

export function validatePerformanceOutcomes(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
): SemanticValidationError[] {
  if (evidence.source !== 'k6') return [];

  return evidence.capabilities.flatMap((capability, capabilityIndex) =>
    capability.results.flatMap((result, resultIndex) => {
      const path = `/capabilities/${capabilityIndex}/results/${resultIndex}`;
      const matches = inventory.performance.filter(entry => entry.scenario === result.scenario);

      if (matches.length !== 1) {
        return [{
          code: 'PERFORMANCE_INVENTORY_MISMATCH' as const,
          instancePath: path,
          message: 'Performance result must resolve to exactly one expected scenario.',
        }];
      }

      return validatePerformanceResult(result, matches[0], path);
    }),
  );
}
