import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { buildTrendIndex } from '../trends/build-trend-index';
import type { AggregationInput } from '../aggregation/types';
import { artifactPath, isSafeArtifactIdentifier, serialiseArtifactJson, writeExclusiveJson } from '../capture/artifact-file';
import { INVENTORY_DIRECTORY, verifyExecutionInventoryAssociation } from '../capture/inventory-association';
import type { ExecutionDashboard } from '../dashboard/build-dashboard';
import { buildTrendDashboard } from '../dashboard/build-trend-dashboard';
import { isRealDirectory, MAX_ARTIFACT_BYTES, readBoundedArtifact } from '../ingestion/read-artifact';
import { validateExpectedInventory } from '../inventory/inventory-validator';
import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import { validateExecutionEvidenceAgainstInventory } from '../validation/evidence-validator';
import { checkPublicationEligibility, type CiPublicationAuthority, type PublicationAuthority } from './publication-policy';

export const PUBLICATION_RECORD_VERSION = 1 as const;
// Explicit operational limits, not a rolling retention policy. A limit or
// invalid record stops publication; history is never silently truncated.
export const MAX_HISTORY_RECORDS = 1000;
export const MAX_HISTORY_BYTES = 256 * 1024 * 1024;

export interface PublicationRecord {
  recordVersion: typeof PUBLICATION_RECORD_VERSION;
  admittedAt: string;
  authority: PublicationAuthority;
  evidence: ExecutionEvidence;
  referenceInventory: ExpectedExecutionInventory;
}

type HistoryErrorCode =
  | 'UNSAFE_DIRECTORY' | 'INVALID_SELECTION' | 'INVALID_REFERENCE' | 'REFERENCE_MISMATCH'
  | 'ARTIFACT_REJECTED' | 'INVALID_RECORD' | 'INELIGIBLE_RECORD' | 'INELIGIBLE_DIRTY_CI_FRAMEWORK' | 'HISTORY_LIMIT'
  | 'UNEXPECTED_HISTORY_ENTRY' | 'DUPLICATE_CI_ATTEMPT' | 'EXECUTION_CONFLICT'
  | 'HISTORY_WRITE_FAILED' | 'AGGREGATION_REJECTED';

export interface HistoryFailure {
  valid: false;
  code: HistoryErrorCode;
  executionId?: string;
}

type RecordResult = { valid: true; record: PublicationRecord } | HistoryFailure;
type ArchiveResult = { valid: true; records: PublicationRecord[]; bytes: number } | HistoryFailure;

function failure(code: HistoryErrorCode, executionId?: string): HistoryFailure {
  return { valid: false, code, ...(executionId === undefined ? {} : { executionId }) };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function canonicalDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const instant = Date.parse(value);
  return Number.isFinite(instant) && new Date(instant).toISOString() === value;
}

// Persist only the specified observations. No raw API response, report,
// credentials, arbitrary approval strings, ZIP bytes or runner logs.
export function selectAuthority(authority: PublicationAuthority): PublicationAuthority {
  if (authority.kind === 'local') return { kind: 'local', explicitlyApproved: true };
  const { run, artifact } = authority;
  return {
    kind: 'ci',
    run: {
      id: run.id, attempt: run.attempt, repositoryId: run.repositoryId,
      headRepositoryId: run.headRepositoryId, headBranch: run.headBranch, headSha: run.headSha,
      workflowName: run.workflowName, workflowPath: run.workflowPath, event: run.event,
      status: run.status, conclusion: run.conclusion,
    },
    artifact: {
      id: artifact.id, name: artifact.name, runId: artifact.runId, repositoryId: artifact.repositoryId,
      headRepositoryId: artifact.headRepositoryId, headBranch: artifact.headBranch, headSha: artifact.headSha,
      expired: artifact.expired, digest: artifact.digest, downloadedDigest: artifact.downloadedDigest,
    },
  } satisfies CiPublicationAuthority;
}

/** The trusted caller supplies independently obtained observations and an
 * independently regenerated inventory. Persist the exact validated values,
 * not a caller's precomputed summary. A record is a historical admission
 * receipt, not self-authenticating proof; the archive Git ref is trusted.
 */
function validateRecord(
  value: unknown,
  repositoryId: string,
  requireCanonicalAuthority: boolean,
): RecordResult {
  if (!object(value) || !exactKeys(value, ['recordVersion', 'admittedAt', 'authority', 'evidence', 'referenceInventory']) ||
      value.recordVersion !== PUBLICATION_RECORD_VERSION || !canonicalDate(value.admittedAt)) {
    return failure('INVALID_RECORD');
  }
  const reference = validateExpectedInventory(value.referenceInventory);
  if (!reference.valid) return failure('INVALID_REFERENCE');
  const validated = validateExecutionEvidenceAgainstInventory(value.evidence, reference.inventory);
  if (!validated.valid || !isSafeArtifactIdentifier(validated.evidence.executionId)) {
    return failure('INVALID_RECORD');
  }
  const executionId = validated.evidence.executionId;
  const eligibility = checkPublicationEligibility(validated.evidence, value.authority, repositoryId, reference.inventory);
  if (!eligibility.eligible) return failure('INELIGIBLE_RECORD', executionId);
  // The policy above verifies every persisted authority field and variant.
  const authority = selectAuthority(value.authority as PublicationAuthority);
  if (requireCanonicalAuthority && !isDeepStrictEqual(authority, value.authority)) {
    return failure('INVALID_RECORD', executionId);
  }
  return {
    valid: true,
    record: {
      recordVersion: PUBLICATION_RECORD_VERSION,
      admittedAt: value.admittedAt,
      authority,
      evidence: validated.evidence,
      referenceInventory: reference.inventory,
    },
  };
}

/** Reconcile a captured pair with a reference obtained outside the artifact.
 * Read each file once; validate the same captured bytes that are admitted.
 * This does not write to any history or deployment directory.
 */
export function prepareHistoryRecord(
  evidenceDirectory: string,
  executionId: string,
  independentlyGeneratedInventory: unknown,
  authority: unknown,
  trustedRepositoryId: string,
  admittedAt: string,
): RecordResult {
  if (!isSafeArtifactIdentifier(executionId)) return failure('INVALID_SELECTION');
  const root = resolve(evidenceDirectory);
  const inventories = join(root, INVENTORY_DIRECTORY);
  if (!isRealDirectory(root) || !isRealDirectory(inventories)) return failure('UNSAFE_DIRECTORY');
  const evidence = readBoundedArtifact(artifactPath(root, executionId));
  const inventory = readBoundedArtifact(artifactPath(inventories, executionId));
  if (!evidence.valid || !inventory.valid) return failure('ARTIFACT_REJECTED', executionId);
  const associated = verifyExecutionInventoryAssociation(executionId, evidence.bytes, inventory.bytes);
  if (!associated.matched) return failure('ARTIFACT_REJECTED', executionId);
  const reference = validateExpectedInventory(independentlyGeneratedInventory);
  const captured = validateExpectedInventory(associated.inventory);
  if (!reference.valid || !captured.valid) return failure('INVALID_REFERENCE', executionId);
  if (!isDeepStrictEqual(reference.inventory, captured.inventory)) {
    // The only recoverable inventory difference is an explicitly dirty CI
    // checkout with otherwise identical contents and the same known SHA.
    // Compare a copy only for classification. Never rewrite the captured
    // revision, pass it off as clean, or create an admission record for it.
    if (reference.inventory.framework.workingTreeState === 'clean' &&
        captured.inventory.framework.workingTreeState === 'dirty' &&
        isDeepStrictEqual(reference.inventory, {
          ...captured.inventory,
          framework: { ...captured.inventory.framework, workingTreeState: 'clean' },
        })) {
      const validated = validateExecutionEvidenceAgainstInventory(associated.evidence, captured.inventory);
      if (!validated.valid || validated.evidence.executionId !== executionId) {
        return failure('INVALID_RECORD', executionId);
      }
      const eligibility = checkPublicationEligibility(validated.evidence, authority, trustedRepositoryId, captured.inventory);
      if (validated.evidence.provenance.origin === 'github-actions' &&
          !eligibility.eligible && eligibility.reason === 'UNVERIFIABLE_FRAMEWORK_REVISION') {
        return failure('INELIGIBLE_DIRTY_CI_FRAMEWORK', executionId);
      }
    }
    return failure('REFERENCE_MISMATCH', executionId);
  }

  return validateRecord({
    recordVersion: PUBLICATION_RECORD_VERSION,
    admittedAt,
    authority,
    evidence: associated.evidence,
    referenceInventory: reference.inventory,
  }, trustedRepositoryId, false);
}

function ciAttempt(record: PublicationRecord): string | null {
  const provenance = record.evidence.provenance;
  return provenance.origin === 'github-actions' ? `${provenance.runId}:${provenance.runAttempt}` : null;
}

/** Read only the dedicated records directory from a trusted history checkout.
 * Every receipt is validated anew using its originally verified reference and
 * admission observations, not the current framework's inventory or expired
 * GitHub artifact. The caller must establish the checkout's trust boundary.
 */
export function readPublicationHistory(
  historyDirectory: string,
  trustedRepositoryId: string,
): ArchiveResult {
  const root = resolve(historyDirectory);
  if (!isRealDirectory(root)) return failure('UNSAFE_DIRECTORY');
  let names: string[];
  try {
    names = readdirSync(root).sort();
  } catch {
    return failure('UNSAFE_DIRECTORY');
  }
  if (names.length > MAX_HISTORY_RECORDS) return failure('HISTORY_LIMIT');

  const records: PublicationRecord[] = [];
  const attempts = new Set<string>();
  let bytes = 0;
  for (const name of names) {
    const id = name.endsWith('.json') ? name.slice(0, -5) : '';
    if (!isSafeArtifactIdentifier(id)) return failure('UNEXPECTED_HISTORY_ENTRY');
    const artifact = readBoundedArtifact(artifactPath(root, id));
    if (!artifact.valid) return failure('ARTIFACT_REJECTED', id);
    bytes += artifact.bytes.length;
    if (bytes > MAX_HISTORY_BYTES) return failure('HISTORY_LIMIT');
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(artifact.bytes));
    } catch {
      return failure('INVALID_RECORD', id);
    }
    const result = validateRecord(parsed, trustedRepositoryId, true);
    if (!result.valid) return { ...result, executionId: id };
    if (result.record.evidence.executionId !== id) return failure('INVALID_RECORD', id);
    const attempt = ciAttempt(result.record);
    if (attempt !== null && attempts.has(attempt)) return failure('DUPLICATE_CI_ATTEMPT', id);
    if (attempt !== null) attempts.add(attempt);
    records.push(result.record);
  }
  return { valid: true, records, bytes };
}

export type HistoryAppendResult =
  | { valid: true; status: 'added' | 'already-admitted'; executionId: string }
  | HistoryFailure;

/** Single writer in a trusted temporary Git checkout. An exact replay is a
 * no-op; conflicting IDs/attempts and corrupt existing history fail closed.
 * The orchestrator must serialize publication or reject non-fast-forward
 * pushes; this local operation alone does not lock concurrent Git writers.
 */
export function appendPublicationHistory(
  historyDirectory: string,
  value: unknown,
  trustedRepositoryId: string,
): HistoryAppendResult {
  const existing = readPublicationHistory(historyDirectory, trustedRepositoryId);
  if (!existing.valid) return existing;
  const candidate = validateRecord(value, trustedRepositoryId, true);
  if (!candidate.valid) return candidate;
  const record = candidate.record;
  const executionId = record.evidence.executionId;
  const previous = existing.records.find(item => item.evidence.executionId === executionId);
  if (previous) {
    // The original admission time is immutable. Identical rediscovery may
    // have a different preparation time.
    return isDeepStrictEqual(previous, { ...record, admittedAt: previous.admittedAt })
      ? { valid: true, status: 'already-admitted', executionId }
      : failure('EXECUTION_CONFLICT', executionId);
  }
  const attempt = ciAttempt(record);
  if (attempt !== null && existing.records.some(item => ciAttempt(item) === attempt)) {
    return failure('DUPLICATE_CI_ATTEMPT', executionId);
  }
  const size = Buffer.byteLength(serialiseArtifactJson(record));
  if (existing.records.length >= MAX_HISTORY_RECORDS ||
      existing.bytes + size > MAX_HISTORY_BYTES || size > MAX_ARTIFACT_BYTES) {
    return failure('HISTORY_LIMIT', executionId);
  }
  try {
    writeExclusiveJson(historyDirectory, executionId, record);
  } catch {
    return failure('HISTORY_WRITE_FAILED', executionId);
  }
  return { valid: true, status: 'added', executionId };
}

/** No raw records or receipts are written into the public site. Empty
 * history is a valid empty dashboard; invalid history prevents projection.
 */
export function projectPublicationHistory(
  historyDirectory: string,
  trustedRepositoryId: string,
  generatedAt: string,
): { valid: true; dashboard: ExecutionDashboard } | HistoryFailure {
  const history = readPublicationHistory(historyDirectory, trustedRepositoryId);
  if (!history.valid) return history;
  if (!canonicalDate(generatedAt)) return failure('INVALID_RECORD');
  const inputs: AggregationInput[] = history.records.map(record => ({
    evidence: record.evidence,
    inventory: record.referenceInventory,
  }));
  const result = buildTrendIndex(inputs);
  if (!result.valid) return failure('AGGREGATION_REJECTED');
  try {
    return { valid: true, dashboard: buildTrendDashboard(result, generatedAt, 'published') };
  } catch {
    return failure('AGGREGATION_REJECTED');
  }
}
