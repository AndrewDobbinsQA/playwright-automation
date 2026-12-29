import { expect, test } from '@playwright/test';

import type { AggregationInput } from '../../../evidence/aggregation/types';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { createTestId } from '../../../evidence/inventory/test-identity';
import type { ExpectedExecutionInventory } from '../../../evidence/inventory/types';
import { buildTrendIndex } from '../../../evidence/trends/build-trend-index';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import {
  createSemanticBrowserStackEvidence, createSemanticInventory,
  createSemanticPerformanceEvidence, createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';
import { fixture } from './fixtures/full-regression';

function input(evidence: ExecutionEvidence, inventory = createSemanticInventory()): AggregationInput {
  return { evidence, inventory };
}

function index(inputs: readonly AggregationInput[]) {
  const result = buildTrendIndex(inputs);
  expect(result.valid).toBe(true);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  return result.index;
}

function derived<T extends ExecutionEvidence>(evidence: T, inventory: ExpectedExecutionInventory): T {
  const result = deriveExecutionCompleteness(evidence, inventory);
  if (!result.valid) throw new Error(JSON.stringify(result.errors));
  return result.evidence;
}

test.describe('Historical trend comparison index', () => {
  test('creates an explicit empty versioned index without observations', () => {
    expect(index([])).toEqual({ trendIndexVersion: 1, groups: [] });
  });

  test('groups matching scope and inventory across revisions and preserves chronological provenance', () => {
    const older = createSemanticPlaywrightEvidence();
    const newer = structuredClone(older);
    newer.executionId = 'newer';
    newer.finishedAt = '2026-12-21T18:03:00Z';
    newer.provenance.framework.commitSha = 'c'.repeat(40);
    newer.provenance.application = { commitSha: 'd'.repeat(40), workingTreeState: 'dirty' };
    const newerInventory = createSemanticInventory();
    newerInventory.framework = structuredClone(newer.provenance.framework);
    newerInventory.playwright.reverse();
    const entries = [input(newer, newerInventory), input(older)];
    const original = structuredClone(entries);

    const result = index(entries);
    expect(result).toEqual(index([...entries].reverse()));
    expect(entries).toEqual(original);
    expect(result.groups).toHaveLength(1);
    const group = result.groups[0];
    expect(group.selectedExecutions).toBe(1);
    expect(group.completeObservations).toBe(2);
    expect(group.observations.map(x => x.executionId)).toEqual([older.executionId, newer.executionId]);
    expect(group.observations[1].provenance).toEqual(newer.provenance);
    group.observations[1].provenance.application.workingTreeState = 'clean';
    expect(entries).toEqual(original);
  });

  test('keeps local and CI observations separate but identifies equivalent comparison configuration', () => {
    const local = createSemanticPlaywrightEvidence();
    const ci = structuredClone(local);
    ci.executionId = 'ci';
    ci.provenance = {
      ...ci.provenance, origin: 'github-actions', workflow: 'Playwright Tests',
      runId: '1234', runAttempt: 1, ref: 'refs/heads/main', eventName: 'push',
    };
    const groups = index([input(local), input(ci)]).groups;
    expect(groups).toHaveLength(2);
    expect(new Set(groups.map(g => g.groupId)).size).toBe(2);
    expect(new Set(groups.map(g => g.comparisonId)).size).toBe(1);
    expect(groups.map(g => g.origin).sort()).toEqual(['github-actions', 'local']);
    expect(groups.every(g => g.completeObservations === 1)).toBe(true);
  });

  test('normalises project selection order without combining different scope modes', () => {
    const inventory = createSemanticInventory();
    const targeted = createSemanticPlaywrightEvidence();
    targeted.executionStatus = 'interrupted';
    targeted.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium', 'firefox'] };
    const reversed = structuredClone(targeted);
    reversed.executionId = 'reversed';
    reversed.scope = { source: 'playwright', mode: 'targeted', projects: ['firefox', 'chromium'] };
    const full = structuredClone(targeted);
    full.executionId = 'full';
    full.scope = { source: 'playwright', mode: 'full' };
    const groups = index([targeted, reversed, full].map(e => input(derived(e, inventory), inventory))).groups;
    const ui = groups.filter(g => g.capabilityId === 'standalone-ui');
    expect(ui).toHaveLength(2);
    expect(ui.find(g => g.scope.mode === 'targeted')?.observations).toHaveLength(2);
    expect(ui.find(g => g.scope.mode === 'full')?.observations).toHaveLength(1);
    expect(groups.find(g => g.capabilityId === 'standalone-database')?.observations[0].capabilityCoverage.completeness).toBe('missing');
  });

  test('separates equal-size selections when a canonical functional identity changes', () => {
    const before = createSemanticPlaywrightEvidence();
    before.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'] };
    const after = structuredClone(before);
    after.executionId = 'changed-test';
    const inventory = createSemanticInventory();
    const oldId = after.capabilities[0].results[0].testId;
    const result = after.capabilities[0].results[0];
    result.titlePath = ['Replacement homepage test'];
    result.testId = createTestId(result.file, result.titlePath);
    for (const entry of [...inventory.playwright, ...inventory.browserstack]) {
      if (entry.testId !== oldId) continue;
      entry.testId = result.testId;
      entry.titlePath = [...result.titlePath];
    }
    const groups = index([input(before), input(after, inventory)]).groups;
    expect(groups).toHaveLength(2);
    expect(groups.every(g => g.selectedExecutions === 1)).toBe(true);
    expect(new Set(groups.map(g => g.comparisonId)).size).toBe(2);
  });

  test('derives missing selection size from each independently supplied inventory', () => {
    const first = createSemanticPlaywrightEvidence();
    first.scope = { source: 'playwright', mode: 'full' };
    first.executionStatus = 'interrupted';
    const second = structuredClone(first);
    second.executionId = 'fewer-projects';
    const before = createSemanticInventory();
    const after = createSemanticInventory();
    after.playwright = after.playwright.filter(entry => entry.project !== 'firefox');
    const groups = index([input(derived(first, before), before), input(derived(second, after), after)]).groups;
    const ui = groups.filter(g => g.capabilityId === 'standalone-ui');
    expect(ui.map(g => g.selectedExecutions).sort()).toEqual([1, 2]);
    expect(ui.every(g => g.observations.length === 1)).toBe(true);
    // An unaffected capability retains a single group while preserving gaps.
    const database = groups.filter(g => g.capabilityId === 'standalone-database');
    expect(database).toHaveLength(1);
    expect(database[0].observations).toHaveLength(2);
    expect(database[0].completeObservations).toBe(0);
  });

  test('does not merge targeted cloud browser projects or cloud and Playwright evidence', () => {
    const chrome = createSemanticBrowserStackEvidence();
    const edge = structuredClone(chrome);
    edge.executionId = 'edge';
    edge.scope = { ...edge.scope, project: 'browserstack-edge-windows' };
    edge.capabilities[0].results[0].project = 'browserstack-edge-windows';
    const groups = index([input(chrome), input(edge), input(createSemanticPlaywrightEvidence())]).groups;
    expect(groups).toHaveLength(3);
    expect(groups.filter(g => g.scope.source === 'browserstack')).toHaveLength(2);
  });

  test('groups performance configuration despite order-only differences', () => {
    const first = createSemanticPerformanceEvidence();
    const second = structuredClone(first);
    second.executionId = 'reordered';
    const inventory = createSemanticInventory();
    inventory.performance.reverse();
    inventory.performance.forEach(entry => {
      entry.thresholds.reverse();
      entry.checks.reverse();
    });
    const groups = index([input(first), input(second, inventory)]).groups;
    expect(groups).toHaveLength(1);
    expect(groups[0].completeObservations).toBe(2);
  });

  for (const dimension of ['workload', 'threshold', 'check'] as const) {
    test(`separates performance runs when recorded ${dimension} requirements change`, () => {
      const first = createSemanticPerformanceEvidence();
      const second = structuredClone(first);
      second.executionId = dimension;
      const inventory = createSemanticInventory();
      const expected = inventory.performance.find(e => e.scenario === 'catalogue-browsing')!;
      const observed = second.capabilities[0].results[0];
      if (dimension === 'workload') {
        expected.workload.thinkTimeMs = 500;
        observed.workload.thinkTimeMs = 500;
      } else if (dimension === 'threshold') {
        expected.thresholds[0].expression = 'p(95)<120';
        observed.thresholds[0].expression = 'p(95)<120';
      } else {
        expected.checks[0] = 'status is successful';
        observed.metrics!.checks[0].name = 'status is successful';
      }

      const groups = index([input(first), input(second, inventory)]).groups;
      expect(groups).toHaveLength(2);
      expect(new Set(groups.map(g => g.comparisonId)).size).toBe(2);
      expect(groups.every(g => g.completeObservations === 1)).toBe(true);
    });
  }

  test('keeps complete failures as observations while retaining missing and partial attempts as gaps', () => {
    const inventory = createSemanticInventory();
    const failed = createSemanticPlaywrightEvidence();
    failed.capabilities[0].results[0].attempts[0].status = 'failed';
    failed.capabilities[0].results[0].outcome = 'failed';
    const missing = structuredClone(failed);
    missing.executionId = 'missing';
    missing.finishedAt = '2026-12-21T18:03:00Z';
    missing.executionStatus = 'failed-to-start';
    missing.capabilities = [];
    const partial = structuredClone(failed);
    partial.executionId = 'partial';
    partial.finishedAt = '2026-12-21T18:04:00Z';
    partial.capabilities[0].results[0].attempts[0].status = 'skipped';
    partial.capabilities[0].results[0].outcome = 'skipped';
    const group = index([failed, missing, partial].map(e => input(derived(e, inventory), inventory))).groups[0];
    expect(group.completeObservations).toBe(1);
    expect(group.observations.map(o => o.eligibleForTrend)).toEqual([true, false, false]);
    expect(group.observations.map(o => o.capabilityCoverage.completeness)).toEqual(['complete', 'missing', 'partial']);
  });

  test('retains correlated component execution identities without counting a manifest as a second execution', () => {
    const regression = fixture();
    const groups = index([
      input(regression.playwright, regression.plan.inventory),
      input(regression.performance, regression.plan.inventory),
    ]).groups;
    expect(groups).toHaveLength(6);
    expect(groups.every(g => g.observations.length === 1)).toBe(true);
    expect(groups.every(g => g.observations[0].regressionId === regression.plan.regressionId)).toBe(true);
    expect(groups.find(g => g.capabilityId === 'api-performance')?.observations[0].executionId)
      .toBe(regression.plan.components.k6.executionId);
  });

  test('rejects duplicate execution identities and invalid evidence rather than projecting a partial batch', () => {
    const valid = input(createSemanticPlaywrightEvidence());
    expect(buildTrendIndex([valid, valid])).toMatchObject({
      valid: false, error: { code: 'DUPLICATE_EXECUTION_ID' },
    });
    const invalid = createSemanticPlaywrightEvidence();
    invalid.executionId = 'invalid';
    invalid.provenance.framework.commitSha = 'c'.repeat(40);
    expect(buildTrendIndex([valid, input(invalid)])).toMatchObject({
      valid: false, error: { code: 'INVALID_EXECUTION_EVIDENCE', inputIndex: 1 },
    });
  });

  test('rejects unavailable comparison metadata even for a run with no recorded results', () => {
    const evidence = createSemanticPerformanceEvidence();
    evidence.executionStatus = 'failed-to-start';
    evidence.capabilities = [];
    evidence.completeness = 'missing';
    const inventory = createSemanticInventory();
    inventory.performance[0].thresholds = [];
    expect(buildTrendIndex([input(evidence, inventory)])).toMatchObject({
      valid: false, error: { code: 'INVALID_TREND_REFERENCE_INVENTORY', inputIndex: 0 },
    });
  });
});
