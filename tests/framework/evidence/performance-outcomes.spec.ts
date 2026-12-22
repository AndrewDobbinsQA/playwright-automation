import { expect, test } from '@playwright/test';

import type { ExpectedPerformanceThreshold } from '../../../evidence/inventory/types';
import type {
  AssessedPerformanceResult,
  IncompletePerformanceResult,
  PerformanceResult,
  UnassessedCompletedPerformanceResult,
} from '../../../evidence/types/performance-result';
import { evaluatePerformanceThreshold } from '../../../evidence/validation/performance-thresholds';
import {
  validatePerformanceOutcomes,
  validatePerformanceResult,
} from '../../../evidence/validation/performance-outcomes';
import type { SemanticValidationCode } from '../../../evidence/validation/semantic-errors';

import {
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
  createSemanticBrowserStackEvidence,
} from './fixtures/semantic-evidence';

const path = '/capabilities/0/results/0';

function baseline() {
  const evidence = createSemanticPerformanceEvidence();
  const inventory = createSemanticInventory();
  const result = evidence.capabilities[0].results[0];

  if (result.executionStatus !== 'completed' || result.outcome === 'not-assessed') {
    throw new Error('Expected an assessed performance fixture');
  }

  const expected = inventory.performance.find(entry => entry.scenario === result.scenario);
  if (!expected) throw new Error('Missing fixture scenario definition');

  return { evidence, inventory, result, expected };
}

function validate(result: PerformanceResult) {
  const { inventory } = baseline();
  const expected = inventory.performance.find(entry => entry.scenario === result.scenario);
  if (!expected) throw new Error('Missing fixture scenario definition');
  return validatePerformanceResult(result, expected, path);
}

function expectError(
  result: PerformanceResult,
  code: SemanticValidationCode,
  relativePath: string,
): void {
  expect(validate(result)).toContainEqual(
    expect.objectContaining({ code, instancePath: `${path}${relativePath}` }),
  );
}

function unassessed(
  result: AssessedPerformanceResult,
  executionStatus: IncompletePerformanceResult['executionStatus'],
): IncompletePerformanceResult {
  return {
    ...structuredClone(result),
    executionStatus,
    outcome: 'not-assessed',
    thresholds: result.thresholds.map(({ metric, expression, unit, actualValue }) => ({
      metric, expression, unit, actualValue, outcome: 'not-assessed',
    })),
  };
}

function noObservations(result: AssessedPerformanceResult): IncompletePerformanceResult {
  const incomplete = unassessed(result, 'failed-to-start');
  delete incomplete.metrics;
  incomplete.thresholds = incomplete.thresholds.map(({ metric, expression, unit }) => ({
    metric, expression, unit, outcome: 'not-assessed',
  }));
  return incomplete;
}

function changeRequestCount(result: AssessedPerformanceResult, count: number): void {
  result.metrics.requests.count = count;
  result.metrics.requests.ratePerSecond = count / 60;
  result.metrics.responseTime.count = count;
  for (const check of result.metrics.checks) {
    check.passedCount = count;
    check.failedCount = 0;
  }
  result.thresholds[4].actualValue = count;
}

test.describe('Performance outcome semantic validation', () => {
  test.describe('Threshold calculation', () => {
    const cases: Array<{ index: number; actual: number; outcome: 'passed' | 'failed' }> = [
      { index: 0, actual: 37.56, outcome: 'passed' },
      { index: 1, actual: 70.84, outcome: 'passed' },
      { index: 2, actual: 0, outcome: 'passed' },
      { index: 3, actual: 1, outcome: 'passed' },
      { index: 4, actual: 590, outcome: 'passed' },
    ];

    for (const { index, actual, outcome } of cases) {
      test(`independently calculates expected threshold ${index + 1}`, () => {
        const { expected, result } = baseline();
        expect(evaluatePerformanceThreshold(expected.thresholds[index], result.metrics)).toEqual({
          supported: true,
          assessment: { actualValue: actual, outcome },
        });
      });
    }

    for (const p95Ms of [99.999, 100, 100.001]) {
      test(`evaluates the strict p95 boundary at ${p95Ms} milliseconds`, () => {
        const { expected, result } = baseline();
        result.metrics.responseTime.p95Ms = p95Ms;
        expect(evaluatePerformanceThreshold(expected.thresholds[0], result.metrics)).toEqual({
          supported: true,
          assessment: { actualValue: p95Ms, outcome: p95Ms < 100 ? 'passed' : 'failed' },
        });
      });
    }

    for (const count of [499, 500, 501]) {
      test(`evaluates the inclusive request-count boundary at ${count}`, () => {
        const { expected, result } = baseline();
        result.metrics.requests.count = count;
        expect(evaluatePerformanceThreshold(expected.thresholds[4], result.metrics)).toEqual({
          supported: true,
          assessment: { actualValue: count, outcome: count >= 500 ? 'passed' : 'failed' },
        });
      });
    }

    test('derives request failure ratio from failed and total requests', () => {
      const { expected, result } = baseline();
      result.metrics.requests.failedCount = 2;
      expect(evaluatePerformanceThreshold(expected.thresholds[2], result.metrics)).toEqual({
        supported: true,
        assessment: { actualValue: 2 / 590, outcome: 'failed' },
      });
    });

    test('derives the aggregate check ratio from all observations', () => {
      const { expected, result } = baseline();
      result.metrics.checks[0].passedCount--;
      result.metrics.checks[0].failedCount++;
      expect(evaluatePerformanceThreshold(expected.thresholds[3], result.metrics)).toEqual({
        supported: true,
        assessment: { actualValue: 2949 / 2950, outcome: 'failed' },
      });
    });

    test('does not invent a check ratio when no checks were observed', () => {
      const { expected, result } = baseline();
      result.metrics.checks = [];
      expect(evaluatePerformanceThreshold(expected.thresholds[3], result.metrics)).toEqual({
        supported: true,
      });
    });

    test('does not invent a failure ratio when no requests were observed', () => {
      const { expected, result } = baseline();
      result.metrics.requests.count = 0;
      expect(evaluatePerformanceThreshold(expected.thresholds[2], result.metrics)).toEqual({
        supported: true,
      });
    });

    test('recognises an expected definition without inventing observations', () => {
      const { expected } = baseline();
      expect(evaluatePerformanceThreshold(expected.thresholds[0])).toEqual({ supported: true });
    });

    const unsupported: ExpectedPerformanceThreshold[] = [
      { metric: 'http_req_duration{phase:workload}', expression: 'p(50)<100', unit: 'milliseconds' },
      { metric: 'http_req_duration{phase:workload}', expression: 'p(95)<100', unit: 'ratio' },
      { metric: 'http_req_duration{phase:workload}', expression: 'rate==0', unit: 'milliseconds' },
      { metric: 'http_req_duration{phase:workload}', expression: 'p(95)<-10', unit: 'milliseconds' },
      { metric: 'http_req_failed{phase:workload}', expression: 'rate==1.1', unit: 'ratio' },
      { metric: 'checks{phase:workload}', expression: 'count>=500', unit: 'ratio' },
      { metric: 'http_reqs{phase:workload}', expression: 'count>=500.1', unit: 'count' },
      { metric: 'http_reqs{phase:workload}', expression: 'count>=9007199254740992', unit: 'count' },
      { metric: 'http_reqs{phase:workload}', expression: 'count>=500;true', unit: 'count' },
      { metric: 'http_reqs{phase:workload}', expression: 'count>=500\n', unit: 'count' },
    ];

    unsupported.forEach((definition, index) => {
      test(`rejects unsupported threshold definition ${index + 1}: ${definition.expression}`, () => {
        expect(evaluatePerformanceThreshold(definition)).toEqual({ supported: false });
      });
    });
  });

  test.describe('Workload and identity', () => {
    test('accepts a valid catalogue browsing assessment', () => {
      expect(validate(baseline().result)).toEqual([]);
    });

    test('accepts a valid product details assessment with its distinct thresholds and checks', () => {
      const { result, inventory } = baseline();
      const expected = inventory.performance.find(entry => entry.scenario === 'product-details')!;
      result.scenario = expected.scenario;
      result.file = expected.file;
      result.thresholds[1].expression = 'p(99)<150';
      result.metrics.checks = expected.checks.map(name => ({
        name, passedCount: 590, failedCount: 0,
      }));
      expect(validate(result)).toEqual([]);
    });

    for (const [field, value] of [
      ['virtualUsers', 11],
      ['durationMs', 61_000],
      ['gracefulStopMs', 6_000],
      ['thinkTimeMs', 2_000],
    ] as const) {
      test(`rejects a mismatched workload ${field}`, () => {
        const { result } = baseline();
        result.workload[field] = value;
        expectError(result, 'PERFORMANCE_WORKLOAD_MISMATCH', `/workload/${field}`);
      });
    }

    for (const empty of [true, false]) {
      test(`rejects an ${empty ? 'empty' : 'ambiguous'} expected response check inventory`, () => {
        const { result, expected } = baseline();
        expected.checks = empty ? [] : [expected.checks[0], expected.checks[0]];

        expect(validatePerformanceResult(result, expected, path)).toContainEqual(
          expect.objectContaining({ code: 'PERFORMANCE_INVENTORY_MISMATCH', instancePath: `${path}/metrics/checks` }),
        );
      });
    }

    test('rejects a performance result with a different specification path', () => {
      const { result } = baseline();
      result.file = 'performance/tests/api/product-details.ts';
      expectError(result, 'PERFORMANCE_INVENTORY_MISMATCH', '');
    });
  });

  test.describe('Workload metrics and checks', () => {
    test('rejects mismatched response-time and request counts', () => {
      const { result } = baseline();
      result.metrics.responseTime.count--;
      expectError(result, 'PERFORMANCE_METRIC_INCONSISTENCY', '/metrics/responseTime/count');
    });

    test('rejects a failed request count larger than total requests', () => {
      const { result } = baseline();
      result.metrics.requests.failedCount = 591;
      expectError(result, 'PERFORMANCE_METRIC_INCONSISTENCY', '/metrics/requests/failedCount');
    });

    test('rejects request counts beyond safe integer precision', () => {
      const { result } = baseline();
      result.metrics.requests.count = Number.MAX_SAFE_INTEGER + 1;
      result.metrics.responseTime.count = Number.MAX_SAFE_INTEGER + 1;
      expectError(result, 'PERFORMANCE_METRIC_INCONSISTENCY', '/metrics/responseTime/count');
    });

    test('rejects a zero request rate for nonzero observed requests', () => {
      const { result } = baseline();
      result.metrics.requests.ratePerSecond = 0;
      expectError(result, 'PERFORMANCE_METRIC_INCONSISTENCY', '/metrics/requests/ratePerSecond');
    });

    test('does not derive request rate from configured workload duration', () => {
      const { result } = baseline();
      result.metrics.requests.ratePerSecond = 590 / 64.2;
      expect(validate(result)).toEqual([]);
    });

    for (const [field, value] of [
      ['minimumMs', 24],
      ['medianMs', 33],
      ['p90Ms', 38],
      ['p95Ms', 71],
      ['p99Ms', 88],
      ['averageMs', 9],
      ['averageMs', 88],
    ] as const) {
      test(`rejects inconsistent response-time statistic ${field}=${value}`, () => {
        const { result } = baseline();
        result.metrics.responseTime[field] = value;
        expectError(result, 'PERFORMANCE_METRIC_INCONSISTENCY', '/metrics/responseTime');
      });
    }

    test('accepts identical response-time statistics', () => {
      const { result } = baseline();
      result.metrics.responseTime = {
        count: 590,
        averageMs: 20, minimumMs: 20, medianMs: 20, maximumMs: 20,
        p90Ms: 20, p95Ms: 20, p99Ms: 20,
      };
      result.thresholds[0].actualValue = 20;
      result.thresholds[1].actualValue = 20;
      expect(validate(result)).toEqual([]);
    });

    test('accepts insignificant mean rounding outside a constant observed range', () => {
      const { result } = baseline();
      result.metrics.responseTime = {
        count: 590,
        averageMs: 20 + 1e-12, minimumMs: 20, medianMs: 20, maximumMs: 20,
        p90Ms: 20, p95Ms: 20, p99Ms: 20,
      };
      result.thresholds[0].actualValue = 20;
      result.thresholds[1].actualValue = 20;
      expect(validate(result)).toEqual([]);
    });

    test('rejects an unknown check name', () => {
      const { result } = baseline();
      result.metrics.checks[0].name = 'unexpected check';
      expectError(result, 'UNEXPECTED_PERFORMANCE_CHECK', '/metrics/checks/0/name');
    });

    test('rejects a duplicate check name', () => {
      const { result } = baseline();
      result.metrics.checks.push(structuredClone(result.metrics.checks[0]));
      expectError(result, 'DUPLICATE_PERFORMANCE_CHECK', '/metrics/checks/5/name');
    });

    test('rejects a missing expected check in an assessed workload', () => {
      const { result } = baseline();
      result.metrics.checks.pop();
      expectError(result, 'MISSING_PERFORMANCE_CHECK', '/metrics/checks');
    });

    test('rejects more check observations than requests', () => {
      const { result } = baseline();
      result.metrics.checks[0].failedCount = 1;
      expectError(result, 'PERFORMANCE_CHECK_COUNT_MISMATCH', '/metrics/checks/0');
    });

    test('rejects fewer check observations than requests in an assessed workload', () => {
      const { result } = baseline();
      result.metrics.checks[0].passedCount--;
      expectError(result, 'PERFORMANCE_CHECK_COUNT_MISMATCH', '/metrics/checks/0');
    });

    test('accepts incomplete workload check observations when no definitive result is claimed', () => {
      const result = unassessed(baseline().result, 'interrupted');
      result.metrics!.checks.pop();
      result.metrics!.checks[0].passedCount--;
      expect(validate(result)).toEqual([]);
    });

    test('rejects more check observations than requests even in interrupted evidence', () => {
      const result = unassessed(baseline().result, 'interrupted');
      result.metrics!.checks[0].passedCount++;
      expectError(result, 'PERFORMANCE_CHECK_COUNT_MISMATCH', '/metrics/checks/0');
    });
  });

  test.describe('Threshold and overall assessment consistency', () => {
    test('accepts an accurately reported threshold failure at a strict latency boundary', () => {
      const { result } = baseline();
      result.metrics.responseTime.p95Ms = 100;
      result.metrics.responseTime.p99Ms = 110;
      result.metrics.responseTime.maximumMs = 120;
      result.thresholds[0] = { ...result.thresholds[0], actualValue: 100, outcome: 'failed' };
      result.thresholds[1].actualValue = 110;
      result.outcome = 'failed';
      expect(validate(result)).toEqual([]);
    });

    test('accepts an accurately reported request failure ratio', () => {
      const { result } = baseline();
      result.metrics.requests.failedCount = 1;
      result.thresholds[2] = { ...result.thresholds[2], actualValue: 1 / 590, outcome: 'failed' };
      result.outcome = 'failed';
      expect(validate(result)).toEqual([]);
    });

    test('accepts an accurately reported failed response check ratio', () => {
      const { result } = baseline();
      result.metrics.checks[0].passedCount--;
      result.metrics.checks[0].failedCount++;
      result.thresholds[3] = { ...result.thresholds[3], actualValue: 2949 / 2950, outcome: 'failed' };
      result.outcome = 'failed';
      expect(validate(result)).toEqual([]);
    });

    test('accepts an accurately reported throughput threshold failure', () => {
      const { result } = baseline();
      changeRequestCount(result, 499);
      result.thresholds[4] = { ...result.thresholds[4], outcome: 'failed', actualValue: 499 };
      result.outcome = 'failed';
      expect(validate(result)).toEqual([]);
    });

    test('rejects a pass when the request-count threshold fails', () => {
      const { result } = baseline();
      changeRequestCount(result, 499);
      expectError(result, 'PERFORMANCE_THRESHOLD_OUTCOME_MISMATCH', '/thresholds/4/outcome');
      expectError(result, 'PERFORMANCE_OUTCOME_MISMATCH', '/outcome');
    });

    test('rejects a claimed scenario pass with a genuinely failed threshold', () => {
      const { result } = baseline();
      changeRequestCount(result, 499);
      result.thresholds[4] = { ...result.thresholds[4], outcome: 'failed', actualValue: 499 };
      expectError(result, 'PERFORMANCE_OUTCOME_MISMATCH', '/outcome');
    });

    test('rejects a scenario failure when all thresholds passed', () => {
      const { result } = baseline();
      result.outcome = 'failed';
      expectError(result, 'PERFORMANCE_OUTCOME_MISMATCH', '/outcome');
    });

    test('rejects a threshold failure when its observed value passes', () => {
      const { result } = baseline();
      result.thresholds[0] = { ...result.thresholds[0], actualValue: 37.56, outcome: 'failed' };
      expectError(result, 'PERFORMANCE_THRESHOLD_OUTCOME_MISMATCH', '/thresholds/0/outcome');
    });

    for (const [index, incorrectValue] of [
      [0, 37.6],
      [1, 70],
      [2, 0.01],
      [3, 0.99],
      [4, 589],
    ] as const) {
      test(`rejects a mismatched observed value for threshold ${index + 1}`, () => {
        const { result } = baseline();
        result.thresholds[index].actualValue = incorrectValue;
        expectError(result, 'PERFORMANCE_THRESHOLD_VALUE_MISMATCH', `/thresholds/${index}/actualValue`);
      });
    }

    test('accepts insignificant floating-point representation differences', () => {
      const { result } = baseline();
      result.thresholds[0].actualValue = 37.56 + 1e-12;
      expect(validate(result)).toEqual([]);
    });

    test('does not use floating-point tolerance to alter the strict threshold decision', () => {
      const { result } = baseline();
      result.metrics.responseTime.p95Ms = 100;
      result.metrics.responseTime.p99Ms = 110;
      result.metrics.responseTime.maximumMs = 120;
      result.thresholds[0].actualValue = 100 - 1e-12;
      result.thresholds[1].actualValue = 110;
      expectError(result, 'PERFORMANCE_THRESHOLD_OUTCOME_MISMATCH', '/thresholds/0/outcome');
    });

    test('rejects a relaxed threshold expression not present in the inventory', () => {
      const { result } = baseline();
      result.thresholds[0].expression = 'p(95)<1000';
      expectError(result, 'UNEXPECTED_PERFORMANCE_THRESHOLD', '/thresholds/0');
    });

    test('rejects a threshold with the wrong measurement unit', () => {
      const { result } = baseline();
      result.thresholds[0].unit = 'ratio';
      expectError(result, 'UNEXPECTED_PERFORMANCE_THRESHOLD', '/thresholds/0');
    });

    test('rejects duplicate threshold entries', () => {
      const { result } = baseline();
      result.thresholds.push(structuredClone(result.thresholds[0]));
      expectError(result, 'DUPLICATE_PERFORMANCE_THRESHOLD', '/thresholds/5');
    });

    test('rejects missing thresholds when a definitive assessment is claimed', () => {
      const { result } = baseline();
      result.thresholds.pop();
      expectError(result, 'MISSING_PERFORMANCE_THRESHOLD', '/thresholds');
    });

    test('rejects unassessed thresholds when a definitive assessment is claimed', () => {
      const { result } = baseline();
      result.thresholds[0] = { ...result.thresholds[0], outcome: 'not-assessed' };
      expectError(result, 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE', '/thresholds/0/outcome');
    });

    test('rejects unsupported expected threshold expressions rather than silently accepting them', () => {
      const { result, expected } = baseline();
      expected.thresholds[0].expression = 'p(50)<100';
      result.thresholds[0].expression = 'p(50)<100';
      expect(validatePerformanceResult(result, expected, path)).toContainEqual(
        expect.objectContaining({ code: 'UNSUPPORTED_PERFORMANCE_THRESHOLD', instancePath: `${path}/thresholds` }),
      );
    });

    test('rejects a duplicated reference threshold definition', () => {
      const { result, expected } = baseline();
      expected.thresholds.push(structuredClone(expected.thresholds[0]));
      expect(validatePerformanceResult(result, expected, path)).toContainEqual(
        expect.objectContaining({ code: 'UNSUPPORTED_PERFORMANCE_THRESHOLD', instancePath: `${path}/thresholds` }),
      );
    });

    test('accepts reordered threshold and check arrays without changing the assessment', () => {
      const { result } = baseline();
      result.thresholds.reverse();
      result.metrics.checks.reverse();
      expect(validate(result)).toEqual([]);
    });

    test('accepts partial evidence when a completed scenario lacks sufficient threshold observations', () => {
      const { result } = baseline();
      const incomplete: UnassessedCompletedPerformanceResult = {
        ...result, outcome: 'not-assessed', thresholds: result.thresholds.slice(0, 2),
      };
      expect(validate(incomplete)).toEqual([]);
    });

    test('rejects an unassessed outcome when every expected threshold was definitively assessed', () => {
      const { result } = baseline();
      const incomplete: UnassessedCompletedPerformanceResult = { ...result, outcome: 'not-assessed' };
      expectError(incomplete, 'PERFORMANCE_OUTCOME_MISMATCH', '/outcome');
    });

    test('does not assess a check-rate threshold when response check observations are incomplete', () => {
      const { result } = baseline();
      const incomplete: UnassessedCompletedPerformanceResult = {
        ...result, outcome: 'not-assessed', thresholds: [result.thresholds[3]],
      };
      incomplete.metrics!.checks.pop();
      expectError(incomplete, 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE', '/thresholds/0/outcome');
    });

    test('rejects an assessed threshold without supporting metrics', () => {
      const { result } = baseline();
      const incomplete: UnassessedCompletedPerformanceResult = {
        ...result, metrics: undefined, outcome: 'not-assessed', thresholds: [result.thresholds[0]],
      };
      expectError(incomplete, 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE', '/thresholds/0/outcome');
    });
  });

  test.describe('Incomplete executions and integration', () => {
    for (const executionStatus of ['interrupted', 'cancelled'] as const) {
      test(`accepts unassessed observations from a ${executionStatus} scenario`, () => {
        expect(validate(unassessed(baseline().result, executionStatus))).toEqual([]);
      });

      test(`rejects a definitive threshold assessment from a ${executionStatus} scenario`, () => {
        const { result } = baseline();
        const incomplete = unassessed(result, executionStatus);
        incomplete.thresholds[0] = result.thresholds[0];
        expectError(incomplete, 'PERFORMANCE_THRESHOLD_NOT_ASSESSABLE', '/thresholds/0/outcome');
      });
    }

    test('accepts a failed-to-start scenario containing only threshold definitions', () => {
      expect(validate(noObservations(baseline().result))).toEqual([]);
    });

    test('accepts a failed-to-start scenario without threshold records', () => {
      const result = noObservations(baseline().result);
      result.thresholds = [];
      expect(validate(result)).toEqual([]);
    });

    test('rejects workload observations from a failed-to-start scenario', () => {
      const { result } = baseline();
      const incomplete = noObservations(result);
      incomplete.metrics = result.metrics;
      expectError(incomplete, 'EXECUTION_STATUS_MISMATCH', '/metrics');
    });

    test('rejects even a zero observed threshold value from a failed-to-start scenario', () => {
      const result = noObservations(baseline().result);
      result.thresholds[2].actualValue = 0;
      expectError(result, 'EXECUTION_STATUS_MISMATCH', '/thresholds/2/actualValue');
    });

    test('accepts an unassessed isolated threshold observation when metrics are unavailable', () => {
      const result = unassessed(baseline().result, 'interrupted');
      delete result.metrics;
      expect(validate(result)).toEqual([]);
    });

    test('validates performance evidence through its reference scenario', () => {
      const { evidence, inventory } = baseline();
      expect(validatePerformanceOutcomes(evidence, inventory)).toEqual([]);
    });

    test('rejects a result when the reference scenario is unavailable', () => {
      const { evidence, inventory } = baseline();
      inventory.performance = [];
      expect(validatePerformanceOutcomes(evidence, inventory)).toContainEqual(
        expect.objectContaining({ code: 'PERFORMANCE_INVENTORY_MISMATCH', instancePath: path }),
      );
    });

    test('does not apply performance validation to functional sources', () => {
      const inventory = createSemanticInventory();
      expect(validatePerformanceOutcomes(createSemanticPlaywrightEvidence(), inventory)).toEqual([]);
      expect(validatePerformanceOutcomes(createSemanticBrowserStackEvidence(), inventory)).toEqual([]);
    });

    test('does not modify recorded evidence or reference inventory', () => {
      const { evidence, inventory, result } = baseline();
      result.thresholds[0].actualValue = 20;
      const originalEvidence = structuredClone(evidence);
      const originalInventory = structuredClone(inventory);
      validatePerformanceOutcomes(evidence, inventory);
      expect(evidence).toEqual(originalEvidence);
      expect(inventory).toEqual(originalInventory);
    });

    test('does not retain errors between validations', () => {
      const invalid = baseline();
      invalid.result.outcome = 'failed';
      expect(validatePerformanceOutcomes(invalid.evidence, invalid.inventory)).not.toEqual([]);
      const valid = baseline();
      expect(validatePerformanceOutcomes(valid.evidence, valid.inventory)).toEqual([]);
    });
  });
});
