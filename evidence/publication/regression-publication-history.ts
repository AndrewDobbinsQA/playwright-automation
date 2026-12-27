import { lstatSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { AggregationInput } from '../aggregation/types';
import { artifactPath, isSafeArtifactIdentifier, serialiseArtifactJson, writeExclusiveJson } from '../capture/artifact-file';
import { isRealDirectory, MAX_ARTIFACT_BYTES, readBoundedArtifact } from '../ingestion/read-artifact';
import { validateExpectedInventory } from '../inventory/inventory-validator';
import { readSelectedCoordinatedCapture } from '../regression/verify-regression-capture';
import { reconcileFullRegression, validateFullRegressionManifest } from '../regression/validate-regression';
import type { FullRegressionManifest } from '../regression/types';
import type { PerformanceExecutionEvidence, PlaywrightExecutionEvidence } from '../types/execution-evidence';
import type { ExecutionProvenance } from '../types/provenance';
import {
  MAX_HISTORY_BYTES, MAX_HISTORY_RECORDS, appendPublicationHistory, readPublicationHistory, selectAuthority,
  type HistoryFailure, type PublicationRecord,
} from './publication-history';
import { checkFullRegressionPublicationEligibility, type PublicationAuthority } from './publication-policy';

export const REGRESSION_PUBLICATION_RECORD_VERSION = 1 as const;
export const REGRESSION_HISTORY_DIRECTORY = 'regressions';

/** A single immutable receipt for the whole coordinated run. The manifest's
 * inventory is the independently verified reference for both original documents.
 * Missing reserved components are explicitly null; never create synthetic runs.
 */
export interface RegressionPublicationRecord {
  recordVersion: typeof REGRESSION_PUBLICATION_RECORD_VERSION;
  admittedAt: string;
  authority: PublicationAuthority;
  manifest: FullRegressionManifest;
  components: {
    playwright: PlaywrightExecutionEvidence | null;
    k6: PerformanceExecutionEvidence | null;
  };
}

type RecordResult = { valid: true; record: RegressionPublicationRecord } | (HistoryFailure & { reservedIds?: string[] });
export type CombinedHistory = {
  valid: true;
  records: PublicationRecord[];
  regressions: RegressionPublicationRecord[];
  bytes: number;
};
type ArchiveResult = CombinedHistory | HistoryFailure;

function failure(code: HistoryFailure['code'], executionId?: string): HistoryFailure {
  return { valid: false, code, ...(executionId === undefined ? {} : { executionId }) };
}

function exactObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function canonicalDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const instant = Date.parse(value);
  return Number.isFinite(instant) && new Date(instant).toISOString() === value;
}

function validateRecord(value: unknown, repositoryId: string, canonicalAuthority: boolean): RecordResult {
  if (!exactObject(value, ['recordVersion', 'admittedAt', 'authority', 'manifest', 'components']) ||
      value.recordVersion !== REGRESSION_PUBLICATION_RECORD_VERSION ||
      !canonicalDate(value.admittedAt) || !exactObject(value.components, ['playwright', 'k6'])) {
    return failure('INVALID_RECORD');
  }
  const manifest = validateFullRegressionManifest(value.manifest);
  if (!manifest.valid) return failure('INVALID_RECORD');
  const id = manifest.value.plan.regressionId;
  if (value.admittedAt < manifest.value.finishedAt) return failure('INVALID_RECORD', id);

  const inputs = Object.values(value.components).filter(evidence => evidence !== null)
    .map(evidence => ({ evidence, referenceInventory: manifest.value.plan.inventory }));
  const result = reconcileFullRegression(manifest.value, inputs);
  if (!result.valid) return failure('INVALID_RECORD', id);
  const [functional, performance] = result.value.components;
  const playwright = functional.evidence;
  const k6 = performance.evidence;
  // Require the canonical component slots, not merely a valid unordered pair.
  if ((playwright !== null && playwright.source !== 'playwright') ||
      (k6 !== null && k6.source !== 'k6') ||
      !isDeepStrictEqual(value.components, { playwright, k6 })) {
    return failure('INVALID_RECORD', id);
  }
  const eligibility = checkFullRegressionPublicationEligibility(manifest.value, value.authority, repositoryId);
  if (!eligibility.eligible) return failure('INELIGIBLE_RECORD', id);
  const authority = selectAuthority(value.authority as PublicationAuthority);
  if (canonicalAuthority && !isDeepStrictEqual(authority, value.authority)) {
    return failure('INVALID_RECORD', id);
  }
  return {
    valid: true,
    record: {
      recordVersion: REGRESSION_PUBLICATION_RECORD_VERSION,
      admittedAt: value.admittedAt,
      authority,
      manifest: manifest.value,
      components: { playwright, k6 },
    },
  };
}

/** Trusted caller supplies the independently regenerated inventory and
 * independently established admission authority. CI capture is isolated;
 * local approval selects a single explicit reservation among local captures.
 * No persistent state is written at this boundary.
 */
export function prepareRegressionHistoryRecord(
  evidenceDirectory: string,
  regressionId: string,
  independentlyGeneratedInventory: unknown,
  authority: unknown,
  trustedRepositoryId: string,
  admittedAt: string,
): RecordResult {
  if (!isSafeArtifactIdentifier(regressionId)) return failure('INVALID_SELECTION');
  const reference = validateExpectedInventory(independentlyGeneratedInventory);
  if (!reference.valid) return failure('INVALID_REFERENCE', regressionId);
  let assessment: ReturnType<typeof readSelectedCoordinatedCapture>;
  try {
    assessment = readSelectedCoordinatedCapture(evidenceDirectory, regressionId,
      // CI authority requires an isolated bundle. A mismatched authority
      // is rejected below, regardless of whether capture validation succeeds.
      typeof authority === 'object' && authority !== null && 'kind' in authority && authority.kind === 'ci');
  } catch {
    return failure('ARTIFACT_REJECTED', regressionId);
  }
  const { manifest, components } = assessment;
  const captured = manifest.plan.inventory;
  const eligibility = checkFullRegressionPublicationEligibility(manifest, authority, trustedRepositoryId);
  if (!canonicalDate(admittedAt) || admittedAt < manifest.finishedAt) {
    return failure('INVALID_RECORD', regressionId);
  }
  if (!isDeepStrictEqual(reference.inventory, captured)) {
    // Match the same narrow recoverable classification as ordinary CI
    // publication. All component associations and CI bindings must be valid.
    if (manifest.plan.provenance.origin === 'github-actions' &&
        reference.inventory.framework.workingTreeState === 'clean' &&
        captured.framework.workingTreeState === 'dirty' &&
        isDeepStrictEqual(reference.inventory, {
          ...captured, framework: { ...captured.framework, workingTreeState: 'clean' },
        }) && !eligibility.eligible && eligibility.reason === 'UNVERIFIABLE_FRAMEWORK_REVISION') {
      return {
        ...failure('INELIGIBLE_DIRTY_CI_FRAMEWORK', regressionId),
        reservedIds: [regressionId, manifest.plan.components.playwright.executionId, manifest.plan.components.k6.executionId],
      };
    }
    return failure('REFERENCE_MISMATCH', regressionId);
  }
  return validateRecord({
    recordVersion: REGRESSION_PUBLICATION_RECORD_VERSION,
    admittedAt,
    authority,
    manifest,
    components: { playwright: components[0].evidence, k6: components[1].evidence },
  }, trustedRepositoryId, false);
}

function attempt(provenance: ExecutionProvenance): string | null {
  return provenance.origin === 'github-actions' ? `${provenance.runId}:${provenance.runAttempt}` : null;
}

export function publicationIdentities(record: PublicationRecord | RegressionPublicationRecord): string[] {
  if (!('manifest' in record)) return [record.evidence.executionId];
  const { plan } = record.manifest;
  return [plan.regressionId, plan.components.playwright.executionId, plan.components.k6.executionId];
}

/** One global identity and CI-attempt namespace. Reserve absent components'
 * identities too: an unrelated receipt must never fill a missing component.
 */
export function combinedPublicationConflict(history: CombinedHistory, record: PublicationRecord | RegressionPublicationRecord): HistoryFailure | undefined {
  const provenance = 'manifest' in record ? record.manifest.plan.provenance : record.evidence.provenance;
  const id = publicationIdentities(record)[0];
  const existingIds = new Set([
    ...history.records.map(item => item.evidence.executionId),
    ...history.regressions.flatMap(publicationIdentities),
  ]);
  if (publicationIdentities(record).some(identity => existingIds.has(identity))) return failure('EXECUTION_CONFLICT', id);
  const ciAttempt = attempt(provenance);
  const others = [
    ...history.records.map(item => item.evidence.provenance),
    ...history.regressions.map(item => item.manifest.plan.provenance),
  ];
  if (ciAttempt !== null && others.some(provenance => attempt(provenance) === ciAttempt)) {
    return failure('DUPLICATE_CI_ATTEMPT', id);
  }
  const authority = record.authority;
  if (authority.kind === 'ci' &&
      [...history.records, ...history.regressions].some(item =>
        item.authority.kind === 'ci' && item.authority.artifact.id === authority.artifact.id)) {
    return failure('EXECUTION_CONFLICT', id);
  }
  return undefined;
}

/** Read the trusted history checkout, including the existing independent
 * records directory. An absent regression directory is valid for older history.
 * Invalid history or a cross-archive identity conflict fails closed.
 */
export function readCombinedPublicationHistory(historyRoot: string, repositoryId: string): ArchiveResult {
  const root = resolve(historyRoot);
  if (!isRealDirectory(root)) return failure('UNSAFE_DIRECTORY');
  const ordinary = readPublicationHistory(join(root, 'records'), repositoryId);
  if (!ordinary.valid) return ordinary;
  const history: CombinedHistory = { ...ordinary, regressions: [] };
  const regressionDirectory = join(root, REGRESSION_HISTORY_DIRECTORY);
  let names: string[];
  try {
    const entry = lstatSync(regressionDirectory, { throwIfNoEntry: false });
    if (entry === undefined) return history;
    if (!entry.isDirectory()) return failure('UNSAFE_DIRECTORY');
    names = readdirSync(regressionDirectory).sort();
  } catch {
    return failure('UNSAFE_DIRECTORY');
  }
  if (history.records.length + names.length > MAX_HISTORY_RECORDS) return failure('HISTORY_LIMIT');
  for (const name of names) {
    const id = name.endsWith('.json') ? name.slice(0, -5) : '';
    if (!isSafeArtifactIdentifier(id)) return failure('UNEXPECTED_HISTORY_ENTRY');
    const artifact = readBoundedArtifact(artifactPath(regressionDirectory, id));
    if (!artifact.valid) return failure('ARTIFACT_REJECTED', id);
    history.bytes += artifact.bytes.length;
    if (history.bytes > MAX_HISTORY_BYTES) return failure('HISTORY_LIMIT');
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(artifact.bytes));
    } catch {
      return failure('INVALID_RECORD', id);
    }
    const result = validateRecord(parsed, repositoryId, true);
    if (!result.valid) return { ...result, executionId: id };
    if (result.record.manifest.plan.regressionId !== id) return failure('INVALID_RECORD', id);
    const collision = combinedPublicationConflict(history, result.record);
    if (collision) return collision;
    history.regressions.push(result.record);
  }
  return history;
}

export function appendRegressionPublicationHistory(
  historyRoot: string,
  value: unknown,
  repositoryId: string,
): { valid: true; status: 'added' | 'already-admitted'; regressionId: string } | HistoryFailure {
  const existing = readCombinedPublicationHistory(historyRoot, repositoryId);
  if (!existing.valid) return existing;
  const candidate = validateRecord(value, repositoryId, true);
  if (!candidate.valid) return candidate;
  const record = candidate.record;
  const regressionId = record.manifest.plan.regressionId;
  const previous = existing.regressions.find(item => item.manifest.plan.regressionId === regressionId);
  if (previous) {
    return isDeepStrictEqual(previous, { ...record, admittedAt: previous.admittedAt })
      ? { valid: true, status: 'already-admitted', regressionId }
      : failure('EXECUTION_CONFLICT', regressionId);
  }
  const collision = combinedPublicationConflict(existing, record);
  if (collision) return collision;
  const size = Buffer.byteLength(serialiseArtifactJson(record));
  if (existing.records.length + existing.regressions.length >= MAX_HISTORY_RECORDS ||
      existing.bytes + size > MAX_HISTORY_BYTES || size > MAX_ARTIFACT_BYTES) {
    return failure('HISTORY_LIMIT', regressionId);
  }
  try {
    writeExclusiveJson(join(resolve(historyRoot), REGRESSION_HISTORY_DIRECTORY), regressionId, record);
  } catch {
    return failure('HISTORY_WRITE_FAILED', regressionId);
  }
  return { valid: true, status: 'added', regressionId };
}

/** Project original component evidence alongside independent runs, once each.
 * A missing reservation contributes no invented capability execution.
 */
export function combinedAggregationInputs(history: CombinedHistory): AggregationInput[] {
  return [
    ...history.records.map(record => ({ evidence: record.evidence, inventory: record.referenceInventory })),
    ...history.regressions.flatMap(record => [record.components.playwright, record.components.k6]
      .flatMap(evidence => evidence === null ? [] : [{ evidence, inventory: record.manifest.plan.inventory }])),
  ];
}

/** Admit an independent record through the same global namespace and limits.
 * The low-level independent archive API remains available for legacy callers;
 * trusted publication always enters through the combined history boundary.
 */
export function appendIndependentToCombinedHistory(
  historyRoot: string,
  record: PublicationRecord,
  repositoryId: string,
): ReturnType<typeof appendPublicationHistory> {
  const existing = readCombinedPublicationHistory(historyRoot, repositoryId);
  if (!existing.valid) return existing;
  const recordsDirectory = join(resolve(historyRoot), 'records');
  const previous = existing.records.find(item => item.evidence.executionId === record.evidence.executionId);
  // The lower-level append revalidates canonical authority and exact replay.
  if (previous) return appendPublicationHistory(recordsDirectory, record, repositoryId);
  const collision = combinedPublicationConflict(existing, record);
  if (collision) return collision;
  const size = Buffer.byteLength(serialiseArtifactJson(record));
  if (existing.records.length + existing.regressions.length >= MAX_HISTORY_RECORDS ||
      existing.bytes + size > MAX_HISTORY_BYTES || size > MAX_ARTIFACT_BYTES) {
    return failure('HISTORY_LIMIT', record.evidence.executionId);
  }
  return appendPublicationHistory(recordsDirectory, record, repositoryId);
}
