import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  validateExecutionEvidenceAgainstInventory,
  type EvidenceValidationResult,
} from '../validation/evidence-validator';
import type { ExecutionCoverage } from '../validation/inventory-coverage';
import { serialiseArtifactJson } from './artifact-file';
import { writeAssociatedExecutionEvidence } from './inventory-association';

export type EvidenceWriteResult =
  | { written: true; file: string; inventoryFile: string; coverage: ExecutionCoverage }
  | { written: false; validation: Extract<EvidenceValidationResult, { valid: false }> };

/**
 * Writes a local evidence and inventory pair only after unified validation succeeds.
 * A valid failing or incomplete execution is still valuable evidence.
 * No publication, repository commit, or network transfer is performed here.
 */
export function writeExecutionEvidence(
  input: unknown,
  inventory: ExpectedExecutionInventory,
  outputDirectory: string,
): EvidenceWriteResult {
  const validation = validateExecutionEvidenceAgainstInventory(input, inventory);

  if (!validation.valid) return { written: false, validation };

  // Validate the exact JSON representation as well as the supplied value.
  // This keeps serialization (for example, optional undefined values) from
  // producing a file that no longer satisfies the evidence contract.
  const snapshot: unknown = JSON.parse(serialiseArtifactJson(validation.evidence));
  // The reference inventory comes from our controlled capture session, not
  // external JSON. Reconcile against its exact persisted JSON representation.
  const inventorySnapshot: ExpectedExecutionInventory = JSON.parse(serialiseArtifactJson(inventory));
  const persisted = validateExecutionEvidenceAgainstInventory(snapshot, inventorySnapshot);

  if (!persisted.valid) return { written: false, validation: persisted };

  const files = writeAssociatedExecutionEvidence(
    persisted.evidence,
    inventorySnapshot,
    outputDirectory,
  );

  return { written: true, ...files, coverage: persisted.coverage };
}
