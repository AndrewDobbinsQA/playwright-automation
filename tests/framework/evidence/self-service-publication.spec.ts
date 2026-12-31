import { test, expect } from '@playwright/test';
import {
  createPublishedEvidenceReader, matchPublishedEvidence, PORTFOLIO_URL, PUBLISHED_DASHBOARD_URL,
} from '../../../evidence/self-service/published-evidence';
import type { WorkflowRun } from '../../../evidence/self-service/github-app-client';
import type { SelfServiceRequest } from '../../../evidence/self-service/execution-contract';

const now = Date.UTC(2026, 11, 29, 12);
const run: WorkflowRun = {
  runId: '52572521072', attempt: 1, headSha: 'a'.repeat(40),
  workflowUrl: 'https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/52572521072',
  status: 'completed', conclusion: 'success',
};
const id = '32debdff-0b62-4c12-add7-df48b1b40c59';
const functional = { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' } as const;
const combined = { requestVersion: 1, kind: 'functional', selection: 'combined-ui-api-database-chromium' } as const;
const browser = { requestVersion: 1, kind: 'browserstack', browser: 'firefox', scenario: 'homepage' } as const;
const performance = { requestVersion: 1, kind: 'performance' } as const;
const regression = { requestVersion: 1, kind: 'full-regression' } as const;

function provenance(workflow: string) {
  return {
    origin: 'github-actions', workflow, runId: run.runId, runAttempt: run.attempt,
    ref: 'refs/heads/main', eventName: 'workflow_dispatch',
    framework: { commitSha: run.headSha, workingTreeState: 'clean' },
  };
}

function executionFixture(
  capabilityId = 'standalone-ui',
  scope: Record<string, unknown> = { source: 'playwright', mode: 'targeted', projects: ['chromium'] },
  workflow = 'Targeted Functional Tests',
  result: Record<string, unknown> = { kind: 'functional', capabilityId, selection: { projects: ['chromium'] } },
) {
  const execution = {
    executionId: id, provenance: provenance(workflow),
    executionCoverage: { completeness: 'complete' },
    result: { coverage: { completeness: 'complete' }, ...result },
    executionStatus: 'completed',
  };
  const group = { origin: 'github-actions', scope, executions: [execution], latestAttemptId: 'unrelated-newer-record' };
  const projection = { dashboardVersion: 1, mode: 'published', capabilities: [{ capabilityId, groups: [group] }] };
  return { projection, group, execution };
}

function expected(capabilityId: string, completeness = 'complete') {
  return { kind: 'published', completeness, evidenceUrl: `${PORTFOLIO_URL}capabilities/${capabilityId}.html?record=${id}#evidence-heading` };
}

function regressionFixture() {
  const entry = {
    regressionId: id, provenance: provenance('Full Regression Tests'), completeness: 'partial',
    components: [{ source: 'playwright', executionId: 'functional-id' }, { source: 'k6', executionId: 'performance-id' }],
  };
  return {
    entry,
    projection: { dashboardVersion: 1, mode: 'published', capabilities: [],
      fullRegressions: [{ origin: 'github-actions', regressions: [entry], latestAttemptId: 'unrelated' }] },
  };
}

test('locates the exact published historical functional record rather than the latest execution', () => {
  const { projection, group, execution } = executionFixture();
  group.executions.unshift({ ...execution, executionId: 'newer-id', provenance: { ...execution.provenance, runId: '123' } });
  expect(matchPublishedEvidence(projection, functional, run)).toEqual(expected('standalone-ui'));
  expect(matchPublishedEvidence(projection, functional, { ...run, conclusion: 'failure' })).toEqual(expected('standalone-ui'));
});

test('matches combined capability, project selection and selected recorded test identities', () => {
  const testIds = ['v1:' + 'f'.repeat(64), 'v1:' + 'e'.repeat(64)];
  const { projection, group } = executionFixture('combined-ui-api-database',
    { source: 'playwright', mode: 'targeted', projects: ['combined-chromium'], testIds },
    'Targeted Functional Tests', {
      kind: 'functional', capabilityId: 'combined-ui-api-database',
      selection: { projects: ['combined-chromium'], logicalTests: testIds.map(testId => ({ testId })) },
    });
  expect(matchPublishedEvidence(projection, combined, run)).toEqual(expected('combined-ui-api-database'));
  group.scope.testIds = ['v1:' + 'd'.repeat(64)];
  expect(matchPublishedEvidence(projection, combined, run)).toEqual({ kind: 'unavailable' });
});

test('matches BrowserStack project and scenario without confusing browser or capability selections', () => {
  const { projection, group } = executionFixture('standalone-ui',
    { source: 'browserstack', mode: 'targeted', project: 'browserstack-firefox-windows', scenario: 'homepage' },
    'BrowserStack Tests', {
      kind: 'functional', capabilityId: 'standalone-ui', selection: { projects: ['browserstack-firefox-windows'] },
    });
  expect(matchPublishedEvidence(projection, browser, run)).toEqual(expected('standalone-ui'));
  group.scope.project = 'browserstack-chrome-windows';
  expect(matchPublishedEvidence(projection, browser, run)).toEqual({ kind: 'unavailable' });
});

test('matches both standalone performance workloads and excludes coordinated regression components', () => {
  const { projection, execution } = executionFixture('api-performance',
    { source: 'k6', mode: 'full' }, 'API Performance Tests',
    { kind: 'performance', capabilityId: 'api-performance',
      scenarios: [{ scenario: 'catalogue-browsing' }, { scenario: 'product-details' }] });
  expect(matchPublishedEvidence(projection, performance, run)).toEqual(expected('api-performance'));
  Object.assign(execution, { regressionId: id });
  expect(matchPublishedEvidence(projection, performance, run)).toEqual({ kind: 'unavailable' });
});

test('links only the coordinated regression record for a full-regression request including partial evidence', () => {
  const { projection, entry } = regressionFixture();
  expect(matchPublishedEvidence(projection, regression, run)).toEqual({
    kind: 'published', completeness: 'partial', evidenceUrl: `${PORTFOLIO_URL}full-regression.html?record=${id}#evidence-heading`,
  });
  entry.components.pop();
  expect(matchPublishedEvidence(projection, regression, run)).toEqual({ kind: 'unavailable' });
});

test('preserves the distinction between a workflow conclusion and evidence completeness', () => {
  const { projection, execution } = executionFixture();
  execution.executionCoverage.completeness = 'partial';
  expect(matchPublishedEvidence(projection, functional, run)).toEqual(expected('standalone-ui', 'partial'));
  execution.result.coverage.completeness = 'missing';
  expect(matchPublishedEvidence(projection, functional, { ...run, conclusion: 'cancelled' })).toEqual(expected('standalone-ui', 'missing'));
  expect(matchPublishedEvidence(projection, functional, { ...run, status: 'queued', conclusion: null }))
    .toEqual({ kind: 'not-completed' });
});

test('requires exact trusted CI provenance, run identifier, attempt, workflow, ref and revision', () => {
  for (const changes of [
    { origin: 'local' }, { runId: 'other-id' }, { runAttempt: 2 }, { workflow: 'Playwright Tests' },
    { ref: 'refs/heads/feature' }, { eventName: 'push' },
    { framework: { commitSha: 'b'.repeat(40), workingTreeState: 'clean' } },
    { framework: { commitSha: run.headSha, workingTreeState: 'dirty' } },
  ]) {
    const { projection, execution } = executionFixture();
    Object.assign(execution.provenance, changes);
    expect(matchPublishedEvidence(projection, functional, run)).toEqual({ kind: 'pending' });
  }
});

test('rejects local previews, unsupported projections, ambiguous records and unsafe link identifiers', () => {
  const { projection, group, execution } = executionFixture();
  for (const change of [{ mode: 'local-preview' }, { dashboardVersion: 2 }, { capabilities: null }]) {
    expect(matchPublishedEvidence({ ...projection, ...change }, functional, run)).toEqual({ kind: 'unavailable' });
  }
  group.executions.push({ ...execution, executionId: 'another-id' });
  expect(matchPublishedEvidence(projection, functional, run)).toEqual({ kind: 'unavailable' });
  group.executions.pop();
  for (const invalid of ['../../bad', 'https://other.example.test', 'abc\n']) {
    execution.executionId = invalid;
    expect(matchPublishedEvidence(projection, functional, run)).toEqual({ kind: 'unavailable' });
  }
});

test('fetches only the canonical public published projection and never sends credentials or follows redirects', async () => {
  const { projection } = executionFixture();
  let calls = 0;
  const read = createPublishedEvidenceReader(async (input, init) => {
    calls++;
    expect(input).toBe(PUBLISHED_DASHBOARD_URL);
    expect(init).toMatchObject({ method: 'GET', redirect: 'error' });
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    expect(new Headers(init?.headers).has('Cookie')).toBe(false);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    return Response.json(projection);
  }, () => now);
  expect(await read(functional, run)).toEqual(expected('standalone-ui'));
  expect(await read(functional, run)).toEqual(expected('standalone-ui'));
  expect(calls).toBe(1);
  expect(await read(functional, { ...run, status: 'in_progress', conclusion: null })).toEqual({ kind: 'not-completed' });
  expect(calls).toBe(1);
});

test('refreshes pending publication after the bounded interval and handles failed fetches without links', async () => {
  const { projection } = executionFixture();
  let clock = now;
  let published = false;
  const reader = createPublishedEvidenceReader(async () => Response.json(published ? projection : { ...projection, capabilities: [] }), () => clock);
  expect(await reader(functional, run)).toEqual({ kind: 'pending' });
  published = true;
  expect(await reader(functional, run)).toEqual({ kind: 'pending' });
  clock += 30_000;
  expect(await reader(functional, run)).toEqual(expected('standalone-ui'));
  for (const fetcher of [
    async () => new Response(null, { status: 503 }),
    async () => { throw Error('private network diagnostic'); },
    async () => new Response('broken json'),
    async () => new Response(null, { headers: { 'Content-Length': String(13 * 1024 * 1024) } }),
  ]) expect(await createPublishedEvidenceReader(fetcher, () => now)(functional, run)).toEqual({ kind: 'unavailable' });
});

test('overlapping console reads share a single canonical projection and correlate each exact run', async () => {
  const { projection, group, execution } = executionFixture();
  const older = { ...run, runId: '12345' };
  group.executions.push({ ...execution, executionId: 'older-id',
    provenance: { ...execution.provenance, runId: older.runId } });
  let calls = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const reader = createPublishedEvidenceReader(async () => {
    calls++;
    await held;
    return Response.json(projection);
  }, () => now);
  const first = reader(functional, run);
  const returning = reader(functional, run);
  const historical = reader(functional, older);
  expect(calls).toBe(1);
  release();
  expect(await first).toEqual(expected('standalone-ui'));
  expect(await returning).toEqual(expected('standalone-ui'));
  const olderExpected = { ...expected('standalone-ui'), evidenceUrl:
    PORTFOLIO_URL + 'capabilities/standalone-ui.html?record=older-id#evidence-heading' };
  expect(await historical).toEqual(olderExpected);
  // Reading one history entry must not evict the other immediately.
  expect(await reader(functional, run)).toEqual(expected('standalone-ui'));
  expect(await reader(functional, older)).toEqual(olderExpected);
  expect(calls).toBe(1);
});

test('previously published correlations expire and never keep linking retired or unavailable evidence indefinitely', async () => {
  const { projection } = executionFixture();
  let clock = now;
  let response = projection;
  const reader = createPublishedEvidenceReader(async () => Response.json(response), () => clock);
  expect(await reader(functional, run)).toEqual(expected('standalone-ui'));
  response = { ...projection, capabilities: [] };
  clock += 30_000;
  expect(await reader(functional, run)).toEqual({ kind: 'pending' });
});

const functionalOutcomes = (changes: Record<string, number> = {}) => ({
  passed: 10, failed: 0, flaky: 0, 'expected-failure': 0, 'unexpected-pass': 0,
  skipped: 0, 'timed-out': 0, interrupted: 0, ...changes,
});

test('returns simple headline counts from the exact published execution, not from workflow success or latest evidence', () => {
  const { projection, group, execution } = executionFixture();
  Object.assign(execution.result, { coverage: { expected: 10, completeness: 'complete' },
    outcomes: functionalOutcomes(), recordedResults: 10 });
  group.executions.unshift({ ...execution, executionId: 'newer-id', provenance: { ...execution.provenance, runId: 'other-id' },
    result: Object.assign({}, execution.result, { outcomes: functionalOutcomes({ passed: 0, failed: 10 }) }) });
  expect(matchPublishedEvidence(projection, functional, run)).toEqual({
    ...expected('standalone-ui'), headlines: [
      { kind: 'functional', selected: 10, passed: 10, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
    ],
  });
});

test('preserves actual failures, expected failures, other outcomes and missing results independently', () => {
  const { projection, execution } = executionFixture();
  execution.executionCoverage.completeness = 'partial';
  Object.assign(execution.result, { coverage: { expected: 10, completeness: 'partial' },
    outcomes: functionalOutcomes({ passed: 5, failed: 1, 'expected-failure': 1, skipped: 1 }), recordedResults: 8 });
  expect(matchPublishedEvidence(projection, functional, run)).toEqual({
    ...expected('standalone-ui', 'partial'), headlines: [
      { kind: 'functional', selected: 10, passed: 5, failed: 1, expectedFailures: 1, other: 1, notRecorded: 2 },
    ],
  });
});

test('never invents headline counts for missing or malformed summary data', () => {
  for (const result of [
    { outcomes: undefined, recordedResults: 10 },
    { outcomes: functionalOutcomes({ failed: -1 }), recordedResults: 9 },
    { outcomes: functionalOutcomes({ passed: 11 }), recordedResults: 11 },
    { outcomes: functionalOutcomes(), recordedResults: 9 },
    { outcomes: functionalOutcomes({ passed: 0 }), recordedResults: 0 },
    { outcomes: functionalOutcomes({ passed: 1.5 }), recordedResults: 1.5 },
  ]) {
    const { projection, execution } = executionFixture();
    Object.assign(execution.result, { coverage: { expected: 10, completeness: 'complete' }, ...result });
    expect(matchPublishedEvidence(projection, functional, run)).toEqual(expected('standalone-ui'));
  }
});

test('summarises performance workloads without counting thresholds or implying unavailable results passed', () => {
  const { projection, execution } = executionFixture('api-performance',
    { source: 'k6', mode: 'full' }, 'API Performance Tests',
    { kind: 'performance', capabilityId: 'api-performance',
      scenarios: [{ scenario: 'catalogue-browsing' }, { scenario: 'product-details' }] });
  Object.assign(execution.result, { coverage: { expected: 2, completeness: 'complete' },
    outcomes: { passed: 1, failed: 1, 'not-assessed': 0 }, recordedResults: 2 });
  expect(matchPublishedEvidence(projection, performance, run)).toEqual({
    ...expected('api-performance'), headlines: [
      { kind: 'performance', selected: 2, passed: 1, failed: 1, expectedFailures: 0, other: 0, notRecorded: 0 },
    ],
  });
});

test('full regression separates functional and performance results from the coordinated components', () => {
  const { projection, entry } = regressionFixture();
  Object.assign(entry.components[0], { coverage: { expected: 50 }, capabilities:
    ['standalone-ui', 'standalone-api', 'standalone-database', 'combined-ui-api', 'combined-ui-api-database'].map(capabilityId => ({
      capabilityId, kind: 'functional', expected: 10, outcomes: functionalOutcomes(), recordedResults: 10,
    })) });
  Object.assign(entry.components[1], { coverage: { expected: 2 }, capabilities: [{
    capabilityId: 'api-performance', kind: 'performance', expected: 2,
    outcomes: { passed: 1, failed: 0, 'not-assessed': 0 }, recordedResults: 1,
  }] });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ kind: 'published', headlines: [
    { kind: 'functional', selected: 50, passed: 50, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
    { kind: 'performance', selected: 2, passed: 1, failed: 0, expectedFailures: 0, other: 0, notRecorded: 1 },
  ] });
  Object.assign(entry.components[0], { coverage: { expected: 999 } });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ kind: 'published', headlines: [
    { kind: 'performance', selected: 2, passed: 1 },
  ] });
});

test('returns only the exact published regression readiness headline and rejects inconsistent metadata', () => {
  const { projection, entry } = regressionFixture();
  const assessedAt = '2026-12-29T12:00:00.000Z';
  const freshUntil = '2027-01-05T12:00:00.000Z';
  const readiness = { policyVersion: 1, regressionId: id, assessedAt, freshUntil,
    status: 'insufficient-evidence', reasons: ['incomplete-evidence', 'unverified-revision'] };
  const candidate = { framework: entry.provenance.framework, application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' } };
  Object.assign(entry, { finishedAt: assessedAt, executionStatus: 'interrupted', readiness: { ...readiness, candidate, capabilities: [{ private: 'do-not-forward' }] } });
  Object.assign(entry.provenance, { application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' } });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ kind: 'published', readiness });
  const result = matchPublishedEvidence(projection, regression, run);
  expect(JSON.stringify(result)).not.toContain('do-not-forward');
  for (const invalid of [
    { ...readiness, policyVersion: 2 }, { ...readiness, regressionId: 'different-record' },
    { ...readiness, status: 'ready' }, { ...readiness, freshUntil: assessedAt },
    { ...readiness, reasons: ['incomplete-evidence'] },
  ]) {
    Object.assign(entry, { readiness: { ...invalid, candidate } });
    expect(matchPublishedEvidence(projection, regression, run)).not.toHaveProperty('readiness');
    expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ kind: 'published' });
  }
  Object.assign(entry, { readiness: { ...readiness, candidate } });
  const standalone = executionFixture();
  Object.assign(standalone.execution, { readiness });
  expect(matchPublishedEvidence(standalone.projection, functional, run)).not.toHaveProperty('readiness');
});

test('favourable headline requires the original complete outcome counts and clean revision pair', () => {
  const { projection, entry } = regressionFixture();
  const assessedAt = '2026-12-29T12:00:00.000Z';
  const readiness = { policyVersion: 1, regressionId: id, assessedAt, freshUntil: '2027-01-05T12:00:00.000Z',
    status: 'ready', reasons: [] };
  const candidate = { framework: entry.provenance.framework, application: { commitSha: 'b'.repeat(40), workingTreeState: 'clean' } };
  Object.assign(entry, { completeness: 'complete', executionStatus: 'completed', finishedAt: assessedAt, readiness: { ...readiness, candidate } });
  Object.assign(entry.provenance, { application: { commitSha: 'b'.repeat(40), workingTreeState: 'clean' } });
  const functionalRows = ['standalone-ui', 'standalone-api', 'standalone-database', 'combined-ui-api', 'combined-ui-api-database'].map(capabilityId => ({
    capabilityId, kind: 'functional', completeness: 'complete', expected: 10, outcomes: functionalOutcomes(), recordedResults: 10,
  }));
  Object.assign(entry.components[0], { executionStatus: 'completed', coverage: { expected: 50, completeness: 'complete' }, capabilities: functionalRows });
  Object.assign(entry.components[1], { executionStatus: 'completed', coverage: { expected: 2, completeness: 'complete' }, capabilities: [{
    capabilityId: 'api-performance', kind: 'performance', completeness: 'complete', expected: 2,
    outcomes: { passed: 2, failed: 0, 'not-assessed': 0 }, recordedResults: 2,
  }] });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ readiness });
  functionalRows[0].outcomes = { ...functionalOutcomes(), passed: 9, 'timed-out': 1 };
  expect(matchPublishedEvidence(projection, regression, run)).not.toHaveProperty('readiness');
});

test('returns only the matched evidence finish time, without inventing a timestamp for older projections', () => {
  const { projection, group, execution } = executionFixture();
  const at = '2026-12-29T12:07:00.000Z';
  group.executions.unshift({ ...execution, executionId: 'newer-id',
    provenance: { ...execution.provenance, runId: '123' } });
  Object.assign(group.executions[0], { finishedAt: '2026-12-29T14:00:00.000Z' });
  Object.assign(execution, { finishedAt: at });
  expect(matchPublishedEvidence(projection, functional, run)).toMatchObject({ finish: { at, completed: true } });
  execution.executionCoverage.completeness = 'partial';
  expect(matchPublishedEvidence(projection, functional, run)).toMatchObject({ finish: { at, completed: false } });
  for (const invalid of [undefined, null, 'not-a-date', '2026-12-29T12:00:00']) {
    Object.assign(execution, { finishedAt: invalid });
    expect(matchPublishedEvidence(projection, functional, run)).not.toHaveProperty('finish');
    expect(matchPublishedEvidence(projection, functional, run)).toMatchObject({ kind: 'published' });
  }
});

test('regression finish metadata distinguishes a complete regression from an incomplete attempt', () => {
  const { projection, entry } = regressionFixture();
  const at = '2026-12-29T12:10:00.000Z';
  Object.assign(entry, { finishedAt: at, executionStatus: 'interrupted' });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ finish: { at, completed: false } });
  Object.assign(entry, { completeness: 'complete', executionStatus: 'completed' });
  expect(matchPublishedEvidence(projection, regression, run)).toMatchObject({ finish: { at, completed: true } });
  Object.assign(entry, { finishedAt: 'invalid' });
  expect(matchPublishedEvidence(projection, regression, run)).not.toHaveProperty('finish');
});
