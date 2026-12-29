import { FULL_REGRESSION_WORKFLOW, type FullRegressionManifest } from '../regression/types';
import type { ExecutionProvenance } from '../types/provenance';
import type { ExecutionEvidence } from '../types/execution-evidence';
import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  TARGETED_FUNCTIONAL_ARTIFACT_PREFIX, TARGETED_FUNCTIONAL_WORKFLOW_ID, TARGETED_FUNCTIONAL_WORKFLOW_NAME,
} from '../self-service/execution-contract';
import { isAllowedFunctionalScope } from '../self-service/functional-scope';

export const CI_PUBLICATION_WORKFLOWS = {
  playwright: {
    name: 'Playwright Tests',
    path: '.github/workflows/playwright.yml',
    event: 'push',
    scope: 'full',
    artifactPrefix: 'playwright-execution-evidence',
  },
  browserstack: {
    name: 'BrowserStack Tests',
    path: '.github/workflows/browserstack.yml',
    event: 'workflow_dispatch',
    scope: 'targeted',
    artifactPrefix: 'browserstack-execution-evidence',
  },
  k6: {
    name: 'API Performance Tests',
    path: '.github/workflows/performance.yml',
    event: 'workflow_dispatch',
    scope: 'full',
    artifactPrefix: 'k6-execution-evidence',
  },
} as const;

export const TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW = {
  name: TARGETED_FUNCTIONAL_WORKFLOW_NAME,
  path: `.github/workflows/${TARGETED_FUNCTIONAL_WORKFLOW_ID}`,
  event: 'workflow_dispatch',
  artifactPrefix: TARGETED_FUNCTIONAL_ARTIFACT_PREFIX,
} as const;

export const FULL_REGRESSION_CI_PUBLICATION_WORKFLOW = {
  name: FULL_REGRESSION_WORKFLOW,
  path: '.github/workflows/full-regression.yml',
  event: 'workflow_dispatch',
  artifactPrefix: 'full-regression-execution-evidence',
} as const;

export interface LocalPublicationAuthority {
  kind: 'local';
  explicitlyApproved: true;
}

/**
 * Independent GitHub API observations and digest of the downloaded ZIP.
 * These must be supplied by the trusted publication orchestrator, never
 * inferred from the execution document or a user-supplied CI metadata file.
 */
export interface CiPublicationAuthority {
  kind: 'ci';
  run: {
    id: string;
    attempt: number;
    repositoryId: string;
    headRepositoryId: string;
    headBranch: string;
    headSha: string;
    workflowName: string;
    workflowPath: string;
    event: string;
    status: string;
    conclusion: string;
  };
  artifact: {
    id: string;
    name: string;
    runId: string;
    repositoryId: string;
    headRepositoryId: string;
    headBranch: string;
    headSha: string;
    expired: boolean;
    digest: string;
    downloadedDigest: string;
  };
}

export type PublicationAuthority = LocalPublicationAuthority | CiPublicationAuthority;
type PublicationExecution = Pick<ExecutionEvidence, 'source' | 'scope' | 'provenance'> & { regressionId?: string };

export type PublicationDenial =
  | 'COORDINATED_REGRESSION_REQUIRED'
  | 'UNVERIFIABLE_FRAMEWORK_REVISION'
  | 'UNVERIFIABLE_APPLICATION_REVISION'
  | 'LOCAL_APPROVAL_REQUIRED'
  | 'CI_AUTHORITY_REQUIRED'
  | 'UNTRUSTED_CI_REPOSITORY'
  | 'UNTRUSTED_CI_REF'
  | 'UNSUPPORTED_CI_WORKFLOW'
  | 'UNSUPPORTED_CI_SCOPE'
  | 'CI_RUN_NOT_TERMINAL'
  | 'CI_RUN_MISMATCH'
  | 'CI_ARTIFACT_MISMATCH'
  | 'CI_ARTIFACT_DIGEST_MISMATCH';

export type PublicationEligibility =
  | { eligible: true }
  | { eligible: false; reason: PublicationDenial };

function deny(reason: PublicationDenial): PublicationEligibility {
  return { eligible: false, reason };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positiveId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]*$/.exec(value)?.[0] === value;
}

function sha(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{40}$/.exec(value)?.[0] === value;
}

function digest(value: unknown): value is string {
  return typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.exec(value)?.[0] === value;
}

/**
 * Decide admissibility after structural, semantic and independent reference
 * inventory validation. Being complete or passing is not a trust decision.
 * Only the trusted caller can establish the source of authority observations.
 */
export function checkPublicationEligibility(
  execution: PublicationExecution,
  authority: unknown,
  trustedRepositoryId: string,
  referenceInventory?: ExpectedExecutionInventory,
): PublicationEligibility {
  if (execution.regressionId !== undefined) return deny('COORDINATED_REGRESSION_REQUIRED');
  const { provenance, source, scope } = execution;
  if (source === 'playwright' && provenance.origin === 'github-actions' &&
      provenance.workflow === TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW.name) {
    return checkAuthority(provenance, authority, trustedRepositoryId, TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW,
      () => referenceInventory !== undefined && isAllowedFunctionalScope(scope, referenceInventory));
  }
  const workflow = CI_PUBLICATION_WORKFLOWS[source];
  return checkAuthority(provenance, authority, trustedRepositoryId, workflow,
    () => scope.source === source && scope.mode === workflow.scope);
}

/** Coordinated evidence is admitted once, using the authority of its own workflow. */
export function checkFullRegressionPublicationEligibility(
  manifest: FullRegressionManifest,
  authority: unknown,
  trustedRepositoryId: string,
): PublicationEligibility {
  return checkAuthority(manifest.plan.provenance, authority, trustedRepositoryId,
    FULL_REGRESSION_CI_PUBLICATION_WORKFLOW, () => true);
}

function checkAuthority(
  provenance: ExecutionProvenance,
  authority: unknown,
  trustedRepositoryId: string,
  workflow: { name: string; path: string; event: string; artifactPrefix: string },
  validScope: () => boolean,
): PublicationEligibility {

  if (!sha(provenance.framework.commitSha)) {
    return deny('UNVERIFIABLE_FRAMEWORK_REVISION');
  }
  const cleanFramework = provenance.framework.workingTreeState === 'clean';
  // CI intentionally configures its Toolshop checkout. A known dirty
  // application is admissible with the recorded state intact; it is not
  // represented as an exact clean application revision.
  if (!sha(provenance.application.commitSha) ||
      !['clean', 'dirty'].includes(provenance.application.workingTreeState)) {
    return deny('UNVERIFIABLE_APPLICATION_REVISION');
  }

  if (provenance.origin === 'local') {
    if (!cleanFramework) return deny('UNVERIFIABLE_FRAMEWORK_REVISION');
    return record(authority) && authority.kind === 'local' && authority.explicitlyApproved === true
      ? { eligible: true }
      : deny('LOCAL_APPROVAL_REQUIRED');
  }
  if (!record(authority) || authority.kind !== 'ci' ||
      !record(authority.run) || !record(authority.artifact)) {
    return deny('CI_AUTHORITY_REQUIRED');
  }
  const { run, artifact } = authority;
  if (!positiveId(trustedRepositoryId) ||
      run.repositoryId !== trustedRepositoryId || run.headRepositoryId !== trustedRepositoryId) {
    return deny('UNTRUSTED_CI_REPOSITORY');
  }
  // Reject PR merge refs, feature branches, tags and untrusted event types.
  if (run.headBranch !== 'main' || provenance.ref !== 'refs/heads/main') {
    return deny('UNTRUSTED_CI_REF');
  }
  if (!workflow || run.workflowName !== workflow.name || run.workflowPath !== workflow.path ||
      provenance.workflow !== workflow.name || run.event !== workflow.event ||
      provenance.eventName !== workflow.event) {
    return deny('UNSUPPORTED_CI_WORKFLOW');
  }
  if (!validScope()) {
    return deny('UNSUPPORTED_CI_SCOPE');
  }
  // A failed application regression can still provide complete evidence.
  // Cancelled/skipped/unfinished workflows are not admitted by this policy.
  if (run.status !== 'completed' || (run.conclusion !== 'success' && run.conclusion !== 'failure')) {
    return deny('CI_RUN_NOT_TERMINAL');
  }
  if (!positiveId(run.id) || run.id !== provenance.runId ||
      typeof run.attempt !== 'number' || !Number.isSafeInteger(run.attempt) || run.attempt !== provenance.runAttempt ||
      provenance.runAttempt < 1 || run.headSha !== provenance.framework.commitSha) {
    return deny('CI_RUN_MISMATCH');
  }
  const expectedArtifactName = `${workflow.artifactPrefix}-${run.id}-${run.attempt}`;
  if (!positiveId(artifact.id) || artifact.name !== expectedArtifactName ||
      artifact.runId !== run.id || artifact.repositoryId !== trustedRepositoryId ||
      artifact.headRepositoryId !== trustedRepositoryId || artifact.headBranch !== 'main' ||
      artifact.headSha !== run.headSha || artifact.expired !== false) {
    return deny('CI_ARTIFACT_MISMATCH');
  }
  if (!digest(artifact.digest) || artifact.downloadedDigest !== artifact.digest) {
    return deny('CI_ARTIFACT_DIGEST_MISMATCH');
  }

  // Check every independent CI binding first: a dirty framework must never
  // mask a mismatched run, workflow or artifact during exclusion classification.
  return cleanFramework ? { eligible: true } : deny('UNVERIFIABLE_FRAMEWORK_REVISION');
}
