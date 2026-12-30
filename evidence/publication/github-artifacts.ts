import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { correlationTitle, isReservationId } from '../self-service/correlation';
import type { PublicationRecord } from './publication-history';
import type { RegressionPublicationRecord } from './regression-publication-history';
import { CI_PUBLICATION_WORKFLOWS, FULL_REGRESSION_CI_PUBLICATION_WORKFLOW, TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW, type CiPublicationAuthority } from './publication-policy';

export const MAX_DOWNLOAD_BYTES = 32 * 1024 * 1024;
const ARTIFACT_WORKFLOWS = {
  ...CI_PUBLICATION_WORKFLOWS,
  'full-regression': FULL_REGRESSION_CI_PUBLICATION_WORKFLOW,
} as const;
type Source = keyof typeof ARTIFACT_WORKFLOWS;

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function apiId(value: unknown): string | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : undefined;
}

function sha(value: unknown): value is string {
  return typeof value === 'string' && value.length === 40 && /^[a-f0-9]{40}$/.test(value);
}

function digest(value: unknown): value is string {
  return typeof value === 'string' && value.length === 71 && /^sha256:[a-f0-9]{64}$/.test(value);
}

export interface CiArtifactCandidate {
  source: Source;
  runId: string;
  attempt: number;
  artifact: Omit<CiPublicationAuthority['artifact'], 'downloadedDigest'>;
  size: number;
}

export type CandidateResult =
  | { status: 'ignored' }
  | { status: 'candidate'; candidate: CiArtifactCandidate }
  | { status: 'rejected'; reason: string };

/** Use the GitHub API observation, never an evidence document, to establish
 * repository ownership and branch. Ignore raw reports and non-main artifacts
 * before interpreting their metadata or requesting any downloads.
 */
export function classifyGitHubArtifact(value: unknown, repositoryId: string): CandidateResult {
  const a = object(value);
  const run = object(a?.workflow_run);
  if (!a || !run || run.head_branch !== 'main' ||
      apiId(run.repository_id) !== repositoryId || apiId(run.head_repository_id) !== repositoryId ||
      a.expired === true || typeof a.name !== 'string') return { status: 'ignored' };
  const match = /^(playwright|browserstack|k6|full-regression|targeted-functional)-execution-evidence-([1-9][0-9]*)-([1-9][0-9]*)$/.exec(a.name);
  if (!match || match[0] !== a.name) return { status: 'ignored' };

  const source = (match[1] === 'targeted-functional' ? 'playwright' : match[1]) as Source;
  const runId = apiId(run.id);
  const id = apiId(a.id);
  const attempt = Number(match[3]);
  if (!id || !runId || runId !== match[2] || !Number.isSafeInteger(attempt) ||
      a.expired !== false || !sha(run.head_sha) || !digest(a.digest) ||
      typeof a.size_in_bytes !== 'number' || !Number.isSafeInteger(a.size_in_bytes) ||
      a.size_in_bytes <= 0 || a.size_in_bytes > MAX_DOWNLOAD_BYTES) {
    return { status: 'rejected', reason: 'Invalid standardised main artifact metadata' };
  }
  return {
    status: 'candidate',
    candidate: {
      source, runId, attempt, size: a.size_in_bytes,
      artifact: {
        id, name: a.name, runId, repositoryId, headRepositoryId: repositoryId,
        headBranch: 'main', headSha: run.head_sha, expired: false, digest: a.digest,
      },
    },
  };
}

/** Exact rediscovery needs no download or inventory regeneration. A retained
 * attempt must never be replaced by a newly uploaded artifact or digest.
 */
export function matchRetainedArtifact(candidate: CiArtifactCandidate, records: readonly (PublicationRecord | RegressionPublicationRecord)[]):
  'new' | 'retained' | 'conflict' {
  const previous = records.find(record => record.authority.kind === 'ci' &&
    (record.authority.artifact.id === candidate.artifact.id ||
      (record.authority.run.id === candidate.runId && record.authority.run.attempt === candidate.attempt)));
  if (!previous) return 'new';
  if (previous.authority.kind !== 'ci') return 'conflict';
  const { downloadedDigest, ...observation } = previous.authority.artifact;
  const source = 'manifest' in previous ? 'full-regression' : previous.evidence.source;
  return source === candidate.source &&
    previous.authority.run.id === candidate.runId && previous.authority.run.attempt === candidate.attempt &&
    downloadedDigest === candidate.artifact.digest && isDeepStrictEqual(observation, candidate.artifact)
    ? 'retained' : 'conflict';
}

function expectedWorkflow(candidate: CiArtifactCandidate) {
  // The new artifact uses the existing Playwright capture/archive shape,
  // but requires its own exact workflow identity and dispatch event.
  return candidate.source === 'playwright' &&
    candidate.artifact.name === `${TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW.artifactPrefix}-${candidate.runId}-${candidate.attempt}`
    ? TARGETED_FUNCTIONAL_CI_PUBLICATION_WORKFLOW
    : ARTIFACT_WORKFLOWS[candidate.source];
}

export type RunObservation =
  | { status: 'ignored' }
  | { status: 'rejected'; reason: string }
  | { status: 'ready'; workflowId: string; run: CiPublicationAuthority['run'] };

/** Verify the specific attempt (including reruns), against the independently
 * listed artifact. Only the source's known main event is eligible.
 */
export function observeGitHubRun(
  candidate: CiArtifactCandidate, response: unknown,
): RunObservation {
  const value = object(response);
  if (!value) return { status: 'rejected', reason: 'Invalid run response' };
  const expected = expectedWorkflow(candidate);
  if (value.head_branch !== 'main' || apiId(object(value.repository)?.id) !== candidate.artifact.repositoryId ||
      apiId(object(value.head_repository)?.id) !== candidate.artifact.headRepositoryId ||
      value.event !== expected.event) return { status: 'ignored' };
  const workflowId = apiId(value.workflow_id);
  // GitHub can return the custom run-name in the attempt's name field.
  // Accept only the console's exact opaque title on dispatch workflows.
  // The workflow definition is still independently verified by ID, name and
  // path in matchesGitHubWorkflow before the artifact can be admitted.
  const reservationId = typeof value.name === 'string' ? value.name.slice('Self-service '.length) : undefined;
  const knownRunName = value.name === expected.name ||
    (expected.event === 'workflow_dispatch' && isReservationId(reservationId) &&
      value.name === correlationTitle(reservationId));
  if (!workflowId || apiId(value.id) !== candidate.runId || value.run_attempt !== candidate.attempt ||
      value.head_sha !== candidate.artifact.headSha || !knownRunName ||
      (value.path !== expected.path && value.path !== `${expected.path}@refs/heads/main`)) {
    return { status: 'rejected', reason: 'Run attempt or workflow identity mismatch' };
  }
  if (value.status !== 'completed' || (value.conclusion !== 'success' && value.conclusion !== 'failure')) {
    return { status: 'ignored' };
  }
  return {
    status: 'ready',
    workflowId,
    run: {
      id: candidate.runId, attempt: candidate.attempt, repositoryId: candidate.artifact.repositoryId,
      headRepositoryId: candidate.artifact.headRepositoryId, headBranch: 'main',
      headSha: candidate.artifact.headSha, workflowName: expected.name, workflowPath: expected.path,
      event: expected.event, status: 'completed', conclusion: value.conclusion,
    },
  };
}

export function matchesGitHubWorkflow(candidate: CiArtifactCandidate, expectedId: string, response: unknown): boolean {
  const value = object(response);
  const expected = expectedWorkflow(candidate);
  return !!value && apiId(value.id) === expectedId && value.name === expected.name && value.path === expected.path;
}

export function verifyDownloadedArtifact(
  candidate: CiArtifactCandidate, archive: Buffer,
): string | null {
  if (!archive.length || archive.length > MAX_DOWNLOAD_BYTES) return null;
  const actual = `sha256:${createHash('sha256').update(archive).digest('hex')}`;
  return actual === candidate.artifact.digest ? actual : null;
}
