import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

import { writeExecutionEvidence } from '../../../evidence/capture/write-evidence';
import { createTestId } from '../../../evidence/inventory/test-identity';
import { ingestExecutionEvidence } from '../../../evidence/ingestion/ingest-evidence';
import { buildTrendIndex } from '../../../evidence/trends/build-trend-index';
import {
  classifyGitHubArtifact, matchesGitHubWorkflow, observeGitHubRun,
} from '../../../evidence/publication/github-artifacts';
import {
  checkPublicationEligibility, TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW, type CiPublicationAuthority,
} from '../../../evidence/publication/publication-policy';
import { reconcileCiPublication, type PublicationAdapters } from '../../../evidence/publication/reconcile-ci';
import { matchPublishedEvidence } from '../../../evidence/self-service/published-evidence';
import { projectPublicationHistory, readPublicationHistory } from '../../../evidence/publication/publication-history';
import { listFunctionalSelections, TARGETED_FUNCTIONAL_WORKFLOW_NAME } from '../../../evidence/self-service/execution-contract';
import { isAllowedFunctionalScope } from '../../../evidence/self-service/functional-scope';
import {
  buildTargetedFunctionalPlan, requireTargetedFunctionalContext, selectedBrowsers, verifyTargetedCapture,
  verifyTargetedDiscovery,
} from '../../../evidence/self-service/targeted-functional';
import { createSemanticInventory, createSemanticPlaywrightEvidence } from './fixtures/semantic-evidence';

const REPO = '1466991328';
const SHA = 'a'.repeat(40);
const DATE = '2026-12-29T18:00:00.000Z';
const workflow = TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW;
const bytes = Buffer.from('verified targeted archive bytes');
const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

const environment = {
  GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main',
  GITHUB_WORKFLOW: TARGETED_FUNCTIONAL_WORKFLOW_NAME, GITHUB_SHA: SHA, GITHUB_RUN_ID: '12345',
  GITHUB_RUN_ATTEMPT: '2', SELF_SERVICE_SELECTION: 'standalone-ui-chromium',
};

function inventoryWithCombined() {
  const inventory = createSemanticInventory();
  for (const [title, capabilityId] of [
    ['UI API only', 'combined-ui-api'], ['UI API DB', 'combined-ui-api-database'],
  ] as const) {
    const file = 'tests/combined/example.spec.ts';
    inventory.playwright.push({
      source: 'playwright', project: 'combined-chromium', capabilityId,
      file, titlePath: [title], testId: createTestId(file, [title]),
    });
  }
  return inventory;
}

function targetedEvidence() {
  const evidence = createSemanticPlaywrightEvidence();
  evidence.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'] };
  evidence.provenance = {
    origin: 'github-actions', workflow: workflow.name, eventName: workflow.event, ref: 'refs/heads/main',
    runId: '12345', runAttempt: 2,
    framework: { commitSha: SHA, workingTreeState: 'clean' },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' },
  };
  return evidence;
}

function authority(): CiPublicationAuthority {
  return {
    kind: 'ci',
    run: { id: '12345', attempt: 2, repositoryId: REPO, headRepositoryId: REPO, headBranch: 'main',
      headSha: SHA, workflowName: workflow.name, workflowPath: workflow.path,
      event: workflow.event, status: 'completed', conclusion: 'success' },
    artifact: { id: '56789', name: `${workflow.artifactPrefix}-12345-2`, runId: '12345',
      repositoryId: REPO, headRepositoryId: REPO, headBranch: 'main', headSha: SHA, expired: false,
      digest, downloadedDigest: digest },
  };
}

function artifact() {
  return {
    id: 56789, name: authority().artifact.name, size_in_bytes: bytes.length, expired: false, digest,
    workflow_run: { id: 12345, repository_id: +REPO, head_repository_id: +REPO, head_branch: 'main', head_sha: SHA },
  };
}

function runObservation() {
  return {
    id: 12345, run_attempt: 2, name: workflow.name, path: workflow.path, head_branch: 'main', head_sha: SHA,
    workflow_id: 123, repository: { id: +REPO }, head_repository: { id: +REPO },
    status: 'completed', conclusion: 'success', event: workflow.event,
  };
}

test('validates the exact workflow context and allowlisted selection', () => {
  expect(requireTargetedFunctionalContext(environment)).toBe('standalone-ui-chromium');
  for (const modification of [
    { GITHUB_ACTIONS: 'false' }, { GITHUB_REF: 'refs/heads/feature' }, { GITHUB_REF: 'refs/tags/main' },
    { GITHUB_EVENT_NAME: 'push' }, { GITHUB_WORKFLOW: 'Playwright Tests' },
    { GITHUB_RUN_ATTEMPT: '0' }, { GITHUB_SHA: 'unknown' }, { SELF_SERVICE_SELECTION: '--grep=.*' },
  ]) {
    expect(() => requireTargetedFunctionalContext({ ...environment, ...modification })).toThrow();
  }
});

test('installs only selected browser engines and no browsers for API/database scopes', () => {
  for (const { selection, projects } of listFunctionalSelections()) {
    expect(selectedBrowsers(selection)).toEqual(
      projects.filter(project => project !== 'api' && project !== 'database').map(project => project.replace('combined-', '')),
    );
  }
});

test('builds an exact project-only command for standalone capabilities', () => {
  const plan = buildTargetedFunctionalPlan('standalone-ui-chromium', createSemanticInventory());
  expect(plan.args).toEqual(['test', '--config=playwright.evidence.config.ts', '--forbid-only', '--no-deps', '--project=chromium']);
  expect(plan.scope).toEqual({ source: 'playwright', mode: 'targeted', projects: ['chromium'] });
});

test('uses the real Playwright list-only command to isolate both combined capabilities', () => {
  const directory = mkdtempSync(join(tmpdir(), 'targeted-discovery-'));
  try {
    symlinkSync(realpathSync(resolve('node_modules')), join(directory, 'node_modules'), 'dir');
    mkdirSync(join(directory, 'tests/combined'), { recursive: true });
    writeFileSync(join(directory, 'playwright.evidence.config.ts'), `
      import { defineConfig } from '@playwright/test';
      export default defineConfig({ testDir: './tests', projects: [{ name: 'combined-chromium' }] });
    `);
    writeFileSync(join(directory, 'tests/combined/example.spec.ts'), `
      import { test } from '@playwright/test';
      test('UI API only', { tag: '@combined-ui-api' }, () => { throw new Error('must not execute'); });
      test('UI API DB', { tag: '@combined-ui-api-database' }, () => { throw new Error('must not execute'); });
    `);
    for (const capability of ['combined-ui-api', 'combined-ui-api-database']) {
      const plan = buildTargetedFunctionalPlan(`${capability}-chromium`, inventoryWithCombined());
      const stdout = execFileSync(process.execPath, [
        require.resolve('@playwright/test/cli'), ...plan.args, '--list',
        `--reporter=${resolve('reporters/targeted-functional-discovery.reporter.ts')}`,
      ], { cwd: directory, encoding: 'utf8', timeout: 15_000 });
      const discovered = JSON.parse(stdout);
      expect(discovered).toHaveLength(1);
      expect(() => verifyTargetedDiscovery(plan, discovered)).not.toThrow();
      expect(discovered[0].testId).toEqual(plan.expected[0].testId);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('preflight rejects under-selection, duplicates and cross-capability discovery', () => {
  const inventory = inventoryWithCombined();
  const plan = buildTargetedFunctionalPlan('combined-ui-api-chromium', inventory);
  const discovered = inventory.playwright.filter(entry => entry.project === 'combined-chromium').map(entry => ({
    ...entry, nativeId: entry.testId, tags: [`@${entry.capabilityId}`],
  }));
  expect(() => verifyTargetedDiscovery(plan, [discovered[0]])).not.toThrow();
  for (const invalid of [[], discovered, [discovered[0], discovered[0]], [discovered[1]]]) {
    expect(() => verifyTargetedDiscovery(plan, invalid)).toThrow();
  }
});

test('accepts only exact allowlisted scopes, not arbitrary partial or mixed selections', () => {
  const inventory = inventoryWithCombined();
  for (const selection of ['standalone-ui-chromium', 'combined-ui-api-chromium', 'combined-ui-api-database-chromium']) {
    expect(isAllowedFunctionalScope(buildTargetedFunctionalPlan(selection, inventory).scope, inventory)).toBe(true);
  }
  const standalone = buildTargetedFunctionalPlan('standalone-ui-chromium', inventory);
  expect(isAllowedFunctionalScope({ ...standalone.scope, testIds: standalone.expected.map(entry => entry.testId) }, inventory)).toBe(false);
  const combined = buildTargetedFunctionalPlan('combined-ui-api-chromium', inventory);
  expect(isAllowedFunctionalScope({ ...combined.scope, testIds: undefined }, inventory)).toBe(false);
  expect(isAllowedFunctionalScope({
    ...combined.scope, testIds: inventory.playwright.filter(entry => entry.project === 'combined-chromium').map(entry => entry.testId),
  }, inventory)).toBe(false);
});

test('verifies exact run provenance and scope of the captured evidence before upload', () => {
  const evidence = targetedEvidence();
  const indexed = buildTrendIndex([{ evidence, inventory: createSemanticInventory() }]);
  if (!indexed.valid) throw new Error('Invalid evidence fixture');
  const summary = indexed.aggregation.executions[0];
  const scope = evidence.scope;
  if (scope.mode !== 'targeted') throw new Error('Expected targeted fixture');
  expect(() => verifyTargetedCapture(summary, scope, environment)).not.toThrow();
  expect(() => verifyTargetedCapture(summary, { ...scope, projects: ['firefox'] }, environment)).toThrow();
  expect(() => verifyTargetedCapture(summary, scope, { ...environment, GITHUB_RUN_ATTEMPT: '3' })).toThrow();
  expect(() => verifyTargetedCapture({ ...summary, regressionId: 'other-run' }, scope, environment)).toThrow();
});

test('admits validated targeted evidence from the exact new manual workflow, including failed outcomes', () => {
  const a = authority();
  for (const conclusion of ['success', 'failure']) {
    a.run.conclusion = conclusion;
    expect(checkPublicationEligibility(targetedEvidence(), a, REPO, createSemanticInventory())).toEqual({ eligible: true });
  }
  expect(checkPublicationEligibility(targetedEvidence(), a, REPO)).toEqual({ eligible: false, reason: 'UNSUPPORTED_CI_SCOPE' });
});

test('rejects unsupported targeted scopes even with otherwise trusted workflow authority', () => {
  const evidence = targetedEvidence();
  const inventory = createSemanticInventory();
  evidence.scope = { source: 'playwright', mode: 'full' };
  expect(checkPublicationEligibility(evidence, authority(), REPO, inventory)).toEqual({ eligible: false, reason: 'UNSUPPORTED_CI_SCOPE' });
  evidence.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'], testIds: [inventory.playwright[0].testId] };
  expect(checkPublicationEligibility(evidence, authority(), REPO, inventory)).toEqual({ eligible: false, reason: 'UNSUPPORTED_CI_SCOPE' });
});

test('does not admit targeted evidence through the ordinary Playwright push workflow', () => {
  const evidence = targetedEvidence();
  if (evidence.provenance.origin !== 'github-actions') throw new Error('Expected CI fixture');
  evidence.provenance.workflow = 'Playwright Tests';
  evidence.provenance.eventName = 'push';
  const a = authority();
  Object.assign(a.run, { workflowName: 'Playwright Tests', workflowPath: '.github/workflows/playwright.yml', event: 'push' });
  a.artifact.name = 'playwright-execution-evidence-12345-2';
  expect(checkPublicationEligibility(evidence, a, REPO, createSemanticInventory())).toEqual({ eligible: false, reason: 'UNSUPPORTED_CI_SCOPE' });
});

test('rejects wrong targeted event, workflow path, artifact prefix and rerun identity', () => {
  for (const [modify, reason] of [
    [(a: CiPublicationAuthority) => { a.run.event = 'push'; }, 'UNSUPPORTED_CI_WORKFLOW'],
    [(a: CiPublicationAuthority) => { a.run.workflowPath = '.github/workflows/playwright.yml'; }, 'UNSUPPORTED_CI_WORKFLOW'],
    [(a: CiPublicationAuthority) => { a.artifact.name = 'playwright-execution-evidence-12345-2'; }, 'CI_ARTIFACT_MISMATCH'],
    [(a: CiPublicationAuthority) => { a.run.attempt = 1; }, 'CI_RUN_MISMATCH'],
  ] as const) {
    const a = authority();
    modify(a);
    expect(checkPublicationEligibility(targetedEvidence(), a, REPO, createSemanticInventory())).toEqual({ eligible: false, reason });
  }
});

test('recognises the distinct targeted artifact without changing its Playwright evidence source', () => {
  const classified = classifyGitHubArtifact(artifact(), REPO);
  if (classified.status !== 'candidate') throw new Error('Expected targeted candidate');
  expect(classified.candidate.source).toBe('playwright');
  expect(observeGitHubRun(classified.candidate, runObservation())).toMatchObject({ status: 'ready', run: authority().run });
  expect(matchesGitHubWorkflow(classified.candidate, '123', { id: 123, name: workflow.name, path: workflow.path })).toBe(true);
  expect(matchesGitHubWorkflow(classified.candidate, '123', { id: 123, name: 'Playwright Tests', path: '.github/workflows/playwright.yml' })).toBe(false);
  expect(observeGitHubRun(classified.candidate, { ...runObservation(), event: 'push' })).toEqual({ status: 'ignored' });
  expect(observeGitHubRun(classified.candidate, { ...runObservation(), name: 'Other workflow' })).toMatchObject({ status: 'rejected' });
});

test('ignores targeted artifacts from feature branches and forks before download', () => {
  const a = artifact();
  for (const change of [{ head_branch: 'feat/94' }, { head_repository_id: 999 }]) {
    expect(classifyGitHubArtifact({ ...a, workflow_run: { ...a.workflow_run, ...change } }, REPO)).toEqual({ status: 'ignored' });
  }
});

for (const name of [workflow.name, 'Self-service 3f740854-b708-481d-8367-e6c4a3647656']) {
  test(`reconciles, retains and projects targeted evidence for run name: ${name}`, async () => {
    const directory = mkdtempSync(join(tmpdir(), 'targeted-publication-'));
    try {
      const pair = join(directory, 'pair'), records = join(directory, 'records');
      mkdirSync(records);
      const evidence = targetedEvidence(), reference = createSemanticInventory();
      expect(writeExecutionEvidence(evidence, reference, pair).written).toBe(true);
      expect(ingestExecutionEvidence(pair, [evidence.executionId], {
        mode: 'reference-checked', references: new Map([[evidence.executionId, reference]]),
      }).valid).toBe(true);
      let downloads = 0;
      const adapters: PublicationAdapters = {
        async listArtifacts() { return [artifact()]; },
        async getRun() { return { ...runObservation(), name }; },
        async getWorkflow() { return { id: 123, name: workflow.name, path: workflow.path }; },
        isVerifiedMainAncestor() { return true; },
        async download() { downloads++; return bytes; },
        unpack() { return { directory: pair, executionId: evidence.executionId, dispose() {} }; },
        discoverReference() { return reference; },
      };
      expect(await reconcileCiPublication(records, REPO, adapters, DATE)).toMatchObject({ added: 1 });
      expect(await reconcileCiPublication(records, REPO, adapters, DATE)).toMatchObject({ added: 0, retained: 1 });
      expect(downloads).toBe(1);
      expect(readPublicationHistory(records, REPO)).toMatchObject({ valid: true, records: [{ evidence }] });
      const projected = projectPublicationHistory(records, REPO, DATE);
      if (!projected.valid) throw Error('Targeted evidence was not projected');
      expect(matchPublishedEvidence(projected.dashboard,
        { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
        { runId: '12345', attempt: 2, headSha: SHA, status: 'completed', conclusion: 'success',
          workflowUrl: 'https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/12345' },
      )).toMatchObject({ kind: 'published', completeness: 'complete', headlines: [
        { kind: 'functional', selected: 1, passed: 1, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
      ] });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('keeps the workflow choices, main guard and artifact trigger aligned with the contract', () => {
  const yaml = readFileSync('.github/workflows/targeted-functional.yml', 'utf8');
  const options = [...yaml.matchAll(/^          - ([a-z-]+)$/gm)].map(match => match[1]);
  expect(options).toEqual(listFunctionalSelections().map(entry => entry.selection));
  expect(yaml).toContain("github.ref == 'refs/heads/main'");
  expect(yaml).toContain('contents: read');
  expect(yaml).toContain('SELF_SERVICE_SELECTION: ${{ inputs.selection }}');
  expect(yaml.match(/\$\{\{ inputs\.selection \}\}/g)).toHaveLength(1);
  expect(yaml).toContain(`name: ${workflow.artifactPrefix}-`);
  expect(yaml).toContain("steps.verify_evidence.outcome == 'success'");
  expect(readFileSync('.github/workflows/pages.yml', 'utf8')).toContain(workflow.name);
});
