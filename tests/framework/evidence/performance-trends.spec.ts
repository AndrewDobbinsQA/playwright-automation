import { expect, test } from '@playwright/test';

import type { AggregationInput } from '../../../evidence/aggregation/types';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { reconcileFullRegression } from '../../../evidence/regression/validate-regression';
import { buildExecutionTrends } from '../../../evidence/trends/build-execution-trends';
import { buildPerformanceTrends } from '../../../evidence/trends/build-performance-trends';
import { buildTrendIndex } from '../../../evidence/trends/build-trend-index';
import type { ExecutionEvidence, PerformanceExecutionEvidence } from '../../../evidence/types/execution-evidence';
import { RESPONSE_TIME_INTERVAL_MS, type PerformanceResult } from '../../../evidence/types/performance-result';
import { fixture, localProvenance } from './fixtures/full-regression';
import {
  createSemanticInventory, createSemanticPerformanceEvidence, createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

function input(evidence: ExecutionEvidence, inventory = createSemanticInventory()): AggregationInput {
  return { evidence, inventory };
}

function indexed(inputs: readonly AggregationInput[]) {
  const result = buildTrendIndex(inputs);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  return result;
}

function project(inputs: readonly AggregationInput[]) {
  const result = indexed(inputs);
  return buildPerformanceTrends(result.index, result.aggregation);
}

function derived(evidence: PerformanceExecutionEvidence, inventory = createSemanticInventory()) {
  const result = deriveExecutionCompleteness(evidence, inventory);
  if (!result.valid) throw new Error(JSON.stringify(result.errors));
  return result.evidence;
}

function notAssessed(result: PerformanceResult): PerformanceResult {
  return {
    ...result,
    outcome: 'not-assessed',
    executionStatus: 'interrupted',
    thresholds: result.thresholds.map(({ metric, expression, unit }) => ({ metric, expression, unit, outcome: 'not-assessed' })),
  };
}

test.describe('Historical performance trends', () => {
  test('projects no performance groups from empty or functional-only inputs', () => {
    expect(project([])).toEqual([]);
    expect(project([input(createSemanticPlaywrightEvidence())])).toEqual([]);
  });

  test('keeps catalogue and product workload statistics and configured thresholds independent', () => {
    const data = fixture();
    const product = data.performance.capabilities[0].results[1];
    product.metrics!.responseTime.p95Ms = 42.12345;
    product.thresholds[0].actualValue = 42.12345;
    const [group] = project([input(data.performance, data.plan.inventory)]);
    expect(group.selectedExecutions).toBe(2);
    expect(group.completeObservations).toBe(1);
    expect(group.performanceSelection.map(entry => entry.scenario)).toEqual(['catalogue-browsing', 'product-details']);
    const [catalogue, details] = group.observations[0].workloads;
    expect(catalogue.trendMetrics?.responseTime.p95Ms).toBe(37.56);
    expect(details.trendMetrics?.responseTime.p95Ms).toBe(42.12345);
    expect(catalogue.thresholdAssessments).toContainEqual({
      metric: 'http_req_duration{phase:workload}', expression: 'p(99)<200',
      unit: 'milliseconds', outcome: 'passed', actualValue: 70.84,
    });
    expect(details.thresholdAssessments).toContainEqual({
      metric: 'http_req_duration{phase:workload}', expression: 'p(99)<150',
      unit: 'milliseconds', outcome: 'passed', actualValue: 70.84,
    });
    expect(group.observations[0].regressionId).toBe(data.plan.regressionId);
  });

  test('retains native latency and request metrics without rounding, with explicit check arithmetic', () => {
    const evidence = createSemanticPerformanceEvidence();
    const source = evidence.capabilities[0].results[0].metrics!;
    const point = project([input(evidence)])[0].observations[0].workloads[0];
    expect(point.trendOutcome).toBe('passed');
    expect(point.trendMetrics).toEqual({
      responseTime: source.responseTime,
      requests: source.requests,
      requestFailureRatio: 0,
      responseChecks: { passedCount: 2950, failedCount: 0, passRatio: 1 },
    });
    expect(point.recordedMetrics).toEqual(point.trendMetrics);
  });

  test('preserves a definitive failed workload with its actual threshold values as a complete observation', () => {
    const evidence = createSemanticPerformanceEvidence();
    const result = evidence.capabilities[0].results[0];
    result.outcome = 'failed';
    result.metrics!.requests.failedCount = 1;
    result.metrics!.checks[0].passedCount--;
    result.metrics!.checks[0].failedCount++;
    result.thresholds[2] = { ...result.thresholds[2], actualValue: 1 / 590, outcome: 'failed' };
    result.thresholds[3] = { ...result.thresholds[3], actualValue: 2949 / 2950, outcome: 'failed' };
    const group = project([input(evidence)])[0];
    const point = group.observations[0].workloads[0];
    expect(group.completeObservations).toBe(1);
    expect(point.trendOutcome).toBe('failed');
    expect(point.trendMetrics).toMatchObject({
      requestFailureRatio: 1 / 590,
      responseChecks: { passedCount: 2949, failedCount: 1, passRatio: 2949 / 2950 },
    });
    expect(point.thresholdAssessments.filter(entry => entry.outcome === 'failed').map(entry => entry.actualValue))
      .toEqual([2949 / 2950, 1 / 590]);
  });

  test('uses a chronological gap for missing evidence between genuinely assessed workloads', () => {
    const first = createSemanticPerformanceEvidence();
    const missing = structuredClone(first);
    missing.executionId = 'missing';
    missing.finishedAt = '2026-12-21T18:02:15Z';
    missing.executionStatus = 'failed-to-start';
    missing.capabilities = [];
    const last = structuredClone(first);
    last.executionId = 'last';
    last.finishedAt = '2026-12-21T18:03:15Z';
    const group = project([last, missing, first].map(evidence => input(derived(evidence))))[0];
    expect(group.completeObservations).toBe(2);
    expect(group.observations.map(point => point.executionId)).toEqual([first.executionId, 'missing', 'last']);
    expect(group.observations[1].workloads[0]).toMatchObject({
      executionStatus: null, recordedOutcome: null, recordedMetrics: null, trendOutcome: null, trendMetrics: null,
    });
    expect(group.observations[1].workloads[0].thresholdAssessments.every(entry =>
      entry.actualValue === null && entry.outcome === null)).toBe(true);
  });

  test('retains observed partial metrics and unassessed thresholds separately from missing workloads', () => {
    const evidence = createSemanticPerformanceEvidence();
    const unassessed = notAssessed(evidence.capabilities[0].results[0]);
    // No recorded check observations or check pass-rate assessment.
    unassessed.metrics!.checks = [];
    unassessed.thresholds = unassessed.thresholds.filter(entry => entry.metric !== 'checks{phase:workload}');
    unassessed.thresholds.find(entry => entry.metric === 'http_req_failed{phase:workload}')!.actualValue = 0;
    evidence.capabilities[0].results = [unassessed];
    evidence.scope = { source: 'k6', mode: 'full' };
    evidence.executionStatus = 'interrupted';
    const group = project([input(derived(evidence))])[0];
    const [catalogue, product] = group.observations[0].workloads;
    expect(group.completeObservations).toBe(0);
    expect(catalogue).toMatchObject({
      recordedOutcome: 'not-assessed',
      recordedMetrics: { responseChecks: { passedCount: 0, failedCount: 0, passRatio: null } },
      trendMetrics: null, trendOutcome: null,
    });
    expect(catalogue.thresholdAssessments).toContainEqual({
      metric: 'http_req_failed{phase:workload}', expression: 'rate==0',
      unit: 'ratio', actualValue: 0, outcome: 'not-assessed',
    });
    expect(catalogue.thresholdAssessments).toContainEqual({
      metric: 'checks{phase:workload}', expression: 'rate==1', unit: 'ratio', actualValue: null, outcome: null,
    });
    expect(product).toMatchObject({ recordedOutcome: null, recordedMetrics: null, trendMetrics: null });
    expect(group.performanceSelection[1].thresholds).toHaveLength(5);
  });

  test('keeps an individually assessed workload out of a complete-run trend when its full execution is incomplete', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.scope = { source: 'k6', mode: 'full' };
    evidence.executionStatus = 'interrupted';
    const group = project([input(derived(evidence))])[0];
    expect(group.observations[0].capabilityCoverage).toMatchObject({ complete: 1, missing: 1 });
    expect(group.observations[0].workloads[0]).toMatchObject({
      recordedOutcome: 'passed', recordedMetrics: { responseTime: { p95Ms: 37.56 } },
      trendMetrics: null, trendOutcome: null,
    });
  });

  test('reserves configuration from the independent inventory even for a wholly missing execution', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.scope = { source: 'k6', mode: 'full' };
    evidence.capabilities = [];
    const inventory = createSemanticInventory();
    inventory.performance[0].workload.thinkTimeMs = 500;
    const group = project([input(derived(evidence, inventory), inventory)])[0];
    expect(group.performanceSelection.find(entry => entry.scenario === inventory.performance[0].scenario)?.workload.thinkTimeMs).toBe(500);
    expect(group.observations[0].workloads.every(point => point.recordedOutcome === null && point.thresholdAssessments.length === 5)).toBe(true);
  });

  test('retains comparable origins separately and does not mix targeted and full performance scopes', () => {
    const ci = createSemanticPerformanceEvidence();
    const local = structuredClone(ci);
    local.executionId = 'local';
    local.provenance = localProvenance();
    const full = fixture();
    const groups = project([input(ci), input(local), input(full.performance, full.plan.inventory)]);
    expect(groups).toHaveLength(3);
    const targeted = groups.filter(group => group.scope.mode === 'targeted');
    expect(new Set(targeted.map(group => group.origin)).size).toBe(2);
    expect(new Set(targeted.map(group => group.comparisonId)).size).toBe(1);
    expect(targeted.every(group => group.performanceSelection.length === 1)).toBe(true);
    expect(groups.find(group => group.scope.mode === 'full')?.performanceSelection).toHaveLength(2);
  });

  test('exposes a changed threshold configuration in its own comparison group', () => {
    const first = createSemanticPerformanceEvidence();
    const second = structuredClone(first);
    second.executionId = 'changed-threshold';
    const inventory = createSemanticInventory();
    const expected = inventory.performance.find(entry => entry.scenario === 'catalogue-browsing')!;
    expected.thresholds[0].expression = 'p(95)<120';
    second.capabilities[0].results[0].thresholds[0].expression = 'p(95)<120';
    const groups = project([input(first), input(second, inventory)]);
    expect(groups).toHaveLength(2);
    expect(groups.map(group => group.performanceSelection[0].thresholds.find(entry => entry.expression.startsWith('p(95)'))?.expression).sort())
      .toEqual(['p(95)<100', 'p(95)<120']);
  });

  test('omits within-run interval samples from the across-run projection without mutating evidence', () => {
    const evidence = createSemanticPerformanceEvidence();
    const metrics = evidence.capabilities[0].results[0].metrics!;
    const otherMean = (590 * 25 - 50 * 20) / 540;
    metrics.responseTimeSeries = {
      metric: 'http_req_duration{phase:workload}', unit: 'milliseconds',
      origin: 'first-workload-response', intervalMs: RESPONSE_TIME_INTERVAL_MS,
      intervals: Array.from({ length: 13 }, (_, index) => ({
        startMs: index * RESPONSE_TIME_INTERVAL_MS,
        endMs: (index + 1) * RESPONSE_TIME_INTERVAL_MS,
        sampleCount: index === 2 ? 0 : index === 12 ? 40 : 50,
        statistics: index === 2 ? null : {
          averageMs: index === 0 ? 20 : otherMean,
          minimumMs: index === 0 ? 10 : 15,
          maximumMs: index === 12 ? 87.48 : index === 0 ? 30 : 40,
        },
      })),
    };
    const result = indexed([input(evidence)]);
    const before = structuredClone(result);
    const group = buildPerformanceTrends(result.index, result.aggregation)[0];
    expect(JSON.stringify(group)).not.toContain('responseTimeSeries');
    group.observations[0].workloads[0].trendMetrics!.responseTime.p95Ms = 99;
    group.performanceSelection[0].workload.virtualUsers = 99;
    expect(result).toEqual(before);
  });

  test('rejects missing comparison configuration or aggregation rather than fabricating a result', () => {
    const result = indexed([input(createSemanticPerformanceEvidence())]);
    expect(() => buildPerformanceTrends(result.index, { executions: [], capabilities: [] }))
      .toThrow('Missing or mismatched performance trend observation');
    delete result.index.groups[0].performanceSelection;
    expect(() => buildPerformanceTrends(result.index, result.aggregation))
      .toThrow('Missing independent performance trend selection');
  });

  test('produces one versioned combined projection from the shared validated index', () => {
    expect(buildExecutionTrends(indexed([]), [])).toEqual({
      trendProjectionVersion: 1, functional: [], performance: [], fullRegressions: [],
    });
    const data = fixture();
    const assessment = reconcileFullRegression(data.manifest, [
      data.associate(data.playwright), data.associate(data.performance),
    ]);
    if (!assessment.valid) throw new Error(JSON.stringify(assessment));
    const result = indexed([input(data.playwright, data.plan.inventory), input(data.performance, data.plan.inventory)]);
    const projection = buildExecutionTrends(result, [assessment.value]);
    expect(projection.functional).toHaveLength(5);
    expect(projection.performance).toHaveLength(1);
    expect(projection.fullRegressions).toHaveLength(1);
    expect(projection.performance[0].observations[0].executionId).toBe(data.performance.executionId);
    expect(projection.fullRegressions[0].observations[0].performance.executionId).toBe(data.performance.executionId);
  });
});
