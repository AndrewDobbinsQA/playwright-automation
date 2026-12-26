import { expect, test } from '@playwright/test';

import { aggregateExecutionEvidence } from '../../../evidence/aggregation/aggregate-evidence';
import type {
  AggregationInput,
  ExecutionSummary,
} from '../../../evidence/aggregation/types';
import { buildDashboard } from '../../../evidence/dashboard/build-dashboard';
import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import type {
  FunctionalAttempt,
  FunctionalOutcome,
} from '../../../evidence/types/functional-result';
import type { PerformanceResult } from '../../../evidence/types/performance-result';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';

import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

function aggregate(
  documents: readonly unknown[],
  inventory = createSemanticInventory(),
) {
  return aggregateExecutionEvidence(documents.map(evidence => ({ evidence, inventory })));
}

function requireAggregation(inputs: readonly AggregationInput[]) {
  const result = aggregateExecutionEvidence(inputs);
  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  return result.aggregation;
}

function summarise(evidence: ExecutionEvidence): ExecutionSummary {
  const { executions } = requireAggregation([
    { evidence, inventory: createSemanticInventory() },
  ]);
  expect(executions).toHaveLength(1);
  return executions[0];
}

function withDerivedCoverage<TEvidence extends ExecutionEvidence>(evidence: TEvidence): TEvidence {
  const result = deriveExecutionCompleteness(evidence, createSemanticInventory());
  if (!result.valid) throw new Error('Invalid fixture inventory');
  return result.evidence;
}

function attempt(
  retry: number,
  status: FunctionalAttempt['status'],
  expectedStatus: FunctionalAttempt['expectedStatus'] = 'passed',
  expectedFailure: FunctionalAttempt['expectedFailure'] = { status: 'not-applicable' },
): FunctionalAttempt {
  return { retry, status, durationMs: 100, expectedStatus, expectedFailure };
}

test.describe('Standardised execution evidence aggregation', () => {
  test('returns an empty history for an empty input collection', () => {
    expect(aggregate([])).toEqual({
      valid: true,
      aggregation: { executions: [], capabilities: [] },
    });
  });

  test('preserves execution identity, source, scope, provenance and temporal metadata', () => {
    const evidence = createSemanticPlaywrightEvidence();
    expect(summarise(evidence)).toMatchObject({
      evidenceSchemaVersion: 1,
      executionId: evidence.executionId,
      source: evidence.source,
      scope: evidence.scope,
      provenance: evidence.provenance,
      startedAt: evidence.startedAt,
      finishedAt: evidence.finishedAt,
      executionStatus: evidence.executionStatus,
      coverage: {
        expected: 1,
        complete: 1,
        partial: 0,
        missing: 0,
        completeness: 'complete',
      },
    });
  });

  test('preserves readable capability selection for an explicit targeted execution', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const result = evidence.capabilities[0].results[0];
    expect(summarise(evidence).capabilities[0]).toMatchObject({
      selection: {
        projects: ['chromium'],
        logicalTests: [{
          testId: result.testId, file: result.file, titlePath: result.titlePath,
          executions: [{ project: 'chromium', outcome: 'passed', verifiedIssueUrls: [] }],
        }],
      },
    });
  });

  test('retains selected titles independently of missing execution observations', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.capabilities = [];
    const summary = summarise(withDerivedCoverage(evidence));
    expect(summary.capabilities[0]).toMatchObject({
      recordedResults: 0,
      selection: {
        projects: ['chromium'],
        logicalTests: [{
          titlePath: ['homepage loads successfully'],
          executions: [{ project: 'chromium', outcome: null, verifiedIssueUrls: [] }],
        }],
      },
    });
  });

  test('deduplicates logical tests across browser projects and separates capabilities', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.executionStatus = 'interrupted';
    const summary = summarise(withDerivedCoverage(evidence));
    expect(summary.capabilities).toEqual([
      expect.objectContaining({
        capabilityId: 'standalone-database',
        selection: {
          projects: ['database'],
          logicalTests: [expect.objectContaining({
            titlePath: ['Product catalogue integrity', 'Product catalogue contains products'],
          })],
        },
      }),
      expect.objectContaining({
        capabilityId: 'standalone-ui',
        selection: {
          projects: ['chromium', 'firefox'],
          logicalTests: [expect.objectContaining({ titlePath: ['homepage loads successfully'] })],
        },
      }),
    ]);
  });

  test('retains multiple selected logical titles in deterministic order', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    const original = inventory.playwright[0];
    const file = 'tests/ui/auth.spec.ts';
    const titlePath = ['Authentication', 'login succeeds'];
    const testId = createTestId(file, titlePath);
    inventory.playwright.push({ ...original, file, titlePath, testId });
    evidence.scope = {
      source: 'playwright', mode: 'targeted', projects: ['chromium'],
      testIds: [original.testId, testId],
    };
    evidence.executionStatus = 'failed-to-start';
    evidence.capabilities = [];
    const derived = deriveExecutionCompleteness(evidence, inventory);
    expect(derived.valid).toBe(true);
    if (!derived.valid) throw new Error('Invalid selection fixture');
    const result = requireAggregation([{ evidence: derived.evidence, inventory }]);
    expect(result.executions[0].capabilities[0]).toMatchObject({
      selection: {
        projects: ['chromium'],
        logicalTests: [
          { testId, file, titlePath },
          expect.objectContaining({ testId: original.testId }),
        ],
      },
    });
  });

  test('preserves cloud scenario metadata from the selected browser inventory', () => {
    const evidence = createSemanticBrowserStackEvidence();
    expect(summarise(evidence).capabilities[0]).toMatchObject({
      selection: {
        projects: ['browserstack-chrome-windows'],
        logicalTests: [{ titlePath: ['homepage loads successfully'] }],
      },
    });
  });

  const verifiedIssue = { status: 'verified', issueUrl: 'https://example.test/issues/42' } as const;
  const violatedIssue = { status: 'violated', issueUrl: 'https://example.test/issues/42' } as const;

  const outcomes: Array<{
    outcome: FunctionalOutcome;
    attempts: FunctionalAttempt[];
    completeness: 'complete' | 'partial';
  }> = [
    { outcome: 'passed', attempts: [attempt(0, 'passed')], completeness: 'complete' },
    { outcome: 'failed', attempts: [attempt(0, 'failed')], completeness: 'complete' },
    { outcome: 'flaky', attempts: [attempt(0, 'failed'), attempt(1, 'passed')], completeness: 'complete' },
    {
      outcome: 'expected-failure',
      attempts: [attempt(0, 'failed', 'failed', verifiedIssue)],
      completeness: 'complete',
    },
    {
      outcome: 'unexpected-pass',
      attempts: [attempt(0, 'passed', 'failed', violatedIssue)],
      completeness: 'complete',
    },
    { outcome: 'skipped', attempts: [attempt(0, 'skipped')], completeness: 'partial' },
    { outcome: 'timed-out', attempts: [attempt(0, 'timed-out')], completeness: 'complete' },
    { outcome: 'interrupted', attempts: [attempt(0, 'interrupted')], completeness: 'partial' },
  ];

  for (const { outcome, attempts, completeness } of outcomes) {
    test(`counts ${outcome} separately with ${completeness} evidence`, () => {
      const evidence = createSemanticPlaywrightEvidence();
      const result = evidence.capabilities[0].results[0];
      result.attempts = structuredClone(attempts);
      result.outcome = outcome;
      if (outcome === 'interrupted') evidence.executionStatus = 'interrupted';

      const summary = summarise(withDerivedCoverage(evidence));
      const capability = summary.capabilities[0];
      expect(capability.kind).toBe('functional');
      if (capability.kind !== 'functional') throw new Error('Expected functional summary');

      expect(capability.outcomes).toEqual({
        passed: 0, failed: 0, flaky: 0, 'expected-failure': 0,
        'unexpected-pass': 0, skipped: 0, 'timed-out': 0, interrupted: 0,
        [outcome]: 1,
      });
      expect(capability.selection.logicalTests[0].executions).toEqual([{
        project: 'chromium',
        outcome,
        verifiedIssueUrls: outcome === 'expected-failure' ? [verifiedIssue.issueUrl] : [],
      }]);
      expect(capability.recordedResults).toBe(1);
      expect(capability.attempts).toBe(attempts.length);
      expect(capability.retries).toBe(attempts.length - 1);
      expect(capability.coverage).toEqual({
        expected: 1,
        complete: completeness === 'complete' ? 1 : 0,
        partial: completeness === 'partial' ? 1 : 0,
        missing: 0,
        completeness,
      });
    });
  }

  test('preserves mixed browser outcomes for one logical test in deterministic project order', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    inventory.playwright.push({ ...inventory.playwright[0], project: 'webkit' });
    inventory.playwright.reverse();
    const original = evidence.capabilities[0].results[0];
    evidence.scope = {
      source: 'playwright', mode: 'targeted', projects: ['webkit', 'firefox', 'chromium'],
      testIds: [original.testId],
    };
    evidence.capabilities[0].results.push(
      { ...structuredClone(original), project: 'webkit' },
      {
        ...structuredClone(original),
        project: 'firefox', outcome: 'failed', attempts: [attempt(0, 'failed')],
      },
    );
    const { executions } = requireAggregation([{ evidence, inventory }]);
    expect(executions[0].capabilities[0]).toMatchObject({
      coverage: { expected: 3, complete: 3, missing: 0, completeness: 'complete' },
      outcomes: { passed: 2, failed: 1 },
      selection: {
        logicalTests: [{
          testId: original.testId,
          executions: [
            { project: 'chromium', outcome: 'passed', verifiedIssueUrls: [] },
            { project: 'firefox', outcome: 'failed', verifiedIssueUrls: [] },
            { project: 'webkit', outcome: 'passed', verifiedIssueUrls: [] },
          ],
        }],
      },
    });
    evidence.capabilities[0].results.reverse();
    expect(requireAggregation([{ evidence, inventory }]).executions).toEqual(executions);
  });

  test('does not infer executions for projects absent from a logical test inventory', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    const original = evidence.capabilities[0].results[0];
    const file = 'tests/ui/auth.spec.ts';
    const titlePath = ['login succeeds'];
    const testId = createTestId(file, titlePath);
    inventory.playwright.push({ ...inventory.playwright[0], testId, file, titlePath });
    evidence.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium', 'firefox'] };
    evidence.executionStatus = 'interrupted';
    const derived = deriveExecutionCompleteness(evidence, inventory);
    if (!derived.valid) throw new Error('Invalid fixture inventory');
    const { executions } = requireAggregation([{ evidence: derived.evidence, inventory }]);
    expect(executions[0].capabilities[0]).toMatchObject({
      coverage: { expected: 3, complete: 1, missing: 2 },
      selection: {
        logicalTests: [
          {
            testId: original.testId,
            executions: [
              { project: 'chromium', outcome: 'passed', verifiedIssueUrls: [] },
              { project: 'firefox', outcome: null, verifiedIssueUrls: [] },
            ],
          },
          {
            testId,
            executions: [{ project: 'chromium', outcome: null, verifiedIssueUrls: [] }],
          },
        ],
      },
    });
  });

  test('preserves verified expected failure references without duplicating retries', () => {
    const evidence = createSemanticBrowserStackEvidence();
    const result = evidence.capabilities[0].results[0];
    result.outcome = 'expected-failure';
    result.attempts = [
      attempt(0, 'failed', 'failed', verifiedIssue),
      attempt(1, 'failed', 'failed', verifiedIssue),
    ];
    expect(summarise(evidence).capabilities[0]).toMatchObject({
      outcomes: { 'expected-failure': 1 },
      attempts: 2,
      retries: 1,
      selection: {
        logicalTests: [{
          executions: [{
            project: 'browserstack-chrome-windows',
            outcome: 'expected-failure',
            verifiedIssueUrls: [verifiedIssue.issueUrl],
          }],
        }],
      },
    });
  });

  test('does not present a later verified attempt as an accepted safeguard failure', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const result = evidence.capabilities[0].results[0];
    result.outcome = 'failed';
    result.attempts = [
      attempt(0, 'failed', 'failed', violatedIssue),
      attempt(1, 'failed', 'failed', verifiedIssue),
    ];
    expect(summarise(evidence).capabilities[0]).toMatchObject({
      outcomes: { failed: 1, 'expected-failure': 0 },
      selection: {
        logicalTests: [{
          executions: [{ project: 'chromium', outcome: 'failed', verifiedIssueUrls: [] }],
        }],
      },
    });
  });

  test('preserves each historical outcome independently through dashboard projection', () => {
    const older = createSemanticPlaywrightEvidence();
    const newer = structuredClone(older);
    newer.executionId = 'newer-failure';
    newer.startedAt = '2026-12-21T19:00:00Z';
    newer.finishedAt = '2026-12-21T19:01:00Z';
    newer.capabilities[0].results[0].outcome = 'failed';
    newer.capabilities[0].results[0].attempts = [attempt(0, 'failed')];
    const inventory = createSemanticInventory();
    const aggregation = requireAggregation([
      { evidence: older, inventory }, { evidence: newer, inventory },
    ]);
    const dashboard = buildDashboard(aggregation, '2026-12-21T20:00:00Z');
    const group = dashboard.capabilities.find(item => item.capabilityId === 'standalone-ui')?.groups[0];
    expect(group?.executions.map(entry => ({
      executionId: entry.executionId, result: entry.result,
    }))).toMatchObject([
      {
        executionId: newer.executionId,
        result: { selection: { logicalTests: [{
          executions: [{ project: 'chromium', outcome: 'failed', verifiedIssueUrls: [] }],
        }] } },
      },
      {
        executionId: older.executionId,
        result: { selection: { logicalTests: [{
          executions: [{ project: 'chromium', outcome: 'passed', verifiedIssueUrls: [] }],
        }] } },
      },
    ]);
  });

  test('individual functional projections do not expose mutable input references', () => {
    const evidence = createSemanticPlaywrightEvidence();
    const result = evidence.capabilities[0].results[0];
    result.outcome = 'expected-failure';
    result.attempts = [attempt(0, 'failed', 'failed', verifiedIssue)];
    const inventory = createSemanticInventory();
    const before = structuredClone({ evidence, inventory });
    const { executions } = requireAggregation([{ evidence, inventory }]);
    const capability = executions[0].capabilities[0];
    if (capability.kind !== 'functional') throw new Error('Expected functional summary');
    const test = capability.selection.logicalTests[0];
    if (!test.executions) throw new Error('Missing individual outcomes');
    test.executions[0].verifiedIssueUrls.push('https://example.test/issues/99');
    test.executions[0].outcome = 'failed';
    test.titlePath.push('changed');
    expect({ evidence, inventory }).toEqual(before);
  });

  test('retains missing capabilities within an interrupted full regression', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.scope = { source: 'playwright', mode: 'full' };
    evidence.executionStatus = 'interrupted';

    const summary = summarise(withDerivedCoverage(evidence));

    expect(summary.coverage).toEqual({
      expected: 3, complete: 1, partial: 0, missing: 2, completeness: 'partial',
    });
    expect(summary.capabilities).toEqual([
      expect.objectContaining({
        capabilityId: 'standalone-database',
        recordedResults: 0,
        attempts: 0,
        retries: 0,
        coverage: { expected: 1, complete: 0, partial: 0, missing: 1, completeness: 'missing' },
      }),
      expect.objectContaining({
        capabilityId: 'standalone-ui',
        recordedResults: 1,
        coverage: { expected: 2, complete: 1, partial: 0, missing: 1, completeness: 'partial' },
      }),
    ]);
  });

  test('represents failed-to-start functional evidence without fabricating results', () => {
    const evidence = createSemanticPlaywrightEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.capabilities = [];

    const summary = summarise(withDerivedCoverage(evidence));

    expect(summary).toMatchObject({
      executionStatus: 'failed-to-start',
      coverage: { expected: 1, missing: 1, completeness: 'missing' },
      capabilities: [{
        capabilityId: 'standalone-ui',
        recordedResults: 0,
        attempts: 0,
        retries: 0,
        outcomes: {
          passed: 0, failed: 0, flaky: 0, 'expected-failure': 0,
          'unexpected-pass': 0, skipped: 0, 'timed-out': 0, interrupted: 0,
        },
      }],
    });
  });

  test('retains different source executions of the same canonical functional test', () => {
    const browserstack = createSemanticBrowserStackEvidence();
    const playwright = createSemanticPlaywrightEvidence();
    const inventory = createSemanticInventory();
    const { executions, capabilities } = requireAggregation([
      { evidence: playwright, inventory },
      { evidence: browserstack, inventory },
    ]);

    expect(executions).toHaveLength(2);
    expect(executions.map(entry => entry.source).sort()).toEqual(['browserstack', 'playwright']);
    expect(executions.every(entry => entry.coverage.expected === 1)).toBe(true);
    // BrowserStack fixture finishes later than the Playwright fixture.
    expect(capabilities).toEqual([{
      capabilityId: 'standalone-ui',
      executionIds: [browserstack.executionId, playwright.executionId],
    }]);
  });

  test('keeps individual performance metrics and thresholds without averaging percentiles', () => {
    const first = createSemanticPerformanceEvidence();
    const second = createSemanticPerformanceEvidence();
    second.executionId = 'later-performance-execution';
    second.startedAt = '2026-12-21T19:00:00Z';
    second.finishedAt = '2026-12-21T19:01:15Z';

    const result = second.capabilities[0].results[0];
    if (!result.metrics) throw new Error('Expected workload metrics');
    result.metrics.responseTime.p95Ms = 40;
    result.thresholds[0].actualValue = 40;

    const inventory = createSemanticInventory();
    const { executions } = requireAggregation([
      { evidence: first, inventory }, { evidence: second, inventory },
    ]);

    expect(executions.map(entry => entry.executionId)).toEqual([second.executionId, first.executionId]);
    for (const [index, original] of [second, first].entries()) {
      expect(executions[index].capabilities).toEqual([{
        kind: 'performance',
        capabilityId: 'api-performance',
        coverage: { expected: 1, complete: 1, partial: 0, missing: 0, completeness: 'complete' },
        recordedResults: 1,
        outcomes: { passed: 1, failed: 0, 'not-assessed': 0 },
        scenarios: [{
          scenario: 'catalogue-browsing', result: original.capabilities[0].results[0],
        }],
      }]);
    }
  });

  test('distinguishes a recorded unassessed scenario from an absent scenario', () => {
    const evidence = createSemanticPerformanceEvidence();
    const original = evidence.capabilities[0].results[0];
    const result: PerformanceResult = {
      ...original,
      executionStatus: 'interrupted',
      outcome: 'not-assessed',
      thresholds: original.thresholds.map(({ metric, expression, unit }) => ({
        metric, expression, unit, outcome: 'not-assessed',
      })),
    };
    evidence.capabilities[0].results = [result];
    evidence.scope = { source: 'k6', mode: 'full' };
    evidence.executionStatus = 'interrupted';

    expect(summarise(withDerivedCoverage(evidence)).capabilities).toEqual([{
      kind: 'performance',
      capabilityId: 'api-performance',
      coverage: { expected: 2, complete: 0, partial: 1, missing: 1, completeness: 'partial' },
      recordedResults: 1,
      outcomes: { passed: 0, failed: 0, 'not-assessed': 1 },
      scenarios: [
        { scenario: 'catalogue-browsing', result },
        { scenario: 'product-details', result: null },
      ],
    }]);
  });

  test('retains a definitive failed threshold assessment as complete evidence', () => {
    const evidence = createSemanticPerformanceEvidence();
    const result = evidence.capabilities[0].results[0];
    if (!result.metrics) throw new Error('Expected workload metrics');
    result.metrics.requests.failedCount = 1;
    result.thresholds[2] = { ...result.thresholds[2], outcome: 'failed', actualValue: 1 / 590 };
    result.outcome = 'failed';

    expect(summarise(evidence).capabilities[0]).toMatchObject({
      outcomes: { passed: 0, failed: 1, 'not-assessed': 0 },
      coverage: { expected: 1, complete: 1, missing: 0, completeness: 'complete' },
    });
  });

  test('does not replace a complete full regression with a newer targeted run', () => {
    const older = createSemanticPlaywrightEvidence();
    older.scope = { source: 'playwright', mode: 'full' };
    const inventory = createSemanticInventory();
    const original = older.capabilities[0].results[0];
    const database = inventory.playwright.find(entry => entry.project === 'database');
    if (!database) throw new Error('Expected database inventory entry');

    older.capabilities[0].results.push({
      ...structuredClone(original),
      project: 'firefox',
    });
    older.capabilities.push({
      kind: 'functional',
      capabilityId: 'standalone-database',
      completeness: 'complete',
      results: [{
        ...structuredClone(original),
        project: database.project,
        testId: database.testId,
        file: database.file,
        titlePath: [...database.titlePath],
      }],
    });

    const newer = createSemanticPlaywrightEvidence();
    newer.executionId = 'targeted-newer';
    newer.startedAt = '2026-12-21T20:00:00Z';
    newer.finishedAt = '2026-12-21T20:01:00Z';
    const { executions, capabilities } = requireAggregation([
      { evidence: older, inventory },
      { evidence: newer, inventory },
    ]);
    expect(executions.map(entry => entry.scope.mode)).toEqual(['targeted', 'full']);
    expect(executions.map(entry => entry.coverage)).toEqual([
      { expected: 1, complete: 1, partial: 0, missing: 0, completeness: 'complete' },
      { expected: 3, complete: 3, partial: 0, missing: 0, completeness: 'complete' },
    ]);
    expect(capabilities).toEqual([
      { capabilityId: 'standalone-database', executionIds: [older.executionId] },
      { capabilityId: 'standalone-ui', executionIds: [newer.executionId, older.executionId] },
    ]);
  });

  test('indexes a mixed Playwright, BrowserStack and k6 history without combining assessments', () => {
    const playwright = createSemanticPlaywrightEvidence();
    const browserstack = createSemanticBrowserStackEvidence();
    const performance = createSemanticPerformanceEvidence();
    const inventory = createSemanticInventory();
    const result = requireAggregation(
      [performance, playwright, browserstack].map(evidence => ({ evidence, inventory })),
    );
    expect(result.executions.map(entry => entry.source)).toEqual(['browserstack', 'playwright', 'k6']);
    expect(result.capabilities).toEqual([
      { capabilityId: 'api-performance', executionIds: [performance.executionId] },
      { capabilityId: 'standalone-ui', executionIds: [browserstack.executionId, playwright.executionId] },
    ]);
    expect(result.executions.map(entry => entry.coverage.expected)).toEqual([1, 1, 1]);
  });

  test('preserves different framework and application revisions and validates against each matching inventory', () => {
    const first = createSemanticPlaywrightEvidence();
    const second = createSemanticPlaywrightEvidence();
    second.executionId = 'different-revision';
    second.provenance.framework.commitSha = 'c'.repeat(40);
    second.provenance.application.commitSha = 'd'.repeat(40);

    const firstInventory = createSemanticInventory();
    const secondInventory: ExpectedExecutionInventory = {
      ...createSemanticInventory(), framework: { ...second.provenance.framework },
    };
    const { executions } = requireAggregation([
      { evidence: first, inventory: firstInventory },
      { evidence: second, inventory: secondInventory },
    ]);

    expect(executions.find(entry => entry.executionId === first.executionId)?.provenance).toEqual(first.provenance);
    expect(executions.find(entry => entry.executionId === second.executionId)?.provenance).toEqual(second.provenance);
  });

  test('orders equal finish times deterministically by execution identity', () => {
    const first = createSemanticPlaywrightEvidence();
    const second = createSemanticPlaywrightEvidence();
    first.executionId = 'a-execution';
    second.executionId = 'z-execution';
    const inventory = createSemanticInventory();
    const inputs = [{ evidence: first, inventory }, { evidence: second, inventory }];

    const ordered = requireAggregation(inputs);
    expect(ordered.executions.map(entry => entry.executionId)).toEqual(['a-execution', 'z-execution']);
    expect(requireAggregation([...inputs].reverse())).toEqual(ordered);
  });

  test('orders distinct sub-millisecond finish times chronologically', () => {
    const first = createSemanticPlaywrightEvidence();
    const second = createSemanticPlaywrightEvidence();
    first.executionId = 'a-older';
    second.executionId = 'z-newer';
    first.finishedAt = '2026-12-21T18:02:00.0001Z';
    second.finishedAt = '2026-12-21T18:02:00.0002Z';

    const inventory = createSemanticInventory();
    const { executions } = requireAggregation([
      { evidence: first, inventory }, { evidence: second, inventory },
    ]);
    expect(executions.map(entry => entry.executionId)).toEqual([second.executionId, first.executionId]);
  });

  test('does not mutate inputs or expose mutable evidence references', () => {
    const evidence = createSemanticPerformanceEvidence();
    const inventory = createSemanticInventory();
    const before = structuredClone({ evidence, inventory });
    const { executions } = requireAggregation([{ evidence, inventory }]);
    expect({ evidence, inventory }).toEqual(before);

    const execution = executions[0];
    execution.provenance.framework.commitSha = 'c'.repeat(40);
    if (execution.source !== 'k6') throw new Error('Expected k6 summary');
    if (execution.scope.mode !== 'targeted') throw new Error('Expected targeted scope');
    execution.scope.scenarios.push('product-details');
    execution.capabilities[0].scenarios[0].result?.thresholds.pop();
    expect({ evidence, inventory }).toEqual(before);
  });

  test('rejects malformed evidence without returning partial aggregation', () => {
    const result = aggregate([createSemanticPlaywrightEvidence(), {}]);
    expect(result).toMatchObject({
      valid: false,
      error: { code: 'INVALID_EXECUTION_EVIDENCE', inputIndex: 1, validation: { stage: 'schema' } },
    });
    expect(result).not.toHaveProperty('aggregation');
  });

  test('rejects semantically inconsistent evidence without returning partial aggregation', () => {
    const invalid = createSemanticPlaywrightEvidence();
    invalid.capabilities[0].results[0].outcome = 'failed';
    const result = aggregate([createSemanticBrowserStackEvidence(), invalid]);

    expect(result).toMatchObject({
      valid: false,
      error: { code: 'INVALID_EXECUTION_EVIDENCE', inputIndex: 1, validation: { stage: 'semantic', phase: 'outcomes' } },
    });
    expect(result).not.toHaveProperty('aggregation');
  });

  test('rejects historical evidence paired with a different revision inventory', () => {
    const inventory = createSemanticInventory();
    inventory.framework.commitSha = 'c'.repeat(40);
    expect(aggregate([createSemanticPlaywrightEvidence()], inventory)).toMatchObject({
      valid: false,
      error: { code: 'INVALID_EXECUTION_EVIDENCE', validation: {
        stage: 'semantic', phase: 'execution',
        errors: expect.arrayContaining([expect.objectContaining({ code: 'FRAMEWORK_REVISION_MISMATCH' })]),
      } },
    });
  });

  test('rejects duplicate execution identities rather than silently merging or overwriting', () => {
    const first = createSemanticPlaywrightEvidence();
    const duplicate = createSemanticBrowserStackEvidence();
    duplicate.executionId = first.executionId;
    expect(aggregate([first, duplicate])).toEqual({
      valid: false,
      error: {
        code: 'DUPLICATE_EXECUTION_ID',
        inputIndex: 1,
        firstInputIndex: 0,
        executionId: first.executionId,
      },
    });
  });
});
