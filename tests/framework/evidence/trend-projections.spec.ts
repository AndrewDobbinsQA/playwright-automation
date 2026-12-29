import { expect, test } from '@playwright/test';

import type { AggregationInput } from '../../../evidence/aggregation/types';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';
import type { FullRegressionAssessment } from '../../../evidence/regression/types';
import { reconcileFullRegression } from '../../../evidence/regression/validate-regression';
import { buildFunctionalTrends } from '../../../evidence/trends/build-functional-trends';
import { buildRegressionTrends } from '../../../evidence/trends/build-regression-trends';
import { buildTrendIndex } from '../../../evidence/trends/build-trend-index';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import type { FunctionalAttempt, FunctionalOutcome } from '../../../evidence/types/functional-result';
import { ciProvenance, fixture, localProvenance } from './fixtures/full-regression';
import {
  createSemanticBrowserStackEvidence, createSemanticInventory,
  createSemanticPerformanceEvidence, createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

function input(evidence: ExecutionEvidence, inventory = createSemanticInventory()): AggregationInput {
  return { evidence, inventory };
}

function indexed(inputs: readonly AggregationInput[]) {
  const result = buildTrendIndex(inputs);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  return result;
}

function functional(inputs: readonly AggregationInput[]) {
  const result = indexed(inputs);
  return buildFunctionalTrends(result.index, result.aggregation);
}

function derived<T extends ExecutionEvidence>(evidence: T, inventory = createSemanticInventory()): T {
  const result = deriveExecutionCompleteness(evidence, inventory);
  if (!result.valid) throw new Error(JSON.stringify(result.errors));
  return result.evidence;
}

function attempt(
  status: FunctionalAttempt['status'], retry = 0,
  expectedStatus: FunctionalAttempt['expectedStatus'] = 'passed',
  expectedFailure: FunctionalAttempt['expectedFailure'] = { status: 'not-applicable' },
): FunctionalAttempt {
  return { status, retry, expectedStatus, expectedFailure, durationMs: 100 };
}

type Fixture = ReturnType<typeof fixture>;

function assess(data: Fixture, sources: ('playwright' | 'k6')[] = ['playwright', 'k6']): FullRegressionAssessment {
  const result = reconcileFullRegression(data.manifest, sources.map(source =>
    data.associate(source === 'playwright' ? data.playwright : data.performance),
  ));
  if (!result.valid) throw new Error(JSON.stringify(result));
  return result.value;
}

function regressions(assessments: readonly FullRegressionAssessment[], extras: AggregationInput[] = []) {
  const inputs = assessments.flatMap(assessment => assessment.components.flatMap(component =>
    component.evidence === null ? [] : [input(component.evidence, assessment.manifest.plan.inventory)],
  ));
  return buildRegressionTrends(assessments, indexed([...inputs, ...extras]).aggregation);
}

function shiftLater(data: Fixture) {
  const dayLater = (value: string) => new Date(Date.parse(value) + 86400000).toISOString();
  data.plan.startedAt = dayLater(data.plan.startedAt);
  data.manifest.plan = structuredClone(data.plan);
  data.manifest.finishedAt = dayLater(data.manifest.finishedAt);
  for (const evidence of [data.playwright, data.performance]) {
    evidence.startedAt = dayLater(evidence.startedAt);
    evidence.finishedAt = dayLater(evidence.finishedAt);
  }
}

test.describe('Historical functional outcome trends', () => {
  test('returns empty functional trends for empty or performance-only inputs', () => {
    expect(functional([])).toEqual([]);
    expect(functional([input(createSemanticPerformanceEvidence())])).toEqual([]);
  });

  test('preserves all native outcome categories and excludes incomplete observations from chart values', () => {
    const verified = { status: 'verified', issueUrl: 'https://example.test/issues/42' } as const;
    const violated = { status: 'violated', issueUrl: 'https://example.test/issues/42' } as const;
    const cases: { outcome: FunctionalOutcome; attempts: FunctionalAttempt[]; eligible: boolean }[] = [
      { outcome: 'passed', attempts: [attempt('passed')], eligible: true },
      { outcome: 'failed', attempts: [attempt('failed')], eligible: true },
      { outcome: 'flaky', attempts: [attempt('failed'), attempt('passed', 1)], eligible: true },
      { outcome: 'expected-failure', attempts: [attempt('failed', 0, 'failed', verified)], eligible: true },
      { outcome: 'unexpected-pass', attempts: [attempt('passed', 0, 'failed', violated)], eligible: true },
      { outcome: 'timed-out', attempts: [attempt('timed-out')], eligible: true },
      { outcome: 'skipped', attempts: [attempt('skipped')], eligible: false },
      { outcome: 'interrupted', attempts: [attempt('interrupted')], eligible: false },
    ];
    const group = functional(cases.map(({ outcome, attempts }, i) => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.executionId = outcome;
      evidence.finishedAt = new Date(Date.parse(evidence.finishedAt) + i * 1000).toISOString();
      evidence.capabilities[0].results[0].outcome = outcome;
      evidence.capabilities[0].results[0].attempts = attempts;
      if (outcome === 'interrupted') evidence.executionStatus = 'interrupted';
      return input(derived(evidence));
    }))[0];
    expect(group.completeObservations).toBe(6);
    expect(group.selectedExecutions).toBe(1);
    expect(group.observations.map(point => point.executionId)).toEqual(cases.map(entry => entry.outcome));
    for (const [i, entry] of cases.entries()) {
      const point = group.observations[i];
      expect(point.recordedResults).toBe(1);
      expect(point.recordedOutcomes?.[entry.outcome]).toBe(1);
      expect(point.recordedOutcomes?.passed).toBe(entry.outcome === 'passed' ? 1 : 0);
      expect(point.trendOutcomes).toEqual(entry.eligible ? point.recordedOutcomes : null);
    }
  });

  test('retains a missing attempt as a chronological gap between two complete observations', () => {
    const first = createSemanticPlaywrightEvidence();
    const gap = structuredClone(first);
    gap.executionId = 'gap';
    gap.finishedAt = '2026-12-21T18:03:00Z';
    gap.executionStatus = 'failed-to-start';
    gap.capabilities = [];
    const last = structuredClone(first);
    last.executionId = 'last';
    last.finishedAt = '2026-12-21T18:04:00Z';
    const group = functional([last, gap, first].map(evidence => input(derived(evidence))))[0];
    expect(group.observations.map(point => point.executionId)).toEqual([first.executionId, 'gap', 'last']);
    expect(group.observations[1]).toMatchObject({
      recordedResults: 0, recordedOutcomes: null, trendOutcomes: null,
      capabilityCoverage: { expected: 1, missing: 1 },
    });
    expect(group.completeObservations).toBe(2);
  });

  test('does not plot an otherwise complete capability from an incomplete full execution', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.executionStatus = 'interrupted';
    const inventory = createSemanticInventory();
    // Only the independent database capability has all its selected observations.
    const result = evidence.capabilities[0].results[0];
    const entry = inventory.playwright.find(entry => entry.project === 'database')!;
    const { capabilityId, ...metadata } = entry;
    evidence.capabilities = [{
      kind: 'functional', capabilityId, completeness: 'complete',
      results: [{ ...result, ...metadata }],
    }];
    const group = functional([input(derived(evidence, inventory), inventory)])
      .find(entry => entry.capabilityId === 'standalone-database')!;
    expect(group.observations[0]).toMatchObject({
      capabilityCoverage: { completeness: 'complete' },
      executionCoverage: { completeness: 'partial' },
      recordedOutcomes: { passed: 1 },
      trendOutcomes: null,
      eligibleForTrend: false,
    });
  });

  test('preserves separate targeted and cloud scopes, provenance and immutable counts', () => {
    const cloud = createSemanticBrowserStackEvidence();
    const result = indexed([input(cloud), input(createSemanticPlaywrightEvidence())]);
    const original = structuredClone(result);
    const groups = buildFunctionalTrends(result.index, result.aggregation);
    expect(groups).toHaveLength(2);
    const cloudGroup = groups.find(group => group.scope.source === 'browserstack')!;
    expect(cloudGroup.scope).toEqual(cloud.scope);
    expect(cloudGroup.observations[0].provenance).toEqual(cloud.provenance);
    cloudGroup.observations[0].trendOutcomes!.passed = 99;
    cloudGroup.observations[0].recordedOutcomes!.passed = 99;
    expect(result).toEqual(original);
  });

  test('rejects a missing functional aggregation observation rather than producing a false zero', () => {
    const result = indexed([input(createSemanticPlaywrightEvidence())]);
    expect(() => buildFunctionalTrends(result.index, { executions: [], capabilities: [] }))
      .toThrow('Missing or mismatched functional trend observation');
  });
});

test.describe('Historical coordinated regression trends', () => {
  test('does not create coordinated trends from independent executions', () => {
    const evidence = createSemanticPlaywrightEvidence();
    expect(regressions([], [input(evidence)])).toEqual([]);
  });

  test('projects one observation per manifest, retaining separate functional and workload counts', () => {
    const older = fixture();
    const newer = fixture();
    shiftLater(newer);
    const first = assess(older);
    const second = assess(newer);
    const [group] = regressions([second, first]);
    expect(regressions([first, second])).toEqual([group]);
    expect(group.selectedFunctionalExecutions).toBe(older.plan.inventory.playwright.length);
    expect(group.selectedPerformanceWorkloads).toBe(2);
    expect(group.completeObservations).toBe(2);
    expect(group.observations.map(point => point.regressionId)).toEqual([older.plan.regressionId, newer.plan.regressionId]);
    expect(group.observations[0]).toMatchObject({
      provenance: older.plan.provenance,
      functional: { executionId: older.playwright.executionId, trendOutcomes: { passed: older.plan.inventory.playwright.length } },
      performance: { executionId: older.performance.executionId, trendOutcomes: { passed: 2 } },
    });
  });

  test('preserves failures and expected failures in complete coordinated observations', () => {
    const data = fixture();
    const [failed, expected] = data.playwright.capabilities[0].results;
    failed.outcome = 'failed';
    failed.attempts = [attempt('failed')];
    expected.outcome = 'expected-failure';
    expected.attempts = [attempt('failed', 0, 'failed', { status: 'verified', issueUrl: 'https://example.test/issues/42' })];
    const workload = data.performance.capabilities[0].results[0];
    workload.outcome = 'failed';
    // Keep the native request metrics and threshold assessment consistent.
    workload.metrics!.requests.failedCount = 1;
    const threshold = workload.thresholds.find(entry => entry.metric === 'http_req_failed{phase:workload}')!;
    threshold.outcome = 'failed';
    threshold.actualValue = 1 / workload.metrics!.requests.count;
    const point = regressions([assess(data)])[0].observations[0];
    expect(point.eligibleForTrend).toBe(true);
    expect(point.functional.trendOutcomes).toMatchObject({
      passed: data.plan.inventory.playwright.length - 2, failed: 1, 'expected-failure': 1,
    });
    expect(point.performance.trendOutcomes).toEqual({ passed: 1, failed: 1, 'not-assessed': 0 });
  });

  test('preserves missing reservations as gaps, even when unrelated full results exist', () => {
    const data = fixture();
    const missing = assess(data, ['playwright']);
    const unrelated = fixture();
    delete unrelated.performance.regressionId;
    const group = regressions([missing], [input(unrelated.performance, unrelated.plan.inventory)])[0];
    expect(group.completeObservations).toBe(0);
    expect(group.observations[0]).toMatchObject({
      completeness: 'partial', eligibleForTrend: false,
      functional: { recordedOutcomes: { passed: data.plan.inventory.playwright.length }, trendOutcomes: null },
      performance: {
        executionId: data.plan.components.k6.executionId,
        executionStatus: null,
        coverage: { missing: 2 }, recordedOutcomes: null, trendOutcomes: null,
      },
    });
  });

  test('retains wholly missing manifests and recorded failed-to-start components differently', () => {
    const absent = fixture();
    const started = fixture();
    shiftLater(started);
    started.playwright.capabilities = [];
    started.playwright.completeness = 'missing';
    started.playwright.executionStatus = 'failed-to-start';
    const group = regressions([assess(absent, []), assess(started, ['playwright'])])[0];
    expect(group.completeObservations).toBe(0);
    expect(group.observations.map(point => point.functional.executionStatus)).toEqual([null, 'failed-to-start']);
    expect(group.observations.every(point => point.functional.trendOutcomes === null && point.performance.trendOutcomes === null)).toBe(true);
  });

  test('preserves orchestration status even when both components contain complete evidence', () => {
    const data = fixture();
    data.manifest.executionStatus = 'cancelled';
    const point = regressions([assess(data)])[0].observations[0];
    expect(point).toMatchObject({
      executionStatus: 'cancelled', completeness: 'complete', eligibleForTrend: false,
      functional: { recordedOutcomes: { passed: data.plan.inventory.playwright.length }, trendOutcomes: null },
      performance: { recordedOutcomes: { passed: 2 }, trendOutcomes: null },
    });
  });

  test('keeps origins distinct but matches equivalent recorded reservations across revisions and order changes', () => {
    const local = fixture(localProvenance());
    const ci = fixture(ciProvenance());
    ci.plan.provenance.framework.commitSha = 'c'.repeat(40);
    ci.plan.inventory.framework = structuredClone(ci.plan.provenance.framework);
    ci.plan.inventory.playwright.reverse();
    ci.plan.inventory.performance.reverse();
    ci.plan.inventory.performance.forEach(entry => {
      entry.thresholds.reverse();
      entry.checks.reverse();
    });
    // An independently selected cloud test does not belong to the coordinated run.
    ci.plan.inventory.browserstack.pop();
    ci.manifest.plan = structuredClone(ci.plan);
    const groups = regressions([assess(local, []), assess(ci, [])]);
    expect(groups).toHaveLength(2);
    expect(new Set(groups.map(group => group.comparisonId)).size).toBe(1);
    expect(new Set(groups.map(group => group.origin)).size).toBe(2);
  });

  test('separates equally sized regression reservations when selected test or workload configuration changes', () => {
    const baseline = fixture();
    const changedTest = fixture();
    const changedWorkload = fixture();
    const testEntry = changedTest.plan.inventory.playwright.find(entry => entry.project === 'api')!;
    testEntry.titlePath = ['Replacement test'];
    testEntry.testId = createTestId(testEntry.file, testEntry.titlePath);
    changedWorkload.plan.inventory.performance[0].workload.thinkTimeMs = 500;
    for (const data of [changedTest, changedWorkload]) data.manifest.plan = structuredClone(data.plan);
    const groups = regressions([baseline, changedTest, changedWorkload].map(data => assess(data, [])));
    expect(groups).toHaveLength(3);
    expect(new Set(groups.map(group => group.comparisonId)).size).toBe(3);
    expect(groups.every(group => group.selectedFunctionalExecutions === baseline.plan.inventory.playwright.length)).toBe(true);
    expect(groups.every(group => group.selectedPerformanceWorkloads === 2)).toBe(true);
  });

  test('rejects duplicate manifest identities or unrelated evidence occupying a missing reservation', () => {
    const data = fixture();
    const missing = assess(data, []);
    expect(() => regressions([missing, missing])).toThrow('Duplicate regression identity');
    delete data.playwright.regressionId;
    expect(() => regressions([missing], [input(data.playwright, data.plan.inventory)]))
      .toThrow('Missing reservation has unrelated aggregated evidence');
  });
});
