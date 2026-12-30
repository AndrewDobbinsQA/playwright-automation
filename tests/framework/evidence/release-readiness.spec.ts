import { expect, test } from '@playwright/test';
import { assessReleaseReadiness, readinessApplicability, READINESS_FRESHNESS_MS } from '../../../evidence/readiness/assess-release-readiness';
import { reconcileFullRegression, createFullRegressionManifest } from '../../../evidence/regression/validate-regression';
import { buildRegressionDashboard } from '../../../evidence/dashboard/build-regression-dashboard';
import { aggregateExecutionEvidence } from '../../../evidence/aggregation/aggregate-evidence';
import type { FullRegressionAssessment } from '../../../evidence/regression/types';
import { ciProvenance, fixture, FINISH } from './fixtures/full-regression';

const issue = 'https://github.com/AndrewDobbinsQA/playwright-automation/issues/42';
function cleanFixture() {
  const provenance = ciProvenance();
  provenance.application.workingTreeState = 'clean';
  return fixture(provenance);
}
type Fixture = ReturnType<typeof fixture>;
function reconciled(data: Fixture, sources: ('playwright' | 'k6')[] = ['playwright', 'k6']): FullRegressionAssessment {
  const manifest = sources.length === 2 ? data.manifest : createFullRegressionManifest(data.plan, 'interrupted', FINISH);
  const result = reconcileFullRegression(manifest, sources.map(source =>
    data.associate(source === 'playwright' ? data.playwright : data.performance)));
  if (!result.valid) throw new Error(JSON.stringify(result));
  return result.value;
}
function result(data: Fixture) { return data.playwright.capabilities[0].results[0]; }
function assess(data: Fixture, sources?: ('playwright' | 'k6')[]) {
  return assessReleaseReadiness(reconciled(data, sources));
}

test('clean, complete coordinated regression is ready without a numerical score', () => {
  const data = cleanFixture();
  const readiness = assess(data);
  expect(readiness).toMatchObject({ status: 'ready', reasons: [], policyVersion: 1,
    regressionId: data.plan.regressionId, assessedAt: FINISH,
    freshUntil: new Date(Date.parse(FINISH) + READINESS_FRESHNESS_MS).toISOString() });
  expect(readiness.capabilities).toHaveLength(6);
  expect(readiness.capabilities.every(row => row.status === 'ready')).toBe(true);
  expect(readiness).not.toHaveProperty('score');
});

test('verified expected failures retain original defect references and require review', () => {
  const data = cleanFixture();
  const item = result(data);
  item.outcome = 'expected-failure';
  item.attempts[0] = { ...item.attempts[0], status: 'failed', expectedStatus: 'failed',
    expectedFailure: { status: 'verified', issueUrl: issue } };
  expect(assess(data)).toMatchObject({ status: 'review', reasons: ['expected-failures'],
    capabilities: expect.arrayContaining([expect.objectContaining({ status: 'review', verifiedIssueUrls: [issue] })]) });
});

test('recovered retry and unexpected pass require review, not an ordinary pass', () => {
  const data = cleanFixture();
  const item = result(data);
  const original = item.attempts[0];
  item.outcome = 'flaky';
  item.attempts = [{ ...original, status: 'failed' }, { ...original, retry: 1 }];
  expect(assess(data)).toMatchObject({ status: 'review', reasons: ['flaky-tests', 'retries'] });
  item.outcome = 'unexpected-pass';
  item.attempts = [{ ...original, expectedStatus: 'failed', expectedFailure: { status: 'violated', issueUrl: issue } }];
  expect(assess(data)).toMatchObject({ status: 'review', reasons: ['unexpected-passes'] });
});

for (const outcome of ['failed', 'timed-out'] as const) {
  test(outcome + ' takes precedence over missing evidence and preserves both findings', () => {
    const data = cleanFixture();
    result(data).outcome = outcome;
    result(data).attempts[0].status = outcome;
    expect(assess(data, ['playwright'])).toMatchObject({
      status: 'not-ready', reasons: ['unexpected-failures', 'incomplete-evidence'],
    });
  });
}

test('a real configured performance threshold breach is not ready', () => {
  const data = cleanFixture();
  const workload = data.performance.capabilities[0].results[0];
  const threshold = workload.thresholds.find(entry => entry.expression === 'p(95)<100')!;
  threshold.outcome = 'failed';
  threshold.actualValue = 150;
  workload.metrics!.responseTime.p95Ms = 150;
  workload.metrics!.responseTime.p99Ms = 175;
  workload.metrics!.responseTime.maximumMs = 200;
  const p99 = workload.thresholds.find(entry => entry.expression === 'p(99)<200')!;
  p99.actualValue = 175;
  workload.outcome = 'failed';
  expect(assess(data)).toMatchObject({ status: 'not-ready', reasons: ['performance-threshold-failures'] });
});

for (const sources of [[], ['playwright'], ['k6']] as ('playwright' | 'k6')[][]) {
  test('missing coordinated component is insufficient: ' + JSON.stringify(sources), () => {
    const data = cleanFixture();
    expect(assess(data, sources)).toMatchObject({ status: 'insufficient-evidence', reasons: ['incomplete-evidence'] });
  });
}

test('a known dirty application cannot establish a clean release candidate', () => {
  const data = fixture(ciProvenance());
  expect(assess(data)).toMatchObject({ status: 'insufficient-evidence', reasons: ['unverified-revision'] });
  const item = result(data);
  item.outcome = 'expected-failure';
  item.attempts[0] = { ...item.attempts[0], status: 'failed', expectedStatus: 'failed',
    expectedFailure: { status: 'verified', issueUrl: issue } };
  expect(assess(data)).toMatchObject({ status: 'insufficient-evidence', reasons: ['unverified-revision', 'expected-failures'] });
});

test('recorded assessment is stable; only the exact clean pair within seven days is applicable', () => {
  const data = cleanFixture();
  const readiness = assess(data);
  const candidate = { framework: data.plan.provenance.framework, application: data.plan.provenance.application };
  const time = Date.parse(FINISH);
  expect(readinessApplicability(readiness, candidate, time - 1)).toBe('not-yet-recorded');
  expect(readinessApplicability(readiness, candidate, time)).toBe('applicable');
  expect(readinessApplicability(readiness, candidate, time + READINESS_FRESHNESS_MS - 1)).toBe('applicable');
  expect(readinessApplicability(readiness, candidate, time + READINESS_FRESHNESS_MS)).toBe('stale');
  const changed = structuredClone(candidate);
  changed.application.commitSha = 'c'.repeat(40);
  expect(readinessApplicability(readiness, changed, time)).toBe('incomparable');
  changed.application.commitSha = candidate.application.commitSha;
  changed.application.workingTreeState = 'dirty';
  expect(readinessApplicability(readiness, changed, time)).toBe('incomparable');
  expect(assess(data)).toEqual(readiness);
});

test('projection includes the original assessment without modifying validated evidence', () => {
  const data = cleanFixture();
  const assessment = reconciled(data);
  const before = structuredClone(assessment);
  const aggregate = aggregateExecutionEvidence([{
    evidence: data.playwright, inventory: data.plan.inventory,
  }, { evidence: data.performance, inventory: data.plan.inventory }]);
  if (!aggregate.valid) throw new Error(JSON.stringify(aggregate));
  const groups = buildRegressionDashboard([assessment], aggregate.aggregation);
  expect(groups[0].regressions[0].readiness).toEqual(assessReleaseReadiness(assessment));
  expect(assessment).toEqual(before);
  expect(buildRegressionDashboard([], aggregate.aggregation)).toEqual([]);
});

test('explicit skipped coverage remains insufficient rather than a successful outcome', () => {
  const data = cleanFixture();
  const item = result(data);
  item.outcome = 'skipped';
  item.attempts[0].status = 'skipped';
  data.playwright.completeness = 'partial';
  data.playwright.capabilities[0].completeness = 'partial';
  expect(assess(data)).toMatchObject({ status: 'insufficient-evidence', reasons: ['incomplete-evidence'] });
});

test('no other framework revision can inherit a favourable recorded assessment', () => {
  const data = cleanFixture();
  const candidate = { framework: data.plan.provenance.framework, application: data.plan.provenance.application };
  const intended = structuredClone(candidate);
  intended.framework.commitSha = 'c'.repeat(40);
  expect(readinessApplicability(assess(data), intended, Date.parse(FINISH))).toBe('incomparable');
});
