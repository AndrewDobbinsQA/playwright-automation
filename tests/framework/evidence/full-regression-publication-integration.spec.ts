import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import { expect, test } from '@playwright/test';

import { writeExclusiveJson } from '../../../evidence/capture/artifact-file';
import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { classifyGitHubArtifact, type CiArtifactCandidate } from '../../../evidence/publication/github-artifacts';
import { prepareHistoryRecord } from '../../../evidence/publication/publication-history';
import { CI_PUBLICATION_WORKFLOWS, FULL_REGRESSION_CI_PUBLICATION_WORKFLOW } from '../../../evidence/publication/publication-policy';
import {
  appendIndependentToCombinedHistory, appendRegressionPublicationHistory, prepareRegressionHistoryRecord,
  readCombinedPublicationHistory,
} from '../../../evidence/publication/regression-publication-history';
import { projectCombinedPublicationHistory } from '../../../evidence/publication/project-combined-history';
import { reconcileCiPublication, type PublicationAdapters } from '../../../evidence/publication/reconcile-ci';
import { createFullRegressionManifest } from '../../../evidence/regression/validate-regression';
import { ciProvenance, FINISH, fixture, fullInventory } from './fixtures/full-regression';
import { createSemanticBrowserStackEvidence, createSemanticPlaywrightEvidence } from './fixtures/semantic-evidence';

const repositoryId = '1466991328';
const admittedAt = '2026-12-27T12:00:00.000Z';
const laterFinish = '2026-12-27T11:00:00.000Z';
const local = { kind: 'local', explicitlyApproved: true } as const;
const helper = resolve(__dirname, '../../../scripts/evidence/unpack-publication-artifact.py');
const workflows = { ...CI_PUBLICATION_WORKFLOWS, 'full-regression': FULL_REGRESSION_CI_PUBLICATION_WORKFLOW };
type Fixture = ReturnType<typeof fixture>;
type Source = CiArtifactCandidate['source'];

let root: string;
let history: string;
let calls: string[];
test.beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'coordinated-publication-'));
  history = join(root, 'records');
  mkdirSync(history);
  calls = [];
});
test.afterEach(() => rmSync(root, { recursive: true, force: true }));

function archiveCapture(directory: string, source: Source, id: number, runId: string, attempt = 1) {
  const zip = join(root, randomUUID() + '.zip');
  execFileSync('python3', ['-c', `
import pathlib,sys,zipfile
root=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(sys.argv[2], 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(root.rglob('*.json')):
        archive.write(path, path.relative_to(root).as_posix())
`, directory, zip]);
  const bytes = readFileSync(zip);
  return {
    source, bytes, item: {
      id, name: `${workflows[source].artifactPrefix}-${runId}-${attempt}`,
      expired: false, digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'), size_in_bytes: bytes.length,
      workflow_run: { id: Number(runId), repository_id: +repositoryId, head_repository_id: +repositoryId,
        head_branch: 'main', head_sha: 'a'.repeat(40) },
    },
  };
}

function coordinatedCapture(data = fixture(ciProvenance()), sources: ('playwright' | 'k6')[] = ['playwright', 'k6'], finishedAt = FINISH) {
  const directory = join(root, randomUUID());
  const manifest = createFullRegressionManifest(data.plan, sources.length === 2 ? 'completed' : 'interrupted', finishedAt);
  const id = data.plan.regressionId;
  writeExclusiveJson(join(directory, 'regressions'), id, manifest);
  writeExclusiveJson(join(directory, 'regressions', 'plans'), id, data.plan);
  for (const source of sources) {
    expect(writeExecutionEvidence(source === 'playwright' ? data.playwright : data.performance,
      data.plan.inventory, directory).written).toBe(true);
  }
  return { data, manifest, directory };
}

function ciBundle(data = fixture(ciProvenance()), sources: ('playwright' | 'k6')[] = ['playwright', 'k6'], id = 111, finishedAt = FINISH) {
  const capture = coordinatedCapture(data, sources, finishedAt);
  const p = data.plan.provenance;
  if (p.origin !== 'github-actions') throw new Error('Expected CI fixture');
  return { ...capture, ...archiveCapture(capture.directory, 'full-regression', id, p.runId, p.runAttempt) };
}

function independentBundle(executionId?: string) {
  const evidence = createSemanticBrowserStackEvidence();
  if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
  evidence.provenance.workflow = 'BrowserStack Tests';
  if (executionId !== undefined) evidence.executionId = executionId;
  const directory = join(root, randomUUID());
  expect(writeExecutionEvidence(evidence, fullInventory(), directory).written).toBe(true);
  return { evidence, ...archiveCapture(directory, 'browserstack', 222, evidence.provenance.runId) };
}

type Bundle = ReturnType<typeof archiveCapture>;
function adapters(bundles: Bundle[], overrides: Partial<PublicationAdapters> = {}): PublicationAdapters {
  return {
    async listArtifacts() { calls.push('list'); return bundles.map(bundle => bundle.item); },
    async getRun(candidate) {
      calls.push('run');
      const expected = workflows[candidate.source];
      return {
        id: Number(candidate.runId), run_attempt: candidate.attempt, name: expected.name, path: expected.path,
        head_branch: 'main', head_sha: 'a'.repeat(40), workflow_id: candidate.source === 'full-regression' ? 123 : 456,
        repository: { id: +repositoryId }, head_repository: { id: +repositoryId },
        status: 'completed', conclusion: 'failure', event: expected.event,
      };
    },
    async getWorkflow(id) {
      calls.push('workflow');
      const expected = id === '123' ? workflows['full-regression'] : workflows.browserstack;
      return { id: Number(id), name: expected.name, path: expected.path };
    },
    isVerifiedMainAncestor() { calls.push('ancestor'); return true; },
    async download(candidate) {
      calls.push('download');
      const bundle = bundles.find(entry => String(entry.item.id) === candidate.artifact.id);
      if (!bundle) throw new Error('Unknown fixture artifact');
      return bundle.bytes;
    },
    unpack(bytes, source) {
      calls.push('unpack-' + source);
      const work = mkdtempSync(join(root, 'unpack-'));
      try {
        const zip = join(work, 'archive.zip');
        const directory = join(work, 'capture');
        mkdirSync(directory);
        writeFileSync(zip, bytes);
        const executionId = execFileSync('python3', [helper, zip, directory, ...(source === 'full-regression' ? ['full-regression'] : [])],
          { encoding: 'utf8' }).trim();
        return { directory, executionId, dispose: () => { calls.push('dispose'); rmSync(work, { recursive: true, force: true }); } };
      } catch (error) {
        rmSync(work, { recursive: true, force: true });
        throw error;
      }
    },
    discoverReference() { calls.push('reference'); return fullInventory(); },
    ...overrides,
  };
}

function reconcile(bundles: Bundle[], overrides: Partial<PublicationAdapters> = {}) {
  return reconcileCiPublication(history, repositoryId, adapters(bundles, overrides), admittedAt);
}

function archive() {
  const result = readCombinedPublicationHistory(root, repositoryId);
  if (!result.valid) throw new Error(result.code);
  return result;
}

function project() {
  const result = projectCombinedPublicationHistory(root, repositoryId, admittedAt);
  if (!result.valid) throw new Error(result.code);
  return result.dashboard;
}

function approvedLocal(data = fixture(), sources: ('playwright' | 'k6')[] = ['playwright', 'k6'], finishedAt = FINISH) {
  const captured = coordinatedCapture(data, sources, finishedAt);
  const prepared = prepareRegressionHistoryRecord(captured.directory, data.plan.regressionId, data.plan.inventory,
    local, repositoryId, admittedAt);
  if (!prepared.valid) throw new Error(prepared.code);
  expect(appendRegressionPublicationHistory(root, prepared.record, repositoryId).valid).toBe(true);
  return prepared.record;
}

function dirtyFixture() {
  const data = fixture(ciProvenance());
  data.plan.provenance.framework.workingTreeState = 'dirty';
  data.plan.inventory.framework.workingTreeState = 'dirty';
  data.playwright.provenance.framework.workingTreeState = 'dirty';
  data.performance.provenance.framework.workingTreeState = 'dirty';
  return data;
}

test('admits a verified coordinated ZIP as one record and projects original components once', async () => {
  const bundle = ciBundle();
  expect(await reconcile([bundle])).toEqual({ added: 1, retained: 0, ignored: 0, excludedDirtyFramework: [] });
  expect(archive().records).toEqual([]);
  expect(archive().regressions).toHaveLength(1);
  expect(readdirSync(join(root, 'regressions'))).toEqual([bundle.data.plan.regressionId + '.json']);
  const dashboard = project();
  const regression = dashboard.fullRegressions?.[0].regressions[0];
  expect(regression).toMatchObject({ regressionId: bundle.data.plan.regressionId, completeness: 'complete' });
  expect(regression?.components.map(component => component.coverage.expected)).toEqual([
    bundle.data.plan.inventory.playwright.length, 2,
  ]);
  expect(dashboard.capabilities.every(capability =>
    capability.groups.flatMap(group => group.executions).length === 1)).toBe(true);
  expect(dashboard.capabilities.every(capability =>
    capability.groups[0].executions[0].regressionId === bundle.data.plan.regressionId)).toBe(true);
  expect(JSON.stringify(dashboard)).not.toContain('downloadedDigest');
  expect(JSON.stringify(dashboard.fullRegressions)).not.toContain('titlePath');
  expect(JSON.stringify(dashboard.fullRegressions)).not.toContain('inventory');
});

test('reconciles mixed ordinary and coordinated artifacts with one independent reference discovery', async () => {
  const bundle = ciBundle();
  const independent = independentBundle();
  expect(await reconcile([independent, bundle])).toMatchObject({ added: 2 });
  expect(calls.filter(call => call === 'reference')).toHaveLength(1);
  expect(archive().records).toHaveLength(1);
  expect(archive().regressions).toHaveLength(1);
  expect(project().capabilities.find(capability => capability.capabilityId === 'standalone-ui')
    ?.groups.flatMap(group => group.executions)).toHaveLength(2);
});

test('retains exact coordinated rediscovery without another download', async () => {
  const bundle = ciBundle();
  await reconcile([bundle]);
  calls = [];
  expect(await reconcile([bundle, bundle])).toMatchObject({ added: 0, retained: 1 });
  expect(calls).toEqual(['list']);
});

test('rejects replacement of a previously retained coordinated attempt', async () => {
  const bundle = ciBundle();
  await reconcile([bundle]);
  const replacement = { ...bundle, item: { ...bundle.item, id: 999 } };
  await expect(reconcile([replacement])).rejects.toThrow('Conflicting retained artifact');
  expect(archive().regressions).toHaveLength(1);
});

test('rejects a conflicting artifact kind for a retained run attempt', async () => {
  const bundle = ciBundle();
  await reconcile([bundle]);
  const conflicting = { ...bundle, item: { ...bundle.item,
    name: `k6-execution-evidence-${bundle.item.workflow_run.id}-1` } };
  await expect(reconcile([conflicting])).rejects.toThrow('Conflicting retained artifact');
});

for (const sources of [['playwright'], ['k6'], []] as ('playwright' | 'k6')[][]) {
  test('projects explicit missing components for ' + (sources.join(', ') || 'neither component'), async () => {
    const bundle = ciBundle(fixture(ciProvenance()), sources);
    await reconcile([bundle]);
    const group = project().fullRegressions?.[0];
    expect(group?.lastCompleteId).toBeNull();
    expect(group?.regressions[0].completeness).toBe(sources.length ? 'partial' : 'missing');
    const absent = group?.regressions[0].components.filter(component => !sources.includes(component.source));
    expect(absent?.every(component => component.executionStatus === null && component.coverage.missing === component.coverage.expected &&
      component.capabilities.every(capability => capability.outcomes === null))).toBe(true);
  });
}

test('shows a complete failed regression without confusing coverage with passing', async () => {
  const data = fixture(ciProvenance());
  data.playwright.capabilities[0].results[0].outcome = 'failed';
  data.playwright.capabilities[0].results[0].attempts[0].status = 'failed';
  await reconcile([ciBundle(data)]);
  const group = project().fullRegressions?.[0];
  expect(group?.lastCompleteId).toEqual(data.plan.regressionId);
  const functional = group?.regressions[0].components[0].capabilities;
  expect(functional?.find(capability => capability.capabilityId === 'standalone-ui')?.outcomes)
    .toMatchObject({ failed: 1, passed: 2 });
});

test('preserves independent latest-attempt and last-complete pointers by origin', async () => {
  const first = fixture();
  approvedLocal(first);
  const second = fixture();
  approvedLocal(second, ['playwright'], laterFinish);
  const remote = ciBundle();
  await reconcile([remote]);
  const groups = project().fullRegressions;
  expect(groups).toHaveLength(2);
  expect(groups?.[0]).toMatchObject({ origin: 'local', latestAttemptId: second.plan.regressionId, lastCompleteId: first.plan.regressionId });
  expect(groups?.[1]).toMatchObject({ origin: 'github-actions', latestAttemptId: remote.data.plan.regressionId, lastCompleteId: remote.data.plan.regressionId });
});

test('keeps an empty full-regression history for older independent-only archives', async () => {
  await reconcile([independentBundle()]);
  expect(project().fullRegressions).toEqual([]);
  expect(project().capabilities.find(capability => capability.capabilityId === 'standalone-ui')?.groups).toHaveLength(1);
});

test('does not publish dirty CI regression data but retains unrelated eligible evidence', async () => {
  const bundle = ciBundle(dirtyFixture());
  expect(await reconcile([bundle, bundle, independentBundle()])).toMatchObject({ added: 1, excludedDirtyFramework: ['111'] });
  expect(archive().regressions).toEqual([]);
  expect(archive().records).toHaveLength(1);
});

for (const dirtyFirst of [true, false]) {
  test('rejects reuse of an excluded regression reservation even when a component is missing, dirty first: ' + dirtyFirst, async () => {
    const data = dirtyFixture();
    const bundle = ciBundle(data, ['playwright']);
    const ordinary = independentBundle(data.performance.executionId);
    await expect(reconcile(dirtyFirst ? [bundle, ordinary] : [ordinary, bundle])).rejects.toThrow('Duplicate execution identifier');
    expect(archive().regressions).toEqual([]);
    expect(archive().records).toEqual([]);
  });
}

test('prevents independent local admission from filling a reserved missing identity', () => {
  const data = fixture();
  approvedLocal(data, ['k6']);
  const evidence = createSemanticPlaywrightEvidence();
  evidence.executionId = data.playwright.executionId;
  evidence.provenance = data.plan.provenance;
  const directory = join(root, randomUUID());
  expect(writeExecutionEvidence(evidence, data.plan.inventory, directory).written).toBe(true);
  const record = prepareHistoryRecord(directory, evidence.executionId, data.plan.inventory, local, repositoryId, admittedAt);
  if (!record.valid) throw new Error(record.code);
  expect(appendIndependentToCombinedHistory(root, record.record, repositoryId)).toMatchObject({ valid: false, code: 'EXECUTION_CONFLICT' });
  expect(archive().records).toEqual([]);
});

test('rejects cross-archive reuse of a retained missing component in CI', async () => {
  const data = fixture(ciProvenance());
  await reconcile([ciBundle(data, ['playwright'])]);
  await expect(reconcile([independentBundle(data.performance.executionId)])).rejects.toThrow('Duplicate execution identifier');
  expect(archive().records).toEqual([]);
});

test('does not append valid independent evidence when a later coordinated candidate fails reference validation', async () => {
  const data = fixture(ciProvenance());
  data.plan.inventory.browserstack.pop();
  const invalid = ciBundle(data);
  await expect(reconcile([independentBundle(), invalid])).rejects.toThrow('REFERENCE_MISMATCH');
  expect(archive().records).toEqual([]);
  expect(archive().regressions).toEqual([]);
});

test('rejects an altered coordinated archive before extraction or discovery', async () => {
  const bundle = ciBundle();
  await expect(reconcile([bundle], { async download() { return Buffer.from('tampered'); } }))
    .rejects.toThrow('digest mismatch');
  expect(calls).not.toContain('unpack-full-regression');
  expect(calls).not.toContain('reference');
});

test('ignores non-main coordinated artifacts and unrelated native reports', () => {
  const { item } = ciBundle();
  expect(classifyGitHubArtifact({ ...item, workflow_run: { ...item.workflow_run, head_branch: 'feature' } }, repositoryId)).toEqual({ status: 'ignored' });
  expect(classifyGitHubArtifact({ ...item, name: 'full-regression-playwright-report' }, repositoryId)).toEqual({ status: 'ignored' });
});

test('does not promote a cancelled or PR coordinated run to publication', async () => {
  const bundle = ciBundle();
  const base = adapters([bundle]);
  for (const change of [{ conclusion: 'cancelled' }, { event: 'pull_request' }]) {
    expect(await reconcile([bundle], {
      async getRun(candidate) { return { ...await base.getRun(candidate) as object, ...change }; },
    })).toMatchObject({ added: 0, ignored: 1 });
  }
  expect(calls).not.toContain('download');
});
