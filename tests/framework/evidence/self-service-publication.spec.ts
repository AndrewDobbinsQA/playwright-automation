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
