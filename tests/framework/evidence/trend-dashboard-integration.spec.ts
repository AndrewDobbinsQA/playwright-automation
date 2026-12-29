import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { buildDashboard } from '../../../evidence/dashboard/build-dashboard';
import { buildTrendDashboard } from '../../../evidence/dashboard/build-trend-dashboard';
import { projectDashboardPreview } from '../../../evidence/dashboard/project-dashboard-preview';
import { ingestExecutionEvidence } from '../../../evidence/ingestion/ingest-evidence';
import { preparePublication } from '../../../evidence/publication/prepare-publication';
import { projectCombinedPublicationHistory } from '../../../evidence/publication/project-combined-history';
import { prepareHistoryRecord, projectPublicationHistory } from '../../../evidence/publication/publication-history';
import {
  appendIndependentToCombinedHistory, appendRegressionPublicationHistory, prepareRegressionHistoryRecord,
} from '../../../evidence/publication/regression-publication-history';
import { createFullRegressionManifest } from '../../../evidence/regression/validate-regression';
import { buildTrendIndex } from '../../../evidence/trends/build-trend-index';
import { FINISH, fixture } from './fixtures/full-regression';
import { createSemanticInventory, createSemanticPlaywrightEvidence } from './fixtures/semantic-evidence';

const repositoryId = '1466991328';
const generatedAt = '2026-12-28T12:00:00.000Z';
const approval = { kind: 'local', explicitlyApproved: true } as const;

let root: string;
let captures: string;
let history: string;

test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'trend-dashboard-'));
  captures = join(root, 'captures');
  history = join(root, 'history');
  mkdirSync(join(history, 'records'), { recursive: true });
  mkdirSync(captures);
});
test.afterEach(() => rmSync(root, { recursive: true, force: true }));

function captureIndependent() {
  const evidence = createSemanticPlaywrightEvidence();
  const inventory = createSemanticInventory();
  const stored = writeExecutionEvidence(evidence, inventory, captures);
  if (!stored.written) throw new Error('Cannot create capture fixture');
  return { evidence, inventory, stored };
}

function admitIndependent() {
  const data = captureIndependent();
  const result = prepareHistoryRecord(captures, data.evidence.executionId, data.inventory,
    approval, repositoryId, generatedAt);
  if (!result.valid) throw new Error(result.code);
  expect(appendIndependentToCombinedHistory(history, result.record, repositoryId).valid).toBe(true);
  return data;
}

function captureCoordinated(sources: ('playwright' | 'k6')[] = ['playwright', 'k6'], dirty = false) {
  const data = fixture();
  if (dirty) {
    data.plan.provenance.framework.workingTreeState = 'dirty';
    data.plan.inventory.framework.workingTreeState = 'dirty';
    data.playwright.provenance.framework.workingTreeState = 'dirty';
    data.performance.provenance.framework.workingTreeState = 'dirty';
  }
  const manifest = createFullRegressionManifest(data.plan, sources.length === 2 ? 'completed' : 'interrupted', FINISH);
  writeExclusiveJson(join(captures, 'regressions'), data.plan.regressionId, manifest);
  writeExclusiveJson(join(captures, 'regressions', 'plans'), data.plan.regressionId, data.plan);
  for (const source of sources) {
    const evidence = source === 'playwright' ? data.playwright : data.performance;
    expect(writeExecutionEvidence(evidence, data.plan.inventory, captures).written).toBe(true);
  }
  return data;
}

function admitCoordinated(sources: ('playwright' | 'k6')[] = ['playwright', 'k6']) {
  const data = captureCoordinated(sources);
  const prepared = prepareRegressionHistoryRecord(captures, data.plan.regressionId, data.plan.inventory,
    approval, repositoryId, generatedAt);
  if (!prepared.valid) throw new Error(prepared.code);
  expect(appendRegressionPublicationHistory(history, prepared.record, repositoryId).valid).toBe(true);
  return data;
}

test('extends the dashboard additively without changing existing result groups or mode', () => {
  const evidence = createSemanticPlaywrightEvidence();
  const indexed = buildTrendIndex([{ evidence, inventory: createSemanticInventory() }]);
  if (!indexed.valid) throw new Error(JSON.stringify(indexed.error));
  const base = buildDashboard(indexed.aggregation, generatedAt);
  const { trends, ...rest } = buildTrendDashboard(indexed, generatedAt);
  expect(rest).toEqual(base);
  expect(base).not.toHaveProperty('trends');
  expect(trends).toMatchObject({
    trendProjectionVersion: 1,
    functional: [{ observations: [{ executionId: evidence.executionId }] }],
    performance: [], fullRegressions: [],
  });
});

test('continues to preview explicit selected captures with the shared comparison index', () => {
  const { evidence, stored } = captureIndependent();
  const unrelated = createSemanticPlaywrightEvidence();
  unrelated.executionId = 'not-selected';
  expect(writeExecutionEvidence(unrelated, createSemanticInventory(), captures).written).toBe(true);
  const before = readFileSync(stored.file);
  const ingested = ingestExecutionEvidence(captures, [evidence.executionId], { mode: 'local-preview' });
  if (!ingested.valid) throw new Error(JSON.stringify(ingested.error));
  const result = projectDashboardPreview(captures, [evidence.executionId], generatedAt);
  expect(result).toEqual({ valid: true, dashboard: buildTrendDashboard(ingested, generatedAt) });
  expect(JSON.stringify(result)).not.toContain('not-selected');
  expect(readFileSync(stored.file)).toEqual(before);
});

test('does not infer coordinated manifests from selected component captures', () => {
  const data = captureCoordinated();
  const result = projectDashboardPreview(captures, [data.playwright.executionId, data.performance.executionId], generatedAt);
  expect(result).toMatchObject({
    valid: true, dashboard: { mode: 'local-preview', trends: {
      fullRegressions: [],
      performance: [{ observations: [{ regressionId: data.plan.regressionId, executionId: data.performance.executionId }] }],
    } },
  });
  if (!result.valid) return;
  expect(result.dashboard).not.toHaveProperty('fullRegressions');
  expect(result.dashboard.trends?.functional).toHaveLength(5);
});

test('projects empty validated history without inventing trends or execution results', () => {
  const result = projectCombinedPublicationHistory(history, repositoryId, generatedAt);
  expect(result).toMatchObject({
    valid: true, dashboard: { mode: 'published', fullRegressions: [], trends: {
      trendProjectionVersion: 1, functional: [], performance: [], fullRegressions: [],
    } },
  });
  expect(readdirSync(history)).toEqual(['records']);
});

test('uses the same projected evidence for published history and a read-only history preview', () => {
  const independent = admitIndependent();
  const complete = admitCoordinated();
  const incomplete = admitCoordinated(['playwright']);
  const filenames = ['records/' + independent.evidence.executionId + '.json',
    'regressions/' + complete.plan.regressionId + '.json',
    'regressions/' + incomplete.plan.regressionId + '.json'];
  const originals = filenames.map(file => readFileSync(join(history, file)));
  const published = projectCombinedPublicationHistory(history, repositoryId, generatedAt);
  if (!published.valid) throw new Error(published.code);
  const preview = projectDashboardPreview(captures, ['--history', history, repositoryId], generatedAt);
  expect(preview).toEqual({ valid: true, dashboard: { ...published.dashboard, mode: 'local-preview' } });
  expect(published.dashboard.fullRegressions?.[0].regressions).toHaveLength(2);
  const trends = published.dashboard.trends!;
  expect(trends.fullRegressions[0].completeObservations).toBe(1);
  expect(trends.fullRegressions[0].observations.find(point => point.regressionId === incomplete.plan.regressionId))
    .toMatchObject({ eligibleForTrend: false, performance: {
      executionId: incomplete.plan.components.k6.executionId, trendOutcomes: null, recordedOutcomes: null,
    } });
  expect(trends.performance[0].observations).toHaveLength(1);
  expect(trends.performance[0].observations[0].executionId).toBe(complete.performance.executionId);
  expect(filenames.map(file => readFileSync(join(history, file)))).toEqual(originals);
  const json = JSON.stringify(trends);
  for (const privateField of ['referenceInventory', 'inventorySha256', 'downloadedDigest', 'authority', 'titlePath', 'responseTimeSeries']) {
    expect(json).not.toContain('"' + privateField + '"');
  }
});

test('applies the same independent trend projection to trusted legacy publication APIs', () => {
  const { evidence, inventory } = admitIndependent();
  const prepared = preparePublication(captures, [{ executionId: evidence.executionId, authority: approval }],
    new Map([[evidence.executionId, inventory]]), repositoryId, generatedAt);
  const published = projectPublicationHistory(join(history, 'records'), repositoryId, generatedAt);
  expect(prepared.prepared).toBe(true);
  expect(published.valid).toBe(true);
  if (!prepared.prepared || !published.valid) return;
  expect(prepared.dashboard.trends).toEqual(published.dashboard.trends);
  expect(published.dashboard.trends?.functional[0].observations[0].executionId).toBe(evidence.executionId);
  const denied = preparePublication(captures, [{ executionId: evidence.executionId, authority: null }],
    new Map([[evidence.executionId, inventory]]), repositoryId, generatedAt);
  expect(denied.prepared).toBe(false);
  expect(denied).not.toHaveProperty('dashboard');
});

test('rejects invalid history-mode selections without falling back to selected captures', () => {
  for (const args of [['--history'], ['--history', history, ''], ['--history', history, '0'],
    ['--history', history, '123\n'], ['--history', history, repositoryId, 'extra']]) {
    expect(projectDashboardPreview(captures, args, generatedAt))
      .toEqual({ valid: false, error: { code: 'INVALID_SELECTION' } });
  }
});

test('rejects a corrupt admitted history for both private preview and publication', () => {
  const data = admitIndependent();
  writeFileSync(join(history, 'records', data.evidence.executionId + '.json'), '{}');
  const published = projectCombinedPublicationHistory(history, repositoryId, generatedAt);
  expect(published).toMatchObject({ valid: false });
  expect(published).not.toHaveProperty('dashboard');
  const preview = projectDashboardPreview(captures, ['--history', history, repositoryId], generatedAt);
  expect(preview).toMatchObject({ valid: false });
  expect(preview).not.toHaveProperty('dashboard');
});

test('rejects selected capture evidence missing its companion without returning trend data', () => {
  const data = captureIndependent();
  rmSync(data.stored.inventoryFile);
  const result = projectDashboardPreview(captures, [data.evidence.executionId], generatedAt);
  expect(result).toMatchObject({ valid: false, error: { code: 'ASSOCIATION_REJECTED' } });
  expect(result).not.toHaveProperty('dashboard');
});

function previewOverlay(...args: string[]) {
  return projectDashboardPreview(captures, ['--history', history, repositoryId, ...args], generatedAt);
}

test('combines admitted history with explicit independent and coordinated local captures without admission', () => {
  const admitted = admitIndependent();
  const originalRegression = admitCoordinated();
  const extra = createSemanticPlaywrightEvidence();
  extra.executionId = 'unpublished-local-execution';
  extra.provenance.framework.workingTreeState = 'dirty';
  const inventory = createSemanticInventory();
  inventory.framework.workingTreeState = 'dirty';
  expect(writeExecutionEvidence(extra, inventory, captures).written).toBe(true);
  const freshRegression = captureCoordinated(['playwright', 'k6'], true);
  const ignored = captureCoordinated();
  const before = projectCombinedPublicationHistory(history, repositoryId, generatedAt);
  const result = previewOverlay('--execution', extra.executionId, '--regression', freshRegression.plan.regressionId);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  expect(result.dashboard.mode).toBe('local-preview');
  const trends = result.dashboard.trends!;
  const target = trends.functional.find(group => group.observations.some(point => point.executionId === extra.executionId))!;
  expect(target.completeObservations).toBe(2);
  expect(target.observations.map(point => point.executionId)).toEqual(expect.arrayContaining([admitted.evidence.executionId, extra.executionId]));
  expect(trends.fullRegressions[0].completeObservations).toBe(2);
  expect(trends.fullRegressions[0].observations.map(point => point.regressionId))
    .toEqual(expect.arrayContaining([originalRegression.plan.regressionId, freshRegression.plan.regressionId]));
  expect(result.dashboard.fullRegressions?.[0].regressions).toHaveLength(2);
  expect(JSON.stringify(result)).not.toContain(ignored.plan.regressionId);
  expect(trends.performance[0].completeObservations).toBe(2);
  expect(readdirSync(join(history, 'records'))).toEqual([admitted.evidence.executionId + '.json']);
  expect(readdirSync(join(history, 'regressions'))).toEqual([originalRegression.plan.regressionId + '.json']);
  expect(projectCombinedPublicationHistory(history, repositoryId, generatedAt)).toEqual(before);
});

test('keeps an explicitly selected incomplete coordinated observation as an evidence gap', () => {
  const old = admitCoordinated();
  const fresh = captureCoordinated(['playwright']);
  const result = previewOverlay('--regression', fresh.plan.regressionId);
  if (!result.valid) throw new Error(JSON.stringify(result.error));
  const group = result.dashboard.trends!.fullRegressions[0];
  expect(group.completeObservations).toBe(1);
  expect(group.observations).toHaveLength(2);
  expect(group.observations.find(point => point.regressionId === fresh.plan.regressionId))
    .toMatchObject({ eligibleForTrend: false, performance: {
      executionId: fresh.plan.components.k6.executionId, trendOutcomes: null,
    } });
  expect(group.observations.find(point => point.regressionId === old.plan.regressionId)?.eligibleForTrend).toBe(true);
});

test('rejects malformed, unsafe and duplicate overlay selectors', () => {
  for (const args of [['--execution'], ['--regression', '../bad'], ['--other', 'id'],
    ['--execution', 'id', '--regression', 'id'], ['--regression', 'id', '--regression', 'id']]) {
    expect(previewOverlay(...args)).toEqual({ valid: false, error: { code: 'INVALID_SELECTION' } });
  }
});

test('rejects overlays that collide with admitted execution or regression identities', () => {
  const independent = admitIndependent();
  const coordinated = admitCoordinated(['playwright']);
  for (const args of [
    ['--execution', independent.evidence.executionId], ['--regression', coordinated.plan.regressionId],
    ['--execution', coordinated.plan.components.k6.executionId],
  ]) {
    expect(previewOverlay(...args)).toMatchObject({ valid: false, error: { code: 'EXECUTION_CONFLICT' } });
  }
});

test('requires coordinated captures to be selected as a manifest rather than an independent component', () => {
  const fresh = captureCoordinated();
  expect(previewOverlay('--execution', fresh.playwright.executionId))
    .toMatchObject({ valid: false, error: { code: 'INVALID_RECORD' } });
  expect(previewOverlay('--regression', fresh.plan.regressionId, '--execution', fresh.playwright.executionId))
    .toMatchObject({ valid: false, error: { code: 'EXECUTION_CONFLICT' } });
});

test('rejects selected regression without the original reservation', () => {
  const data = captureCoordinated();
  rmSync(join(captures, 'regressions', 'plans', data.plan.regressionId + '.json'));
  expect(previewOverlay('--regression', data.plan.regressionId))
    .toMatchObject({ valid: false, error: { code: 'ARTIFACT_REJECTED' } });
});

test('rejects overlay capture without its inventory and corrupt admitted history', () => {
  const admitted = admitIndependent();
  const fresh = captureCoordinated();
  rmSync(join(captures, 'inventories', fresh.playwright.executionId + '.json'));
  expect(previewOverlay('--regression', fresh.plan.regressionId))
    .toMatchObject({ valid: false, error: { code: 'ARTIFACT_REJECTED' } });
  writeFileSync(join(history, 'records', admitted.evidence.executionId + '.json'), '{}');
  expect(previewOverlay('--regression', fresh.plan.regressionId))
    .toMatchObject({ valid: false, error: { code: 'INVALID_RECORD' } });
});

test('rejects unadmitted CI captures as local overlay observations', () => {
  const evidence = createSemanticPlaywrightEvidence();
  evidence.provenance = {
    origin: 'github-actions', framework: evidence.provenance.framework, application: evidence.provenance.application,
    workflow: 'Playwright Tests', runId: '12345678', runAttempt: 1, ref: 'refs/heads/main', eventName: 'push',
  };
  expect(writeExecutionEvidence(evidence, createSemanticInventory(), captures).written).toBe(true);
  expect(previewOverlay('--execution', evidence.executionId))
    .toMatchObject({ valid: false, error: { code: 'INVALID_RECORD' } });
});
