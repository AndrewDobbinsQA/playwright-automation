import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { expect, test } from '@playwright/test';

import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { projectPublicationHistory } from '../../../evidence/publication/publication-history';
import { reconcileCiPublication, type PublicationAdapters } from '../../../evidence/publication/reconcile-ci';
import { createSemanticBrowserStackEvidence, createSemanticInventory } from './fixtures/semantic-evidence';

const repositoryId = '1466991328';
const sha = 'a'.repeat(40);
const date = '2026-12-24T10:00:00.000Z';
const bytes = Buffer.from('verified ZIP data');
const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

function artifact(id = 111, runId = 123456789, attempt = 1) {
  return {
    id, name: `browserstack-execution-evidence-${runId}-${attempt}`, expired: false, digest,
    size_in_bytes: bytes.length,
    workflow_run: { id: runId, repository_id: +repositoryId, head_repository_id: +repositoryId, head_branch: 'main', head_sha: sha },
  };
}

test.describe('Trusted CI reconciliation boundary', () => {
  let root: string;
  let history: string;
  let pair: string;
  let executionId: string;
  let calls: string[];

  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'reconcile-ci-'));
    pair = join(root, 'pair');
    history = join(root, 'records');
    mkdirSync(history);
    const evidence = createSemanticBrowserStackEvidence();
    if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
    evidence.provenance.workflow = 'BrowserStack Tests';
    executionId = evidence.executionId;
    if (!writeExecutionEvidence(evidence, createSemanticInventory(), pair).written) throw new Error('Unable to capture fixture');
    calls = [];
  });
  test.afterEach(() => rmSync(root, { recursive: true, force: true }));

  function adapters(overrides: Partial<PublicationAdapters> = {}): PublicationAdapters {
    return {
      async listArtifacts(page) { calls.push(`list-${page}`); return [artifact()]; },
      async getRun(candidate) {
        calls.push('run');
        return {
          id: Number(candidate.runId), run_attempt: candidate.attempt, name: 'BrowserStack Tests',
          path: '.github/workflows/browserstack.yml', head_branch: 'main', head_sha: sha,
          workflow_id: 123, repository: { id: +repositoryId }, head_repository: { id: +repositoryId },
          status: 'completed', conclusion: 'success', event: 'workflow_dispatch',
        };
      },
      async getWorkflow() { calls.push('workflow'); return {
        id: 123, name: 'BrowserStack Tests', path: '.github/workflows/browserstack.yml',
      }; },
      isVerifiedMainAncestor() { calls.push('ancestor'); return true; },
      async download() { calls.push('download'); return bytes; },
      unpack() { calls.push('unpack'); return { directory: pair, executionId, dispose: () => { calls.push('dispose'); } }; },
      discoverReference() { calls.push('reference'); return createSemanticInventory(); },
      ...overrides,
    };
  }

  function reconcile(overrides: Partial<PublicationAdapters> = {}) {
    return reconcileCiPublication(history, repositoryId, adapters(overrides), date);
  }

  test('admits a verified main execution and projects it without exposing admission receipts', async () => {
    expect(await reconcile()).toEqual({ added: 1, retained: 0, ignored: 0 });
    expect(calls).toEqual(['list-1', 'run', 'workflow', 'ancestor', 'download', 'unpack', 'reference', 'dispose']);
    const projected = projectPublicationHistory(history, repositoryId, date);
    expect(projected).toMatchObject({ valid: true, dashboard: { mode: 'published' } });
    expect(JSON.stringify(projected)).not.toContain('downloadedDigest');
  });

  test('skips previously admitted artifacts without reacquiring references or ZIP files', async () => {
    await reconcile();
    calls = [];
    expect(await reconcile()).toEqual({ added: 0, retained: 1, ignored: 0 });
    expect(calls).toEqual(['list-1']);
  });

  test('rejects an attempted replacement of a retained main artifact', async () => {
    await reconcile();
    await expect(reconcile({ async listArtifacts() { return [artifact(999)]; } }))
      .rejects.toThrow('Conflicting retained artifact');
    expect(readdirSync(history)).toHaveLength(1);
  });

  test('never downloads a feature-branch artifact', async () => {
    const item = artifact();
    item.workflow_run.head_branch = 'feat/84';
    expect(await reconcile({ async listArtifacts() { return [item]; } })).toMatchObject({ added: 0, ignored: 1 });
    expect(calls).toEqual([]);
  });

  test('never downloads a PR artifact even with a forged main-looking branch label in the listing', async () => {
    const defaultAdapters = adapters();
    const main = await defaultAdapters.getRun({
      source: 'browserstack', runId: '123456789', attempt: 1,
      artifact: { id: '111', name: artifact().name, runId: '123456789', repositoryId,
        headRepositoryId: repositoryId, headBranch: 'main', headSha: sha, expired: false, digest },
      size: bytes.length,
    });
    calls = [];
    expect(await reconcile({
      async getRun() { return { ...(main as object), event: 'pull_request' }; },
    })).toMatchObject({ added: 0, ignored: 1 });
    expect(calls).not.toContain('download');
  });

  test('never downloads until the framework revision is verified in main history', async () => {
    expect(await reconcile({ isVerifiedMainAncestor() { return false; } })).toMatchObject({ added: 0, ignored: 1 });
    expect(calls).not.toContain('download');
    expect(calls).not.toContain('reference');
  });

  test('rejects an unknown workflow before downloading or executing discovery', async () => {
    await expect(reconcile({ async getWorkflow() { return { id: 999 }; } })).rejects.toThrow('Unexpected GitHub workflow identity');
    expect(calls).not.toContain('download');
  });

  test('rejects altered ZIP bytes before extracting them or executing reference discovery', async () => {
    await expect(reconcile({ async download() { return Buffer.from('altered data'); } })).rejects.toThrow('digest mismatch');
    expect(calls).not.toContain('unpack');
    expect(calls).not.toContain('reference');
    expect(readdirSync(history)).toEqual([]);
  });

  test('rejects mismatched reference inventory and cleans up the extracted capture', async () => {
    await expect(reconcile({
      discoverReference() {
        const inventory = createSemanticInventory();
        inventory.playwright.pop();
        return inventory;
      },
    })).rejects.toThrow('REFERENCE_MISMATCH');
    expect(calls).toContain('dispose');
    expect(readdirSync(history)).toEqual([]);
  });

  test('does not append an earlier candidate when a later candidate has invalid metadata', async () => {
    await expect(reconcile({
      async listArtifacts() { return [artifact(), { ...artifact(999, 23456), digest: 'invalid' }]; },
    })).rejects.toThrow('Invalid standardised main artifact metadata');
    expect(readdirSync(history)).toEqual([]);
  });

  test('reconciles subsequent pages rather than just the most recent artifact', async () => {
    expect(await reconcile({
      async listArtifacts(page) {
        calls.push(`page-${page}`);
        return page === 1 ? Array.from({ length: 100 }, () => ({ name: 'report' })) : [artifact()];
      },
    })).toMatchObject({ added: 1, ignored: 100 });
    expect(calls).toContain('page-2');
  });

  test('rejects an exhausted page limit instead of silently publishing a partial reconciliation', async () => {
    await expect(reconcile({
      async listArtifacts() { return Array.from({ length: 100 }, () => ({ name: 'report' })); },
    })).rejects.toThrow('page limit');
    expect(readdirSync(history)).toEqual([]);
  });

  test('deduplicates rediscovery of an already prepared artifact in the same list', async () => {
    expect(await reconcile({ async listArtifacts() { return [artifact(), artifact()]; } }))
      .toMatchObject({ added: 1, retained: 0 });
    expect(calls.filter(call => call === 'download')).toHaveLength(1);
  });
});
