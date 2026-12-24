import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { expect, test } from '@playwright/test';

import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { projectPublicationHistory } from '../../../evidence/publication/publication-history';
import { reconcileCiPublication, type PublicationAdapters } from '../../../evidence/publication/reconcile-ci';
import { createSemanticBrowserStackEvidence, createSemanticInventory, createSemanticPerformanceEvidence } from './fixtures/semantic-evidence';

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
    expect(await reconcile()).toEqual({ added: 1, retained: 0, ignored: 0, excludedDirtyFramework: [] });
    expect(calls).toEqual(['list-1', 'run', 'workflow', 'ancestor', 'download', 'unpack', 'reference', 'dispose']);
    const projected = projectPublicationHistory(history, repositoryId, date);
    expect(projected).toMatchObject({ valid: true, dashboard: { mode: 'published' } });
    expect(JSON.stringify(projected)).not.toContain('downloadedDigest');
  });

  test('skips previously admitted artifacts without reacquiring references or ZIP files', async () => {
    await reconcile();
    calls = [];
    expect(await reconcile()).toEqual({ added: 0, retained: 1, ignored: 0, excludedDirtyFramework: [] });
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

  function dirtyCapture(
    options: { runId?: string; id?: string; unrelatedDifference?: boolean; unknown?: boolean } = {},
  ) {
    const evidence = createSemanticBrowserStackEvidence();
    if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
    evidence.provenance.workflow = 'BrowserStack Tests';
    evidence.provenance.runId = options.runId ?? '123456789';
    evidence.executionId = options.id ?? 'dirty-browserstack-execution';
    const state = options.unknown ? 'unknown' : 'dirty';
    evidence.provenance.framework.workingTreeState = state;
    const inventory = createSemanticInventory();
    inventory.framework.workingTreeState = state;
    if (options.unrelatedDifference) inventory.playwright.pop();
    const directory = join(root, evidence.executionId);
    if (!writeExecutionEvidence(evidence, inventory, directory).written) throw new Error('Invalid dirty fixture');
    return { directory, executionId: evidence.executionId, dispose: () => { calls.push('dispose'); } };
  }

  function fullPerformanceCapture() {
    const evidence = createSemanticPerformanceEvidence();
    if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
    evidence.provenance.workflow = 'API Performance Tests';
    evidence.scope = { source: 'k6', mode: 'full' };
    const inventory = createSemanticInventory();
    const definition = inventory.performance.find(entry => entry.scenario === 'product-details');
    const first = evidence.capabilities[0].results[0];
    if (!definition || first.outcome !== 'passed') throw new Error('Expected assessed performance fixture');
    const second = structuredClone(first);
    second.scenario = 'product-details';
    second.file = definition.file;
    second.workload = { ...definition.workload };
    second.metrics.checks = definition.checks.map(name => ({
      name, passedCount: second.metrics.requests.count, failedCount: 0,
    }));
    second.thresholds[1] = { ...second.thresholds[1], expression: 'p(99)<150' };
    evidence.capabilities[0].results.push(second);
    const directory = join(root, evidence.executionId);
    if (!writeExecutionEvidence(evidence, inventory, directory).written) throw new Error('Invalid full performance fixture');
    return { directory, executionId: evidence.executionId, dispose: () => { calls.push('dispose'); } };
  }

  for (const dirtyFirst of [true, false]) {
    test(`excludes dirty BrowserStack evidence and admits valid k6 evidence (dirty first: ${dirtyFirst})`, async () => {
      const performance = fullPerformanceCapture();
      const perfRunId = 123456790;
      const perfArtifact = { ...artifact(222, perfRunId), name: `k6-execution-evidence-${perfRunId}-1` };
      const base = adapters();
      let currentSource = '';
      const overrides: Partial<PublicationAdapters> = {
        async getRun(candidate) {
          currentSource = candidate.source;
          const run = await base.getRun(candidate);
          return candidate.source === 'k6'
            ? { ...(run as object), name: 'API Performance Tests', path: '.github/workflows/performance.yml', workflow_id: 456 }
            : run;
        },
        async getWorkflow(id) {
          return id === '456'
            ? { id: 456, name: 'API Performance Tests', path: '.github/workflows/performance.yml' }
            : base.getWorkflow(id);
        },
      };
      // A previous clean admission must not be lost during recovery.
      await reconcile({ async listArtifacts() { return [artifact()]; } });
      // Simulate a distinct subsequent dirty execution on another run.
      const distinctDirty = dirtyCapture({ runId: '123456791', id: 'later-dirty-browserstack' });
      const dirtyArtifact = artifact(333, 123456791);
      overrides.listArtifacts = async () => {
        const items = [dirtyArtifact, perfArtifact, artifact()];
        return dirtyFirst ? items : items.reverse();
      };
      overrides.unpack = () => currentSource === 'k6' ? performance : distinctDirty;
      calls = [];
      expect(await reconcile(overrides)).toEqual({
        added: 1, retained: 1, ignored: 0, excludedDirtyFramework: ['333'],
      });
      expect(readdirSync(history).sort()).toEqual([
        `${executionId}.json`, `${performance.executionId}.json`,
      ].sort());
      expect(calls.filter(call => call === 'reference')).toHaveLength(1);
      expect(calls.filter(call => call === 'dispose')).toHaveLength(2);
      expect(projectPublicationHistory(history, repositoryId, date)).toMatchObject({ valid: true });
    });
  }

  test('counts exact rediscovery of a dirty exclusion only once', async () => {
    const dirty = dirtyCapture();
    expect(await reconcile({
      async listArtifacts() { return [artifact(), artifact()]; },
      unpack() { return dirty; },
    })).toEqual({ added: 0, retained: 0, ignored: 0, excludedDirtyFramework: ['111'] });
    expect(calls.filter(call => call === 'download')).toHaveLength(1);
    expect(readdirSync(history)).toEqual([]);
  });

  test('rejects conflicting artifact identities for an excluded run attempt', async () => {
    const dirty = dirtyCapture();
    await expect(reconcile({
      async listArtifacts() { return [artifact(), artifact(999)]; },
      unpack() { return dirty; },
    })).rejects.toThrow('Conflicting excluded artifact');
    expect(readdirSync(history)).toEqual([]);
  });

  test('does not excuse additional inventory differences on a dirty checkout', async () => {
    const dirty = dirtyCapture({ unrelatedDifference: true });
    await expect(reconcile({ unpack() { return dirty; } })).rejects.toThrow('REFERENCE_MISMATCH');
    expect(readdirSync(history)).toEqual([]);
  });

  test('does not exclude a dirty candidate falsely claiming another CI run', async () => {
    const dirty = dirtyCapture({ runId: '999999999' });
    await expect(reconcile({ unpack() { return dirty; } })).rejects.toThrow('REFERENCE_MISMATCH');
    expect(readdirSync(history)).toEqual([]);
  });

  test('does not treat unknown framework state as an explicit dirty exclusion', async () => {
    const unknown = dirtyCapture({ unknown: true });
    await expect(reconcile({ unpack() { return unknown; } })).rejects.toThrow('REFERENCE_MISMATCH');
    expect(readdirSync(history)).toEqual([]);
  });

  test('rejects a dirty capture reusing an already admitted execution identifier', async () => {
    await reconcile();
    const dirty = dirtyCapture({ runId: '123456791', id: executionId });
    await expect(reconcile({
      async listArtifacts() { return [artifact(333, 123456791)]; },
      unpack() { return dirty; },
    })).rejects.toThrow('Duplicate execution identifier');
    expect(readdirSync(history)).toEqual([`${executionId}.json`]);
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
