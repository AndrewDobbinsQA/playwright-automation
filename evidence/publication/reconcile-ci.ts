import { isDeepStrictEqual } from 'node:util';

import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  appendPublicationHistory, prepareHistoryRecord, readPublicationHistory,
  type PublicationRecord,
} from './publication-history';
import {
  classifyGitHubArtifact, matchRetainedArtifact, matchesGitHubWorkflow,
  observeGitHubRun, verifyDownloadedArtifact,
  type CiArtifactCandidate,
} from './github-artifacts';

export const MAX_ARTIFACT_PAGES = 50;
export const ARTIFACT_PAGE_SIZE = 100;

export interface CaptureDirectory {
  directory: string;
  executionId: string;
  dispose(): void;
}

/** Trusted adapters supplied by the main-branch publication job. No code
 * from an uploaded artifact or the history branch is ever executed.
 */
export interface PublicationAdapters {
  listArtifacts(page: number): Promise<unknown[]>;
  getRun(candidate: CiArtifactCandidate): Promise<unknown>;
  getWorkflow(workflowId: string): Promise<unknown>;
  isVerifiedMainAncestor(sha: string): boolean;
  download(candidate: CiArtifactCandidate): Promise<Buffer>;
  unpack(archive: Buffer): CaptureDirectory;
  discoverReference(sha: string): ExpectedExecutionInventory;
}

export interface Reconciliation {
  added: number;
  retained: number;
  ignored: number;
  // These artifacts remain in GitHub Actions, never in the public archive.
  excludedDirtyFramework: string[];
}

/** Reconcile every page of retained artifacts rather than just the triggering
 * workflow, so queued/cancelled publication jobs can catch up. The caller owns
 * a disposable history checkout and commits it only after the entire process
 * and dashboard projection succeed. Any thrown error prevents a Git push.
 */
export async function reconcileCiPublication(
  historyDirectory: string,
  repositoryId: string,
  adapters: PublicationAdapters,
  admittedAt: string,
): Promise<Reconciliation> {
  const history = readPublicationHistory(historyDirectory, repositoryId);
  if (!history.valid) throw new Error(`Publication history rejected: ${history.code}`);
  const records: PublicationRecord[] = history.records;
  const prepared: PublicationRecord[] = [];
  const referenceCache = new Map<string, ExpectedExecutionInventory>();
  const summary: Reconciliation = { added: 0, retained: 0, ignored: 0, excludedDirtyFramework: [] };
  const excluded: { candidate: CiArtifactCandidate; executionId: string }[] = [];
  const executionIdExists = (id: string) =>
    [...records, ...prepared].some(entry => entry.evidence.executionId === id) ||
    excluded.some(entry => entry.executionId === id);
  const seen = new Set<string>();
  let finished = false;

  // Identify and validate the entire new selection before appending anything.
  for (let page = 1; page <= MAX_ARTIFACT_PAGES; page++) {
    const artifacts = await adapters.listArtifacts(page);
    if (!Array.isArray(artifacts) || artifacts.length > ARTIFACT_PAGE_SIZE) {
      throw new Error('Invalid artifact listing page');
    }
    for (const artifact of artifacts) {
      const classified = classifyGitHubArtifact(artifact, repositoryId);
      if (classified.status === 'ignored') { summary.ignored++; continue; }
      if (classified.status === 'rejected') throw new Error(classified.reason);
      const candidate = classified.candidate;

      // Check duplicates and conflicting replacements even if the archive
      // listing changed while iterating through pages.
      const match = matchRetainedArtifact(candidate, [...records, ...prepared]);
      if (match === 'conflict') throw new Error('Conflicting retained artifact or CI attempt');
      if (match === 'retained') {
        if (!seen.has(candidate.artifact.id)) summary.retained++;
        seen.add(candidate.artifact.id);
        continue;
      }

      const previousExclusion = excluded.find(({ candidate: prior }) =>
        prior.artifact.id === candidate.artifact.id ||
        (prior.runId === candidate.runId && prior.attempt === candidate.attempt));
      if (previousExclusion) {
        if (!isDeepStrictEqual(previousExclusion.candidate, candidate)) {
          throw new Error('Conflicting excluded artifact or CI attempt');
        }
        continue;
      }

      const run = observeGitHubRun(candidate, await adapters.getRun(candidate));
      if (run.status === 'ignored') { summary.ignored++; continue; }
      if (run.status === 'rejected') throw new Error(run.reason);
      if (!matchesGitHubWorkflow(candidate, run.workflowId, await adapters.getWorkflow(run.workflowId))) {
        throw new Error('Unexpected GitHub workflow identity');
      }
      // A run may have completed for a newer main commit while this checkout
      // was running. Leave it for the next reconciliation. Never checkout or
      // execute content that cannot be verified as part of this main history.
      if (!adapters.isVerifiedMainAncestor(candidate.artifact.headSha)) {
        summary.ignored++;
        continue;
      }
      const archive = await adapters.download(candidate);
      const downloadedDigest = verifyDownloadedArtifact(candidate, archive);
      if (downloadedDigest === null) throw new Error('Downloaded evidence artifact digest mismatch');

      const capture = adapters.unpack(archive);
      try {
        let reference = referenceCache.get(run.run.headSha);
        if (!reference) {
          reference = adapters.discoverReference(run.run.headSha);
          referenceCache.set(run.run.headSha, reference);
        }
        const result = prepareHistoryRecord(
          capture.directory, capture.executionId, reference,
          { kind: 'ci', run: run.run, artifact: { ...candidate.artifact, downloadedDigest } },
          repositoryId, admittedAt,
        );
        if (!result.valid) {
          if (result.code !== 'INELIGIBLE_DIRTY_CI_FRAMEWORK') {
            throw new Error(`Candidate evidence rejected: ${result.code}`);
          }
          // A fully checked but non-admissible artifact cannot hold up
          // unrelated valid evidence. Keep its immutable source artifact in
          // Actions; retain only a bounded, in-memory exclusion observation.
          if (result.executionId !== capture.executionId || executionIdExists(capture.executionId)) {
            throw new Error('Duplicate execution identifier or mismatched source');
          }
          excluded.push({ candidate, executionId: capture.executionId });
          summary.excludedDirtyFramework.push(candidate.artifact.id);
          continue;
        }
        if (result.record.evidence.source !== candidate.source ||
            executionIdExists(result.record.evidence.executionId)) {
          throw new Error('Duplicate execution identifier or mismatched source');
        }
        prepared.push(result.record);
        seen.add(candidate.artifact.id);
      } finally {
        capture.dispose();
      }
    }
    if (artifacts.length < ARTIFACT_PAGE_SIZE) { finished = true; break; }
  }
  if (!finished) throw new Error('Artifact reconciliation page limit reached');

  for (const record of prepared) {
    const appended = appendPublicationHistory(historyDirectory, record, repositoryId);
    if (!appended.valid) throw new Error(`Publication append rejected: ${appended.code}`);
    if (appended.status === 'added') summary.added++;
  }
  return summary;
}
