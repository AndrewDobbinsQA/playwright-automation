import { expect, test } from '@playwright/test';

import {
  checkPublicationEligibility,
  CI_PUBLICATION_WORKFLOWS,
  type CiPublicationAuthority,
  type PublicationDenial,
} from '../../../evidence/publication/publication-policy';
import type { ExecutionEvidence } from '../../../evidence/types/execution-evidence';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';

const REPOSITORY = '1466991328';
const SHA = 'a'.repeat(40);
const DIGEST = `sha256:${'c'.repeat(64)}`;

function ciExecution(source: ExecutionEvidence['source'] = 'playwright'): ExecutionEvidence {
  const evidence = source === 'playwright' ? createPlaywrightEvidence()
    : source === 'browserstack' ? createBrowserStackEvidence()
      : createPerformanceEvidence();
  if (evidence.source === 'playwright') evidence.scope = { source: 'playwright', mode: 'full' };
  if (evidence.source === 'k6') evidence.scope = { source: 'k6', mode: 'full' };
  const workflow = CI_PUBLICATION_WORKFLOWS[source];
  evidence.provenance = {
    origin: 'github-actions',
    framework: { commitSha: SHA, workingTreeState: 'clean' },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' },
    workflow: workflow.name,
    runId: '12345',
    runAttempt: 2,
    ref: 'refs/heads/main',
    eventName: workflow.event,
  };
  return evidence;
}

function ciAuthority(source: ExecutionEvidence['source'] = 'playwright'): CiPublicationAuthority {
  const workflow = CI_PUBLICATION_WORKFLOWS[source];
  return {
    kind: 'ci',
    run: {
      id: '12345', attempt: 2, repositoryId: REPOSITORY, headRepositoryId: REPOSITORY,
      headBranch: 'main', headSha: SHA, workflowName: workflow.name,
      workflowPath: workflow.path, event: workflow.event, status: 'completed', conclusion: 'success',
    },
    artifact: {
      id: '56789', name: `${workflow.artifactPrefix}-12345-2`, runId: '12345',
      repositoryId: REPOSITORY, headRepositoryId: REPOSITORY, headBranch: 'main', headSha: SHA,
      expired: false, digest: DIGEST, downloadedDigest: DIGEST,
    },
  };
}

test.describe('Publication eligibility', () => {
  for (const source of ['playwright', 'browserstack', 'k6'] as const) {
    test(`admits trusted main ${source} evidence with matched metadata and digest`, () => {
      expect(checkPublicationEligibility(ciExecution(source), ciAuthority(source), REPOSITORY))
        .toEqual({ eligible: true });
    });
  }

  test('retains a failed main CI run when the evidence itself has validated', () => {
    const authority = ciAuthority();
    authority.run.conclusion = 'failure';
    expect(checkPublicationEligibility(ciExecution(), authority, REPOSITORY)).toEqual({ eligible: true });
  });

  test('does not confuse an incomplete or interrupted execution with untrusted provenance', () => {
    const evidence = ciExecution();
    evidence.executionStatus = 'interrupted';
    evidence.completeness = 'partial';
    const authority = ciAuthority();
    authority.run.conclusion = 'failure';
    expect(checkPublicationEligibility(evidence, authority, REPOSITORY)).toEqual({ eligible: true });
  });

  test('requires explicit approval for local evidence', () => {
    const evidence = createPlaywrightEvidence();
    for (const authority of [undefined, {}, { kind: 'local' }, { kind: 'local', explicitlyApproved: false }, ciAuthority()]) {
      expect(checkPublicationEligibility(evidence, authority, REPOSITORY)).toEqual({
        eligible: false, reason: 'LOCAL_APPROVAL_REQUIRED',
      });
    }
    expect(checkPublicationEligibility(evidence, { kind: 'local', explicitlyApproved: true }, REPOSITORY))
      .toEqual({ eligible: true });
  });

  test('cannot override the CI trust boundary with local approval', () => {
    expect(checkPublicationEligibility(ciExecution(), { kind: 'local', explicitlyApproved: true }, REPOSITORY))
      .toEqual({ eligible: false, reason: 'CI_AUTHORITY_REQUIRED' });
  });

  test('does not make a dirty framework checkout publishable through explicit approval', () => {
    const evidence = createPlaywrightEvidence();
    evidence.provenance.framework.workingTreeState = 'dirty';
    expect(checkPublicationEligibility(evidence, { kind: 'local', explicitlyApproved: true }, REPOSITORY))
      .toEqual({ eligible: false, reason: 'UNVERIFIABLE_FRAMEWORK_REVISION' });
  });

  test('requires a known application checkout without claiming dirty applications are clean', () => {
    const evidence = ciExecution();
    expect(checkPublicationEligibility(evidence, ciAuthority(), REPOSITORY)).toEqual({ eligible: true });
    expect(evidence.provenance.application.workingTreeState).toBe('dirty');
    evidence.provenance.application = { commitSha: null, workingTreeState: 'unknown' };
    expect(checkPublicationEligibility(evidence, ciAuthority(), REPOSITORY))
      .toEqual({ eligible: false, reason: 'UNVERIFIABLE_APPLICATION_REVISION' });
  });

  const evidenceCases: [string, PublicationDenial, (evidence: ExecutionEvidence) => void][] = [
    ['dirty framework', 'UNVERIFIABLE_FRAMEWORK_REVISION', e => { e.provenance.framework.workingTreeState = 'dirty'; }],
    ['unknown framework', 'UNVERIFIABLE_FRAMEWORK_REVISION', e => { e.provenance.framework = { commitSha: null, workingTreeState: 'unknown' }; }],
    ['unknown application tree state', 'UNVERIFIABLE_APPLICATION_REVISION', e => { e.provenance.application.workingTreeState = 'unknown'; }],
    ['PR merge ref despite trusted-looking run metadata', 'UNTRUSTED_CI_REF', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.ref = 'refs/pull/85/merge';
    }],
    ['feature branch ref', 'UNTRUSTED_CI_REF', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.ref = 'refs/heads/feature';
    }],
    ['PR event despite main ref', 'UNSUPPORTED_CI_WORKFLOW', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.eventName = 'pull_request';
    }],
    ['different workflow claim', 'UNSUPPORTED_CI_WORKFLOW', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.workflow = 'Other';
    }],
    ['different run ID', 'CI_RUN_MISMATCH', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.runId = '99999';
    }],
    ['different attempt', 'CI_RUN_MISMATCH', e => {
      if (e.provenance.origin === 'github-actions') e.provenance.runAttempt = 1;
    }],
    ['different framework SHA', 'CI_RUN_MISMATCH', e => { e.provenance.framework.commitSha = 'e'.repeat(40); }],
    ['unsupported targeted Playwright scope', 'UNSUPPORTED_CI_SCOPE', e => {
      if (e.source === 'playwright') e.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'] };
    }],
  ];

  for (const [name, reason, modify] of evidenceCases) {
    test(`rejects ${name}`, () => {
      const evidence = ciExecution();
      modify(evidence);
      expect(checkPublicationEligibility(evidence, ciAuthority(), REPOSITORY)).toEqual({ eligible: false, reason });
    });
  }

  const authorityCases: [string, PublicationDenial, (authority: CiPublicationAuthority) => void][] = [
    ['forked head repository', 'UNTRUSTED_CI_REPOSITORY', a => { a.run.headRepositoryId = '999'; }],
    ['wrong source repository', 'UNTRUSTED_CI_REPOSITORY', a => { a.run.repositoryId = '999'; }],
    ['feature branch run', 'UNTRUSTED_CI_REF', a => { a.run.headBranch = 'feature'; }],
    ['wrong workflow filename', 'UNSUPPORTED_CI_WORKFLOW', a => { a.run.workflowPath = '.github/workflows/other.yml'; }],
    ['wrong workflow event', 'UNSUPPORTED_CI_WORKFLOW', a => { a.run.event = 'pull_request'; }],
    ['wrong workflow name', 'UNSUPPORTED_CI_WORKFLOW', a => { a.run.workflowName = 'Other Tests'; }],
    ['unfinished run', 'CI_RUN_NOT_TERMINAL', a => { a.run.status = 'in_progress'; }],
    ['cancelled run', 'CI_RUN_NOT_TERMINAL', a => { a.run.conclusion = 'cancelled'; }],
    ['invalid run identity', 'CI_RUN_MISMATCH', a => { a.run.id = '01'; }],
    ['wrong run attempt', 'CI_RUN_MISMATCH', a => { a.run.attempt = 1; }],
    ['wrong run SHA', 'CI_RUN_MISMATCH', a => { a.run.headSha = 'd'.repeat(40); }],
    ['raw diagnostic artifact', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.name = 'playwright-report'; }],
    ['artifact from another attempt', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.name = 'playwright-execution-evidence-12345-1'; }],
    ['artifact from another run', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.runId = '99999'; }],
    ['artifact from another repository', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.repositoryId = '999'; }],
    ['artifact from a fork', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.headRepositoryId = '999'; }],
    ['artifact from a feature branch', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.headBranch = 'feature'; }],
    ['artifact from a different revision', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.headSha = 'd'.repeat(40); }],
    ['expired artifact', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.expired = true; }],
    ['invalid artifact identity', 'CI_ARTIFACT_MISMATCH', a => { a.artifact.id = 'invalid'; }],
    ['missing or malformed digest', 'CI_ARTIFACT_DIGEST_MISMATCH', a => { a.artifact.digest = ''; }],
    ['modified downloaded bytes', 'CI_ARTIFACT_DIGEST_MISMATCH', a => { a.artifact.downloadedDigest = `sha256:${'d'.repeat(64)}`; }],
  ];

  for (const [name, reason, modify] of authorityCases) {
    test(`rejects ${name}`, () => {
      const authority = ciAuthority();
      modify(authority);
      expect(checkPublicationEligibility(ciExecution(), authority, REPOSITORY)).toEqual({ eligible: false, reason });
    });
  }

  test('requires the trusted repository identity to be supplied independently', () => {
    expect(checkPublicationEligibility(ciExecution(), ciAuthority(), '')).toEqual({
      eligible: false, reason: 'UNTRUSTED_CI_REPOSITORY',
    });
  });
});
