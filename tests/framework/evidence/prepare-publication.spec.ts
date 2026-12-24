import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { preparePublication, type PublicationSelection } from '../../../evidence/publication/prepare-publication';
import type { CiPublicationAuthority } from '../../../evidence/publication/publication-policy';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import {
  createSemanticBrowserStackEvidence,
  createSemanticInventory,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

const REPOSITORY = '1466991328';
const generatedAt = '2026-12-24T10:00:00Z';
const local = { kind: 'local', explicitlyApproved: true } as const;

function cloud() {
  const evidence = createSemanticBrowserStackEvidence();
  if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
  evidence.provenance.workflow = 'BrowserStack Tests';
  const provenance = evidence.provenance;
  const digest = `sha256:${'d'.repeat(64)}`;
  const authority: CiPublicationAuthority = {
    kind: 'ci',
    run: {
      id: provenance.runId,
      attempt: provenance.runAttempt,
      repositoryId: REPOSITORY,
      headRepositoryId: REPOSITORY,
      headBranch: 'main',
      headSha: provenance.framework.commitSha!,
      workflowName: 'BrowserStack Tests',
      workflowPath: '.github/workflows/browserstack.yml',
      event: 'workflow_dispatch',
      status: 'completed',
      conclusion: 'success',
    },
    artifact: {
      id: '56789',
      name: `browserstack-execution-evidence-${provenance.runId}-${provenance.runAttempt}`,
      runId: provenance.runId,
      repositoryId: REPOSITORY,
      headRepositoryId: REPOSITORY,
      headBranch: 'main',
      headSha: provenance.framework.commitSha!,
      expired: false,
      digest,
      downloadedDigest: digest,
    },
  };
  return { evidence, authority };
}

test.describe('Controlled publication preparation', () => {
  let root: string;
  test.beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'publication-test-')); });
  test.afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  function capture(evidence: ExecutionEvidence, authority: unknown): PublicationSelection {
    const result = writeExecutionEvidence(evidence, createSemanticInventory(), root);
    if (!result.written) throw new Error('Unable to create fixture capture');
    return { executionId: evidence.executionId, authority };
  }

  function references(selections: PublicationSelection[]) {
    return new Map(selections.map(entry => [entry.executionId, createSemanticInventory()]));
  }

  function prepare(selections: PublicationSelection[]) {
    return preparePublication(root, selections, references(selections), REPOSITORY, generatedAt);
  }

  test('prepares a published projection only after reference and origin verification', () => {
    const remote = cloud();
    const selection = [
      capture(createSemanticPlaywrightEvidence(), local),
      capture(remote.evidence, remote.authority),
    ];
    const result = prepare(selection);
    expect(result).toMatchObject({ prepared: true, dashboard: { mode: 'published', generatedAt } });
    if (!result.prepared) return;
    expect(result.dashboard.capabilities).toHaveLength(6);
    expect(result.aggregation.executions).toHaveLength(2);
    expect(result.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups
      .map(g => g.origin).sort()).toEqual(['github-actions', 'local']);
  });

  test('rejects publication without an independent reference', () => {
    const selection = [capture(createSemanticPlaywrightEvidence(), local)];
    expect(preparePublication(root, selection, new Map(), REPOSITORY, generatedAt)).toMatchObject({
      prepared: false,
      error: { code: 'INGESTION_REJECTED', error: { code: 'REFERENCE_INVENTORY_MISSING' } },
    });
  });

  test('rejects an independent reference mismatch outside the selected scope', () => {
    const selection = [capture(createSemanticPlaywrightEvidence(), local)];
    const independent = createSemanticInventory();
    independent.playwright.pop();
    expect(preparePublication(root, selection, new Map([[selection[0].executionId, independent]]), REPOSITORY, generatedAt))
      .toMatchObject({ prepared: false, error: { code: 'INGESTION_REJECTED', error: { code: 'REFERENCE_INVENTORY_MISMATCH' } } });
  });

  test('rejects the entire batch when a selected PR record is otherwise valid', () => {
    const remote = cloud();
    if (remote.evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
    remote.evidence.provenance.ref = 'refs/pull/85/merge';
    remote.evidence.provenance.eventName = 'pull_request';
    remote.authority.run.headBranch = 'feature';
    remote.authority.run.event = 'pull_request';
    const result = prepare([
      capture(createSemanticPlaywrightEvidence(), local),
      capture(remote.evidence, remote.authority),
    ]);
    expect(result).toEqual({
      prepared: false,
      error: { code: 'PUBLICATION_REJECTED', executionId: remote.evidence.executionId, reason: 'UNTRUSTED_CI_REF' },
    });
    expect(result).not.toHaveProperty('dashboard');
  });

  test('rejects local evidence without explicit approval', () => {
    const selected = capture(createSemanticPlaywrightEvidence(), undefined);
    expect(prepare([selected])).toMatchObject({
      prepared: false, error: { code: 'PUBLICATION_REJECTED', reason: 'LOCAL_APPROVAL_REQUIRED' },
    });
  });

  test('rejects multiple execution IDs claiming the same independently observed CI attempt', () => {
    const remote = cloud();
    const first = capture(remote.evidence, remote.authority);
    const second = capture({ ...remote.evidence, executionId: 'second-cloud-record' }, remote.authority);
    expect(prepare([first, second])).toMatchObject({
      prepared: false, error: { code: 'DUPLICATE_CI_RUN_ATTEMPT' },
    });
  });

  test('preserves newer complete results when older evidence is supplied out of order', () => {
    const older = createSemanticPlaywrightEvidence();
    older.executionId = 'older';
    const newer = createSemanticPlaywrightEvidence();
    newer.executionId = 'newer';
    newer.startedAt = '2026-12-22T18:00:00Z';
    newer.finishedAt = '2026-12-22T18:01:00Z';

    const result = prepare([capture(newer, local), capture(older, local)]);
    expect(result).toMatchObject({ prepared: true, aggregation: { executions: [
      { executionId: 'newer' }, { executionId: 'older' },
    ] } });
    if (!result.prepared) return;
    const group = result.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups[0];
    expect(group).toMatchObject({ latestAttemptId: 'newer', lastCompleteId: 'newer' });
    expect(group?.executions.map(e => e.executionId)).toEqual(['newer', 'older']);
  });

  test('retains a newer failed-to-start attempt without replacing the last complete evidence', () => {
    const previous = createSemanticPlaywrightEvidence();
    const newer = createSemanticPlaywrightEvidence();
    newer.executionId = 'newer-incomplete';
    newer.startedAt = '2026-12-22T18:00:00Z';
    newer.finishedAt = '2026-12-22T18:00:01Z';
    newer.executionStatus = 'failed-to-start';
    newer.capabilities = [];
    const derived = deriveExecutionCompleteness(newer, createSemanticInventory());
    if (!derived.valid) throw new Error('Unable to derive incomplete fixture');
    const result = prepare([capture(previous, local), capture(derived.evidence, local)]);
    if (!result.prepared) throw new Error(JSON.stringify(result.error));
    const group = result.dashboard.capabilities.find(c => c.capabilityId === 'standalone-ui')?.groups[0];
    expect(group).toMatchObject({
      latestAttemptId: 'newer-incomplete', lastCompleteId: previous.executionId,
    });
    expect(group?.executions).toHaveLength(2);
  });
});
