import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import {
  artifactPath,
  isSafeArtifactIdentifier,
  serialiseArtifactJson,
  writeExclusiveJson,
} from './artifact-file';

export const INVENTORY_ASSOCIATION_VERSION = 1 as const;
export const INVENTORY_DIRECTORY = 'inventories';

export interface ExecutionInventoryAssociation {
  associationVersion: typeof INVENTORY_ASSOCIATION_VERSION;
  executionId: string;
  evidenceSha256: string;
  inventorySha256: string;
  inventory: ExpectedExecutionInventory;
}

export interface AssociatedEvidenceFiles {
  file: string;
  inventoryFile: string;
}

function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Internal writer for an already validated, serialised pair of snapshots.
 * The inventory companion is published first, using exclusive atomic writes.
 * The evidence document is published last and retains its existing schema.
 *
 * A process terminating between writes may leave an orphan companion, not an
 * associated evidence document. Do not replace either file or remove a
 * companion on failure: the final hard link might already have succeeded.
 * The later ingestion boundary must require both matching files.
 */
export function writeAssociatedExecutionEvidence(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
  outputDirectory: string,
): AssociatedEvidenceFiles {
  const { executionId } = evidence;
  const destination = artifactPath(outputDirectory, executionId);

  // Do not retrofit an inventory onto an existing legacy or captured file.
  // lstat also detects a dangling symlink; existsSync alone would not.
  if (lstatSync(destination, { throwIfNoEntry: false }) !== undefined) {
    throw new Error('Execution evidence already exists');
  }

  const association: ExecutionInventoryAssociation = {
    associationVersion: INVENTORY_ASSOCIATION_VERSION,
    executionId,
    evidenceSha256: sha256(serialiseArtifactJson(evidence)),
    inventorySha256: sha256(serialiseArtifactJson(inventory)),
    inventory,
  };

  const inventoryFile = writeExclusiveJson(
    join(outputDirectory, INVENTORY_DIRECTORY),
    executionId,
    association,
  );
  const file = writeExclusiveJson(outputDirectory, executionId, evidence);

  return { file, inventoryFile };
}

export type InventoryAssociationError =
  | 'UNSAFE_EXECUTION_ID'
  | 'MISSING_EVIDENCE'
  | 'MISSING_INVENTORY_ASSOCIATION'
  | 'INVALID_EVIDENCE_JSON'
  | 'INVALID_INVENTORY_ASSOCIATION_JSON'
  | 'INVALID_INVENTORY_ASSOCIATION'
  | 'UNSUPPORTED_ASSOCIATION_VERSION'
  | 'EXECUTION_ID_MISMATCH'
  | 'EVIDENCE_DIGEST_MISMATCH'
  | 'INVENTORY_DIGEST_MISMATCH';

export type InventoryAssociationResult =
  | { matched: true; evidence: unknown; inventory: unknown }
  | { matched: false; code: InventoryAssociationError };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && value.length === 64 && /^[0-9a-f]{64}$/.test(value);
}

/**
 * Checks an explicitly selected pair of file contents. The expected ID comes
 * from the caller's selected execution, not from the untrusted companion.
 * A digest match establishes internal consistency, not authenticity.
 *
 * Both returned documents remain unknown. Before aggregation, controlled
 * ingestion must structurally validate the inventory, establish whether it
 * is trusted, and validate the evidence against that reference inventory.
 * No directory traversal, arbitrary file reading or publication occurs here.
 */
export function verifyExecutionInventoryAssociation(
  executionId: string,
  evidenceBytes: Buffer | undefined,
  inventoryBytes: Buffer | undefined,
): InventoryAssociationResult {
  if (!isSafeArtifactIdentifier(executionId)) {
    return { matched: false, code: 'UNSAFE_EXECUTION_ID' };
  }
  if (evidenceBytes === undefined) return { matched: false, code: 'MISSING_EVIDENCE' };
  if (inventoryBytes === undefined) return { matched: false, code: 'MISSING_INVENTORY_ASSOCIATION' };

  let evidence: unknown;
  let association: unknown;
  // Reject malformed UTF-8 as well as malformed JSON rather than silently
  // replacing undecodable bytes with replacement characters.
  try {
    evidence = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(evidenceBytes));
  } catch {
    return { matched: false, code: 'INVALID_EVIDENCE_JSON' };
  }
  try {
    association = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(inventoryBytes));
  } catch {
    return { matched: false, code: 'INVALID_INVENTORY_ASSOCIATION_JSON' };
  }

  if (!isRecord(association)) return { matched: false, code: 'INVALID_INVENTORY_ASSOCIATION' };
  if (association.associationVersion !== INVENTORY_ASSOCIATION_VERSION) {
    return { matched: false, code: 'UNSUPPORTED_ASSOCIATION_VERSION' };
  }
  if (
    Object.keys(association).length !== 5 ||
    typeof association.executionId !== 'string' ||
    !isSha256(association.evidenceSha256) ||
    !isSha256(association.inventorySha256) ||
    !isRecord(association.inventory)
  ) {
    return { matched: false, code: 'INVALID_INVENTORY_ASSOCIATION' };
  }

  if (
    !isRecord(evidence) ||
    evidence.executionId !== executionId ||
    association.executionId !== executionId
  ) {
    return { matched: false, code: 'EXECUTION_ID_MISMATCH' };
  }
  if (sha256(evidenceBytes) !== association.evidenceSha256) {
    return { matched: false, code: 'EVIDENCE_DIGEST_MISMATCH' };
  }
  let inventoryDigest: string;
  try {
    inventoryDigest = sha256(serialiseArtifactJson(association.inventory));
  } catch {
    return { matched: false, code: 'INVALID_INVENTORY_ASSOCIATION' };
  }

  if (inventoryDigest !== association.inventorySha256) {
    return { matched: false, code: 'INVENTORY_DIGEST_MISMATCH' };
  }

  return {
    matched: true,
    evidence,
    inventory: association.inventory,
  };
}
