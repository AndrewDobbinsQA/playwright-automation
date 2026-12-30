import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

import {
  classifyGitHubArtifact, matchesGitHubWorkflow, observeGitHubRun, verifyDownloadedArtifact,
  type CiArtifactCandidate,
} from '../../../evidence/publication/github-artifacts';
import { CI_PUBLICATION_WORKFLOWS, FULL_REGRESSION_CI_PUBLICATION_WORKFLOW, TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW } from '../../../evidence/publication/publication-policy';

const repositoryId = '1466991328';
const sha = 'a'.repeat(40);
const bytes = Buffer.from('example ZIP bytes');

function artifact(source: keyof typeof CI_PUBLICATION_WORKFLOWS = 'browserstack') {
  return {
    id: 56789,
    name: `${source}-execution-evidence-12345-2`,
    expired: false,
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
    size_in_bytes: bytes.length,
    workflow_run: { id: 12345, repository_id: +repositoryId, head_repository_id: +repositoryId, head_branch: 'main', head_sha: sha },
  };
}
function candidate(source: keyof typeof CI_PUBLICATION_WORKFLOWS = 'browserstack'): CiArtifactCandidate {
  const result = classifyGitHubArtifact(artifact(source), repositoryId);
  if (result.status !== 'candidate') throw new Error('Expected candidate');
  return result.candidate;
}
function run(source: keyof typeof CI_PUBLICATION_WORKFLOWS = 'browserstack') {
  const expected = CI_PUBLICATION_WORKFLOWS[source];
  return {
    id: 12345, run_attempt: 2, name: expected.name, path: expected.path, head_branch: 'main',
    head_sha: sha, workflow_id: 123, repository: { id: +repositoryId },
    head_repository: { id: +repositoryId }, event: expected.event, status: 'completed', conclusion: 'success',
  };
}

test.describe('Independent GitHub publication metadata', () => {
  for (const source of ['playwright', 'browserstack', 'k6'] as const) {
    test(`admits the exact main ${source} artifact and workflow attempt`, () => {
      const selected = candidate(source);
      const observed = observeGitHubRun(selected, run(source));
      expect(observed).toMatchObject({ status: 'ready', workflowId: '123', run: { id: '12345', attempt: 2 } });
      expect(matchesGitHubWorkflow(selected, '123', { id: 123, name: CI_PUBLICATION_WORKFLOWS[source].name,
        path: CI_PUBLICATION_WORKFLOWS[source].path })).toBe(true);
      expect(verifyDownloadedArtifact(selected, bytes)).toEqual(selected.artifact.digest);
    });
  }

  for (const [label, change] of [
    ['feature branch', { head_branch: 'feat/84' }],
    ['fork', { head_repository_id: 9876 }],
    ['other repository', { repository_id: 9876 }],
  ] as const) {
    test(`ignores a ${label} before requesting a download`, () => {
      const value = artifact();
      expect(classifyGitHubArtifact({ ...value, workflow_run: { ...value.workflow_run, ...change } }, repositoryId))
        .toEqual({ status: 'ignored' });
    });
  }

  test('ignores unrelated HTML and performance diagnostic artifacts', () => {
    for (const name of ['playwright-report', 'browserstack-report-chrome-homepage', 'performance-results']) {
      expect(classifyGitHubArtifact({ ...artifact(), name }, repositoryId)).toEqual({ status: 'ignored' });
    }
  });
  test('ignores expired artifacts and leaves retained history intact', () => {
    expect(classifyGitHubArtifact({ ...artifact(), expired: true }, repositoryId)).toEqual({ status: 'ignored' });
  });
  test('rejects a main artifact with absent or malformed digest', () => {
    for (const digest of [undefined, 'sha256:invalid', 'abc']) {
      expect(classifyGitHubArtifact({ ...artifact(), digest }, repositoryId)).toMatchObject({ status: 'rejected' });
    }
  });
  test('rejects an artifact whose name claims a different run', () => {
    expect(classifyGitHubArtifact({ ...artifact(), name: 'browserstack-execution-evidence-12346-2' }, repositoryId))
      .toMatchObject({ status: 'rejected' });
  });
  test('rejects an oversized main artifact before downloading', () => {
    expect(classifyGitHubArtifact({ ...artifact(), size_in_bytes: 64 * 1024 * 1024 }, repositoryId))
      .toMatchObject({ status: 'rejected' });
  });
  test('rejects malformed GitHub IDs rather than coercing them', () => {
    expect(classifyGitHubArtifact({ ...artifact(), id: '56789' }, repositoryId)).toMatchObject({ status: 'rejected' });
  });
  test('does not equate an unsuccessful main run with untrusted evidence', () => {
    expect(observeGitHubRun(candidate(), { ...run(), conclusion: 'failure' }))
      .toMatchObject({ status: 'ready', run: { conclusion: 'failure' } });
  });
  for (const event of ['pull_request', 'pull_request_target', 'push']) {
    test(`ignores BrowserStack runs from unsupported event ${event}`, () => {
      expect(observeGitHubRun(candidate(), { ...run(), event })).toEqual({ status: 'ignored' });
    });
  }
  test('ignores pending, cancelled and skipped workflow attempts', () => {
    for (const change of [{ status: 'in_progress' }, { conclusion: 'cancelled' }, { conclusion: 'skipped' }]) {
      expect(observeGitHubRun(candidate(), { ...run(), ...change })).toEqual({ status: 'ignored' });
    }
  });
  test('rejects an attempt number or head revision mismatch', () => {
    for (const change of [{ run_attempt: 3 }, { head_sha: 'b'.repeat(40) }]) {
      expect(observeGitHubRun(candidate(), { ...run(), ...change })).toMatchObject({ status: 'rejected' });
    }
  });
  test('rejects a workflow ID, name or path mismatch', () => {
    const selected = candidate();
    const expected = { id: 123, name: 'BrowserStack Tests', path: '.github/workflows/browserstack.yml' };
    for (const change of [{ id: 124 }, { name: 'Other' }, { path: '.github/workflows/other.yml' }]) {
      expect(matchesGitHubWorkflow(selected, '123', { ...expected, ...change })).toBe(false);
    }
  });
  test('rejects different or empty downloaded bytes', () => {
    expect(verifyDownloadedArtifact(candidate(), Buffer.from('different ZIP bytes'))).toBeNull();
    expect(verifyDownloadedArtifact(candidate(), Buffer.alloc(0))).toBeNull();
  });
});

test.describe('Self-service custom run names', () => {
  const title = 'Self-service 3f740854-b708-481d-8367-e6c4a3647656';
  for (const [source, workflow] of [
    ['targeted-functional', TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW],
    ['browserstack', CI_PUBLICATION_WORKFLOWS.browserstack],
    ['k6', CI_PUBLICATION_WORKFLOWS.k6],
    ['full-regression', FULL_REGRESSION_CI_PUBLICATION_WORKFLOW],
  ] as const) {
    test(`accepts the exact self-service title only with the correct ${source} workflow identity`, () => {
      const result = classifyGitHubArtifact({ ...artifact(), name: `${source}-execution-evidence-12345-2` }, repositoryId);
      expect(result.status).toBe('candidate');
      if (result.status !== 'candidate') throw Error('Expected candidate');
      const selected = result.candidate;
      const attempt = { ...run(), name: title, path: workflow.path, event: workflow.event };
      expect(observeGitHubRun(selected, attempt)).toMatchObject({
        status: 'ready', workflowId: '123', run: { workflowName: workflow.name, workflowPath: workflow.path },
      });
      const definition = { id: 123, name: workflow.name, path: workflow.path };
      expect(matchesGitHubWorkflow(selected, '123', definition)).toBe(true);
      expect(matchesGitHubWorkflow(selected, '123', { ...definition, name: title })).toBe(false);
      expect(matchesGitHubWorkflow(selected, '123', { ...definition, id: 124 })).toBe(false);
      for (const invalid of [
        { name: 'Self-service arbitrary' },
        { name: title + '\n' },
        { name: title.replace('-481d-', '-181d-') },
        { name: 'Another workflow' },
        { path: '.github/workflows/other.yml' },
        { run_attempt: 3 },
        { head_sha: 'b'.repeat(40) },
      ]) expect(observeGitHubRun(selected, { ...attempt, ...invalid })).toMatchObject({ status: 'rejected' });
    });
  }
  test('does not accept a custom self-service title on a push-only workflow', () => {
    expect(observeGitHubRun(candidate('playwright'), { ...run('playwright'), name: title }))
      .toMatchObject({ status: 'rejected' });
  });
});
