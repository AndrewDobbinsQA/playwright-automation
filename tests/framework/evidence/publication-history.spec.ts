import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import {
  appendPublicationHistory,
  MAX_HISTORY_RECORDS,
  prepareHistoryRecord,
  projectPublicationHistory,
  readPublicationHistory,
  type PublicationRecord,
} from '../../../evidence/publication/publication-history';
import type { CiPublicationAuthority } from '../../../evidence/publication/publication-policy';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

const repositoryId = '1466991328';
const admittedAt = '2026-12-24T10:00:00.000Z';
const later = '2026-12-24T11:00:00.000Z';
const localApproval = { kind: 'local', explicitlyApproved: true };

function cloud() {
  const evidence = createSemanticBrowserStackEvidence();
  if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
  evidence.provenance.workflow = 'BrowserStack Tests';
  const p = evidence.provenance;
  const digest = `sha256:${'d'.repeat(64)}`;
  const authority: CiPublicationAuthority = {
    kind: 'ci',
    run: {
      id: p.runId, attempt: p.runAttempt, repositoryId, headRepositoryId: repositoryId,
      headBranch: 'main', headSha: p.framework.commitSha!, workflowName: 'BrowserStack Tests',
      workflowPath: '.github/workflows/browserstack.yml', event: 'workflow_dispatch',
      status: 'completed', conclusion: 'success',
    },
    artifact: {
      id: '56789', name: `browserstack-execution-evidence-${p.runId}-${p.runAttempt}`,
      runId: p.runId, repositoryId, headRepositoryId: repositoryId,
      headBranch: 'main', headSha: p.framework.commitSha!, expired: false, digest,
      downloadedDigest: digest,
    },
  };
  return { evidence, authority };
}

test.describe('Persistent execution publication history', () => {
  let root: string;
  let captures: string;
  let history: string;

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'publication-history-'));
    captures = join(root, 'capture');
    history = join(root, 'records');
    mkdirSync(captures);
    mkdirSync(history);
  });
  test.afterEach(() => rmSync(root, { recursive: true, force: true }));

  function capture(evidence: ExecutionEvidence) {
    const result = writeExecutionEvidence(evidence, createSemanticInventory(), captures);
    if (!result.written) throw new Error('Invalid fixture');
    return evidence.executionId;
  }

  function prepare(id: string, authority: unknown = localApproval, time = admittedAt) {
    return prepareHistoryRecord(captures, id, createSemanticInventory(), authority, repositoryId, time);
  }

  function prepared(evidence = createSemanticPlaywrightEvidence() as ExecutionEvidence, authority: unknown = localApproval) {
    const result = prepare(capture(evidence), authority);
    if (!result.valid) throw new Error(JSON.stringify(result));
    return result.record;
  }

  function append(record: unknown) {
    return appendPublicationHistory(history, record, repositoryId);
  }

  function project(time = admittedAt) {
    return projectPublicationHistory(history, repositoryId, time);
  }

  test('initialises an empty published-mode projection without inventing execution results', () => {
    const result = project();
    expect(result).toMatchObject({ valid: true, dashboard: { mode: 'published', generatedAt: admittedAt } });
    if (!result.valid) return;
    expect(result.dashboard.capabilities).toHaveLength(6);
    expect(result.dashboard.capabilities.every(c => c.groups.length === 0)).toBe(true);
  });

  test('admits an independently verified local capture and preserves its reference inventory', () => {
    const record = prepared();
    expect(record.referenceInventory).toEqual(createSemanticInventory());
    expect(readdirSync(history)).toEqual([]);
    expect(append(record)).toEqual({ valid: true, status: 'added', executionId: record.evidence.executionId });
    const restored = readPublicationHistory(history, repositoryId);
    expect(restored).toMatchObject({ valid: true, records: [record] });
  });

  test('requires explicitly approved local evidence', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    expect(prepare(id, null)).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
    expect(readdirSync(history)).toEqual([]);
  });

  test('rejects an independent inventory mismatch outside the selected scope', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    const reference = createSemanticInventory();
    reference.playwright.pop();
    expect(prepareHistoryRecord(captures, id, reference, localApproval, repositoryId, admittedAt))
      .toMatchObject({ valid: false, code: 'REFERENCE_MISMATCH' });
  });

  test('rejects an invalid independent inventory', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    expect(prepareHistoryRecord(captures, id, {}, localApproval, repositoryId, admittedAt))
      .toMatchObject({ valid: false, code: 'INVALID_REFERENCE' });
  });

  test('rejects a tampered capture even if the caller submits valid approval', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    writeFileSync(join(captures, `${id}.json`), '{}');
    expect(prepare(id)).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
  });

  test('rejects missing inventory companions', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    rmSync(join(captures, 'inventories', `${id}.json`));
    expect(prepare(id)).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
  });

  test('rejects unsafe selection identifiers', () => {
    expect(prepare('../outside')).toEqual({ valid: false, code: 'INVALID_SELECTION' });
  });

  test('rejects candidate artifacts from a redirected inventory directory', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    rmSync(join(captures, 'inventories'), { recursive: true });
    symlinkSync(history, join(captures, 'inventories'));
    expect(prepare(id)).toEqual({ valid: false, code: 'UNSAFE_DIRECTORY' });
  });

  test('does not retain extraneous authority fields from the trusted application adapter', () => {
    const remote = cloud();
    const result = prepared(remote.evidence, {
      ...remote.authority,
      rawResponse: 'do not persist',
      run: { ...remote.authority.run, extraField: 'do not persist' },
    });
    expect(result.authority).toEqual(remote.authority);
    expect(append(result).valid).toBe(true);
    expect(readFileSync(join(history, `${result.evidence.executionId}.json`), 'utf8')).not.toContain('do not persist');
  });

  test('rejects PR and feature-branch CI even when the evidence association validates', () => {
    const remote = cloud();
    remote.authority.run.headBranch = 'feature';
    if (remote.evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
    remote.evidence.provenance.ref = 'refs/heads/feature';
    expect(prepare(capture(remote.evidence), remote.authority)).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
    expect(readdirSync(history)).toEqual([]);
  });

  test('retains admitted CI evidence after the source pair is removed', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    expect(append(record).valid).toBe(true);
    rmSync(captures, { recursive: true });
    const projected = project(later);
    expect(projected).toMatchObject({ valid: true, dashboard: { mode: 'published', generatedAt: later } });
    if (!projected.valid) return;
    const group = projected.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups[0];
    expect(group).toMatchObject({ origin: 'github-actions', latestAttemptId: record.evidence.executionId });
    const restored = readPublicationHistory(history, repositoryId);
    expect(restored).toMatchObject({ valid: true, records: [record] });
    expect(JSON.stringify(projected.dashboard)).not.toContain('downloadedDigest');
    expect(JSON.stringify(projected.dashboard)).not.toContain('referenceInventory');
  });

  test('treats exact rediscovery as a no-op and retains the original admission time', () => {
    const record = prepared();
    expect(append(record).valid).toBe(true);
    const path = join(history, `${record.evidence.executionId}.json`);
    const before = readFileSync(path);
    expect(append({ ...record, admittedAt: later })).toEqual({
      valid: true, status: 'already-admitted', executionId: record.evidence.executionId,
    });
    expect(readFileSync(path)).toEqual(before);
  });

  test('rejects contradictory evidence with the same ID without overwriting the original', () => {
    const record = prepared();
    expect(append(record).valid).toBe(true);
    const path = join(history, `${record.evidence.executionId}.json`);
    const before = readFileSync(path);
    const conflicting = structuredClone(record);
    conflicting.evidence.finishedAt = '2026-12-21T18:02:01Z';
    expect(append(conflicting)).toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
    expect(readFileSync(path)).toEqual(before);
  });

  test('rejects duplicate independently verified CI run attempts with different execution IDs', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    expect(append(record).valid).toBe(true);
    const duplicate = structuredClone(record);
    duplicate.evidence.executionId = 'duplicate-execution';
    expect(append(duplicate)).toEqual({ valid: false, code: 'DUPLICATE_CI_ATTEMPT', executionId: 'duplicate-execution' });
    expect(readdirSync(history)).toHaveLength(1);
  });

  test('rejects duplicate CI run attempts already present in the archive', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    expect(append(record).valid).toBe(true);
    const duplicate = structuredClone(record);
    duplicate.evidence.executionId = 'duplicate-execution';
    writeFileSync(join(history, 'duplicate-execution.json'), JSON.stringify(duplicate));
    expect(project()).toMatchObject({ valid: false, code: 'DUPLICATE_CI_ATTEMPT' });
  });

  test('admits a distinct verified retry without conflating it with the first attempt', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    expect(append(record).valid).toBe(true);
    const retry = structuredClone(record);
    retry.evidence.executionId = 'retry-execution';
    if (retry.evidence.provenance.origin !== 'github-actions' || retry.authority.kind !== 'ci') throw new Error('Expected CI record');
    retry.evidence.provenance.runAttempt = 2;
    retry.authority.run.attempt = 2;
    retry.authority.artifact.name = `browserstack-execution-evidence-${retry.authority.run.id}-2`;
    retry.authority.artifact.id = '67890';
    expect(append(retry)).toMatchObject({ valid: true, status: 'added' });
    expect(readdirSync(history)).toHaveLength(2);
  });

  test('preserves latest complete evidence independently of admission order and newer incomplete attempts', () => {
    const old = createSemanticPlaywrightEvidence();
    old.executionId = 'previous-complete';
    const recent = createSemanticPlaywrightEvidence();
    recent.executionId = 'recent-incomplete';
    recent.startedAt = '2026-12-22T18:00:00Z';
    recent.finishedAt = '2026-12-22T18:00:01Z';
    recent.executionStatus = 'failed-to-start';
    recent.capabilities = [];
    const derived = deriveExecutionCompleteness(recent, createSemanticInventory());
    if (!derived.valid) throw new Error('Invalid incomplete fixture');

    expect(append(prepared(derived.evidence)).valid).toBe(true);
    expect(append(prepared(old)).valid).toBe(true);
    const result = project();
    if (!result.valid) throw new Error(JSON.stringify(result));
    const group = result.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups[0];
    expect(group).toMatchObject({ latestAttemptId: 'recent-incomplete', lastCompleteId: 'previous-complete' });
    expect(group?.executions.map(e => e.executionId)).toEqual(['recent-incomplete', 'previous-complete']);
  });

  test('rejects a malformed existing record and does not append or produce a dashboard', () => {
    writeFileSync(join(history, 'broken.json'), '{');
    expect(append(prepared())).toMatchObject({ valid: false, code: 'INVALID_RECORD', executionId: 'broken' });
    expect(project()).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
    expect(readdirSync(history)).toEqual(['broken.json']);
  });

  test('rejects unrecognised archive entries instead of publishing partial history', () => {
    writeFileSync(join(history, 'report.html'), '<html></html>');
    expect(project()).toEqual({ valid: false, code: 'UNEXPECTED_HISTORY_ENTRY' });
  });

  test('rejects a symlink inside the history directory', () => {
    const record = prepared();
    const path = join(root, 'external.json');
    writeFileSync(path, JSON.stringify(record));
    symlinkSync(path, join(history, `${record.evidence.executionId}.json`));
    expect(project()).toMatchObject({ valid: false, code: 'ARTIFACT_REJECTED' });
  });

  test('rejects a symlink used as the history directory itself', () => {
    const redirect = join(root, 'redirect');
    symlinkSync(history, redirect);
    expect(readPublicationHistory(redirect, repositoryId)).toEqual({ valid: false, code: 'UNSAFE_DIRECTORY' });
  });

  test('rejects an archive record stored under a different identifier', () => {
    writeFileSync(join(history, 'wrong-id.json'), JSON.stringify(prepared()));
    expect(project()).toMatchObject({ valid: false, code: 'INVALID_RECORD', executionId: 'wrong-id' });
  });

  test('rejects unsupported receipt versions and arbitrary receipt fields', () => {
    const record = prepared();
    for (const input of [{ ...record, recordVersion: 2 }, { ...record, extra: 'unrecognised' }]) {
      expect(append(input)).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
    }
  });

  test('rejects stored authority observations with arbitrary extra fields', () => {
    const record = prepared();
    const tampered = { ...record, authority: { ...record.authority, rawResponse: 'unrecognised' } };
    expect(append(tampered)).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
  });

  test('does not accept a local receipt as an override for CI admission', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    const tampered = { ...record, authority: localApproval };
    expect(append(tampered)).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
  });

  test('rejects a receipt that no longer matches the trusted repository', () => {
    const remote = cloud();
    const record = prepared(remote.evidence, remote.authority);
    expect(append(record).valid).toBe(true);
    expect(readPublicationHistory(history, '999999')).toMatchObject({ valid: false, code: 'INELIGIBLE_RECORD' });
  });

  test('requires canonical UTC timestamps for admission receipts and projection generation', () => {
    const id = capture(createSemanticPlaywrightEvidence());
    expect(prepare(id, localApproval, 'yesterday')).toMatchObject({ valid: false, code: 'INVALID_RECORD' });
    expect(project('yesterday')).toEqual({ valid: false, code: 'INVALID_RECORD' });
  });

  test('projects a history larger than the controlled preview batch limit', () => {
    const record = prepared();
    for (let index = 0; index < 101; index++) {
      const item = structuredClone(record);
      item.evidence.executionId = `record-${index}`;
      writeFileSync(join(history, `record-${index}.json`), JSON.stringify(item));
    }
    const result = project();
    if (!result.valid) throw new Error(JSON.stringify(result));
    const group = result.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups[0];
    expect(group?.executions).toHaveLength(101);
  });

  test('stops at an explicit archive size limit rather than silently discarding records', () => {
    for (let index = 0; index <= MAX_HISTORY_RECORDS; index++) {
      writeFileSync(join(history, `record-${index}.json`), '{}');
    }
    expect(project()).toEqual({ valid: false, code: 'HISTORY_LIMIT' });
    expect(readdirSync(history)).toHaveLength(MAX_HISTORY_RECORDS + 1);
  });

  test('uses the recorded framework inventory for each historical execution rather than the current revision', () => {
    const older = prepared();
    expect(append(older).valid).toBe(true);
    const newer: PublicationRecord = structuredClone(older);
    newer.evidence.executionId = 'new-framework';
    newer.evidence.provenance.framework.commitSha = 'c'.repeat(40);
    newer.referenceInventory.framework.commitSha = 'c'.repeat(40);
    expect(append(newer).valid).toBe(true);
    expect(project()).toMatchObject({ valid: true });
    const historyResult = readPublicationHistory(history, repositoryId);
    if (!historyResult.valid) throw new Error('Invalid history');
    expect(historyResult.records.map(r => r.referenceInventory.framework.commitSha).sort())
      .toEqual(['a'.repeat(40), 'c'.repeat(40)]);
  });
});
