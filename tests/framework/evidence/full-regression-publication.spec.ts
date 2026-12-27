import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { aggregateExecutionEvidence } from '../../../evidence/aggregation/aggregate-evidence';
import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { appendPublicationHistory, prepareHistoryRecord } from '../../../evidence/publication/publication-history';
import { preparePublication } from '../../../evidence/publication/prepare-publication';
import {
  checkFullRegressionPublicationEligibility, checkPublicationEligibility,
  FULL_REGRESSION_CI_PUBLICATION_WORKFLOW, type CiPublicationAuthority,
} from '../../../evidence/publication/publication-policy';
import {
  appendRegressionPublicationHistory, combinedAggregationInputs, prepareRegressionHistoryRecord,
  readCombinedPublicationHistory, type RegressionPublicationRecord,
} from '../../../evidence/publication/regression-publication-history';
import { createFullRegressionManifest } from '../../../evidence/regression/validate-regression';
import { ciProvenance, FINISH, fixture, localProvenance } from './fixtures/full-regression';

const repositoryId = '1466991328';
const admittedAt = '2026-12-27T11:00:00.000Z';
const later = '2026-12-27T12:00:00.000Z';
const local = { kind: 'local', explicitlyApproved: true } as const;
const workflow = FULL_REGRESSION_CI_PUBLICATION_WORKFLOW;

type Fixture = ReturnType<typeof fixture>;

function authority(data: Fixture): CiPublicationAuthority {
  const p = data.plan.provenance;
  if (p.origin !== 'github-actions') throw new Error('Expected CI fixture');
  const digest = `sha256:${'d'.repeat(64)}`;
  return {
    kind: 'ci',
    run: {
      id: p.runId, attempt: p.runAttempt, repositoryId, headRepositoryId: repositoryId,
      headBranch: 'main', headSha: p.framework.commitSha!,
      workflowName: workflow.name, workflowPath: workflow.path, event: workflow.event,
      status: 'completed', conclusion: 'success',
    },
    artifact: {
      id: '56789', name: `${workflow.artifactPrefix}-${p.runId}-${p.runAttempt}`,
      runId: p.runId, repositoryId, headRepositoryId: repositoryId, headBranch: 'main',
      headSha: p.framework.commitSha!, expired: false, digest, downloadedDigest: digest,
    },
  };
}

let root: string;
let history: string;
test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'regression-publication-'));
  history = join(root, 'history');
  mkdirSync(join(history, 'records'), { recursive: true });
});
test.afterEach(() => rmSync(root, { recursive: true, force: true }));

function capture(data = fixture(), sources: ('playwright' | 'k6')[] = ['playwright', 'k6'], directory = join(root, randomUUID())) {
  const manifest = createFullRegressionManifest(data.plan, sources.length === 2 ? 'completed' : 'interrupted', FINISH);
  const id = data.plan.regressionId;
  const manifestFile = writeExclusiveJson(join(directory, 'regressions'), id, manifest);
  const planFile = writeExclusiveJson(join(directory, 'regressions', 'plans'), id, data.plan);
  for (const source of sources) {
    const evidence = source === 'playwright' ? data.playwright : data.performance;
    expect(writeExecutionEvidence(evidence, data.plan.inventory, directory).written).toBe(true);
  }
  return {
    data, manifest, id, directory, manifestFile, planFile,
    prepare: (approval: unknown = local, reference: unknown = data.plan.inventory, time = admittedAt) =>
      prepareRegressionHistoryRecord(directory, id, reference, approval, repositoryId, time),
  };
}

function prepared(saved = capture(), approval: unknown = local): RegressionPublicationRecord {
  const result = saved.prepare(approval);
  if (!result.valid) throw new Error(JSON.stringify(result));
  return result.record;
}

function append(record: unknown) {
  return appendRegressionPublicationHistory(history, record, repositoryId);
}

function read() {
  return readCombinedPublicationHistory(history, repositoryId);
}

function ordinary(data: Fixture, id: string = randomUUID()) {
  const directory = join(root, randomUUID());
  const evidence = structuredClone(data.playwright);
  delete evidence.regressionId;
  evidence.executionId = id;
  expect(writeExecutionEvidence(evidence, data.plan.inventory, directory).written).toBe(true);
  const result = prepareHistoryRecord(directory, id, data.plan.inventory, local, repositoryId, admittedAt);
  if (!result.valid) throw new Error(JSON.stringify(result));
  return result.record;
}

function dirtyCI() {
  const data = fixture(ciProvenance());
  data.plan.provenance.framework.workingTreeState = 'dirty';
  data.plan.inventory.framework.workingTreeState = 'dirty';
  data.playwright.provenance.framework.workingTreeState = 'dirty';
  data.performance.provenance.framework.workingTreeState = 'dirty';
  return data;
}

test('admits a complete approved local regression as one receipt with original evidence', () => {
  const saved = capture();
  const record = prepared(saved);
  expect(record.manifest).toEqual(saved.manifest);
  expect(record.components).toEqual({ playwright: saved.data.playwright, k6: saved.data.performance });
  expect(record.manifest.plan.provenance.application.workingTreeState).toBe('dirty');
  expect(readdirSync(history)).toEqual(['records']);
  expect(append(record)).toEqual({ valid: true, status: 'added', regressionId: saved.id });
  expect(read()).toMatchObject({ valid: true, regressions: [record], records: [] });
  expect(readdirSync(join(history, 'regressions'))).toEqual([saved.id + '.json']);
});

test('selects an explicit local regression rather than the latest capture', () => {
  const saved = capture();
  capture(fixture(), ['playwright', 'k6'], saved.directory);
  expect(prepared(saved).manifest.plan.regressionId).toBe(saved.id);
});

for (const sources of [['playwright'], ['k6'], []] as ('playwright' | 'k6')[][]) {
  test('retains explicit missing components: ' + (sources.join(',') || 'both absent'), () => {
    const record = prepared(capture(fixture(), sources));
    expect(record.components.playwright === null).toBe(!sources.includes('playwright'));
    expect(record.components.k6 === null).toBe(!sources.includes('k6'));
    expect(append(record).valid).toBe(true);
    const archive = read();
    if (!archive.valid) throw new Error(archive.code);
    expect(combinedAggregationInputs(archive)).toHaveLength(sources.length);
  });
}

test('retains genuine failed assessments in a successfully admitted run', () => {
  const data = fixture(ciProvenance());
  data.playwright.capabilities[0].results[0].outcome = 'failed';
  data.playwright.capabilities[0].results[0].attempts[0].status = 'failed';
  const observed = authority(data);
  observed.run.conclusion = 'failure';
  const record = prepared(capture(data), observed);
  expect(record.components.playwright?.capabilities[0].results[0].outcome).toBe('failed');
  expect(append(record).valid).toBe(true);
});

test('requires explicit local approval and strips unrelated authority fields', () => {
  const saved = capture();
  expect(saved.prepare({ kind: 'local', explicitlyApproved: false })).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
  expect(prepared(saved, { ...local, unrelated: 'discard' }).authority).toEqual(local);
});

test('rejects dirty local framework even with approval and matching inventory', () => {
  const data = fixture(localProvenance());
  data.plan.provenance.framework.workingTreeState = 'dirty';
  data.plan.inventory.framework.workingTreeState = 'dirty';
  data.playwright.provenance.framework.workingTreeState = 'dirty';
  data.performance.provenance.framework.workingTreeState = 'dirty';
  expect(capture(data).prepare()).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
});

test('admits trusted CI authority only for the coordinated workflow', () => {
  const data = fixture(ciProvenance());
  const saved = capture(data);
  const observed = authority(data);
  expect(saved.prepare(local)).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
  expect(prepared(saved, observed).authority).toEqual(observed);
  expect(checkPublicationEligibility(data.playwright, observed, repositoryId))
    .toEqual({ eligible: false, reason: 'COORDINATED_REGRESSION_REQUIRED' });
});

const ciRejections: [string, (a: CiPublicationAuthority) => void, string][] = [
  ['foreign repository', a => { a.run.headRepositoryId = '123'; }, 'UNTRUSTED_CI_REPOSITORY'],
  ['wrong branch', a => { a.run.headBranch = 'feature'; }, 'UNTRUSTED_CI_REF'],
  ['ordinary workflow', a => { a.run.workflowPath = '.github/workflows/playwright.yml'; }, 'UNSUPPORTED_CI_WORKFLOW'],
  ['cancelled workflow', a => { a.run.conclusion = 'cancelled'; }, 'CI_RUN_NOT_TERMINAL'],
  ['wrong run attempt', a => { a.run.attempt++; }, 'CI_RUN_MISMATCH'],
  ['wrong artifact name', a => { a.artifact.name = 'playwright-execution-evidence-123456790-1'; }, 'CI_ARTIFACT_MISMATCH'],
  ['expired artifact', a => { a.artifact.expired = true; }, 'CI_ARTIFACT_MISMATCH'],
  ['mismatched digest', a => { a.artifact.downloadedDigest = 'sha256:' + 'e'.repeat(64); }, 'CI_ARTIFACT_DIGEST_MISMATCH'],
];
for (const [label, change, reason] of ciRejections) {
  test('rejects CI admission for ' + label, () => {
    const data = fixture(ciProvenance());
    const observed = authority(data);
    change(observed);
    expect(checkFullRegressionPublicationEligibility(data.manifest, observed, repositoryId)).toEqual({ eligible: false, reason });
  });
}

test('isolates only an otherwise valid dirty CI capture against an otherwise identical clean reference', () => {
  const data = dirtyCI();
  const saved = capture(data);
  const reference = fixture().plan.inventory;
  expect(saved.prepare(authority(data), reference)).toMatchObject({ valid: false, code: 'INELIGIBLE_DIRTY_CI_FRAMEWORK' });
  expect(readdirSync(history)).toEqual(['records']);
});

test('does not let dirty CI provenance hide a mismatched artifact digest', () => {
  const data = dirtyCI();
  const observed = authority(data);
  observed.artifact.downloadedDigest = 'sha256:' + 'f'.repeat(64);
  expect(capture(data).prepare(observed, fixture().plan.inventory)).toMatchObject({ valid: false, code: 'REFERENCE_MISMATCH' });
});

test('rejects mismatched independent reference inventory outside the coordinated scope', () => {
  const saved = capture();
  const reference = structuredClone(saved.data.plan.inventory);
  reference.browserstack.pop();
  expect(saved.prepare(local, reference)).toMatchObject({ valid: false, code: 'REFERENCE_MISMATCH' });
  expect(saved.prepare(local, {})).toMatchObject({ valid: false, code: 'INVALID_REFERENCE' });
});

test('rejects a terminal manifest without its original reservation', () => {
  const saved = capture();
  rmSync(saved.planFile);
  expect(saved.prepare()).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
});

test('rejects a manipulated component rather than replacing it from another run', () => {
  const saved = capture();
  writeFileSync(join(saved.directory, saved.data.playwright.executionId + '.json'), '{}');
  expect(saved.prepare()).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
});

test('rejects unrelated documents inside an isolated CI artifact', () => {
  const data = fixture(ciProvenance());
  const saved = capture(data);
  writeFileSync(join(saved.directory, 'unrelated.json'), '{}');
  expect(saved.prepare(authority(data))).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
});

test('rejects an admission timestamp earlier than the terminal manifest', () => {
  expect(capture().prepare(local, fixture().plan.inventory, '2026-12-27T09:00:00.000Z'))
    .toMatchObject({ valid: false, code: 'INVALID_RECORD' });
});

test('rejects unsafe selection paths', () => {
  expect(prepareRegressionHistoryRecord(root, '../outside', {}, local, repositoryId, admittedAt))
    .toEqual({ valid: false, code: 'INVALID_SELECTION' });
});

test('prevents independent persistent admission of a correlated component', () => {
  const saved = capture();
  expect(prepareHistoryRecord(saved.directory, saved.data.playwright.executionId,
    saved.data.plan.inventory, local, repositoryId, admittedAt))
    .toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
});

test('prevents independent projection admission even after aggregation', () => {
  const saved = capture();
  const id = saved.data.playwright.executionId;
  expect(preparePublication(saved.directory, [{ executionId: id, authority: local }],
    new Map([[id, saved.data.plan.inventory]]), repositoryId, admittedAt))
    .toMatchObject({ prepared: false, error: { code: 'PUBLICATION_REJECTED', reason: 'COORDINATED_REGRESSION_REQUIRED' } });
});

test('reads existing older history with no coordinated directory', () => {
  expect(read()).toEqual({ valid: true, records: [], regressions: [], bytes: 0 });
});

test('exact replay retains original record bytes and admission time', () => {
  const record = prepared();
  const id = record.manifest.plan.regressionId;
  expect(append(record).valid).toBe(true);
  const path = join(history, 'regressions', id + '.json');
  const original = readFileSync(path);
  expect(append({ ...record, admittedAt: later })).toEqual({ valid: true, status: 'already-admitted', regressionId: id });
  expect(readFileSync(path)).toEqual(original);
});

test('rejects a changed record under the same regression ID', () => {
  const record = prepared();
  expect(append(record).valid).toBe(true);
  expect(append({ ...record, components: { ...record.components, k6: null } }))
    .toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
});

test('rejects swapped component slots', () => {
  const record = prepared();
  expect(append({ ...record, components: { playwright: record.components.k6, k6: record.components.playwright } }))
    .toMatchObject({ valid: false, code: 'INVALID_RECORD' });
});

test('rejects noncanonical archived authority rather than silently rewriting it', () => {
  const record = prepared();
  expect(append({ ...record, authority: { ...record.authority, extra: 'not persisted' } }))
    .toMatchObject({ valid: false, code: 'INVALID_RECORD' });
});

test('rejects a second coordinated record for the same CI attempt', () => {
  const first = fixture(ciProvenance());
  const second = fixture(ciProvenance());
  const other = authority(second);
  other.artifact.id = '56790';
  expect(append(prepared(capture(first), authority(first))).valid).toBe(true);
  expect(append(prepared(capture(second), other))).toMatchObject({ valid: false, code: 'DUPLICATE_CI_ATTEMPT' });
});

test('rejects reuse of a retained CI artifact across different attempts', () => {
  const first = fixture(ciProvenance());
  const next = ciProvenance();
  if (next.origin !== 'github-actions') throw new Error('Expected CI fixture');
  next.runAttempt++;
  const second = fixture(next);
  expect(append(prepared(capture(first), authority(first))).valid).toBe(true);
  expect(append(prepared(capture(second), authority(second))))
    .toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
});

test('reserves missing component identities against independent history', () => {
  const data = fixture();
  const uncorrelated = ordinary(data, data.playwright.executionId);
  expect(appendPublicationHistory(join(history, 'records'), uncorrelated, repositoryId).valid).toBe(true);
  expect(append(prepared(capture(data, ['k6'])))).toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
});

test('detects cross-archive identity conflicts even on subsequent history reads', () => {
  const data = fixture();
  expect(append(prepared(capture(data))).valid).toBe(true);
  expect(appendPublicationHistory(join(history, 'records'), ordinary(data, data.playwright.executionId), repositoryId).valid).toBe(true);
  expect(read()).toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
});

test('reads and aggregates each original component once alongside an independent result', () => {
  const saved = capture();
  expect(appendPublicationHistory(join(history, 'records'), ordinary(saved.data), repositoryId).valid).toBe(true);
  expect(append(prepared(saved)).valid).toBe(true);
  const archive = read();
  if (!archive.valid) throw new Error(archive.code);
  const result = aggregateExecutionEvidence(combinedAggregationInputs(archive));
  if (!result.valid) throw new Error('Invalid combined projection');
  expect(result.aggregation.executions).toHaveLength(3);
  expect(result.aggregation.executions.filter(execution => execution.regressionId === saved.id)).toHaveLength(2);
});

test('fails closed when a retained receipt has been altered or misnamed', () => {
  const record = prepared();
  const path = writeExclusiveJson(join(history, 'regressions'), randomUUID(), record);
  expect(read()).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
  rmSync(path);
  writeExclusiveJson(join(history, 'regressions'), record.manifest.plan.regressionId, {
    ...record, components: { ...record.components, playwright: {} },
  });
  expect(read()).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
});

test('rejects a symlinked coordinated archive directory', () => {
  symlinkSync(join(history, 'records'), join(history, 'regressions'));
  expect(read()).toMatchObject({ valid: false, code: 'UNSAFE_DIRECTORY' });
  expect(append(prepared())).toMatchObject({ valid: false, code: 'UNSAFE_DIRECTORY' });
});
