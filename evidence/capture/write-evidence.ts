import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  validateExecutionEvidenceAgainstInventory,
  type EvidenceValidationResult,
} from '../validation/evidence-validator';
import type { ExecutionCoverage } from '../validation/inventory-coverage';
import { writeExclusiveJson } from './artifact-file';

export type EvidenceWriteResult =
  | { written: true; file: string; coverage: ExecutionCoverage }
  | { written: false; validation: Extract<EvidenceValidationResult, { valid: false }> };

/**
 * Writes a local evidence artifact only after unified validation succeeds.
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
  const snapshot: unknown = JSON.parse(JSON.stringify(validation.evidence));
  const persisted = validateExecutionEvidenceAgainstInventory(snapshot, inventory);

  if (!persisted.valid) return { written: false, validation: persisted };

  const file = writeExclusiveJson(
    outputDirectory,
    persisted.evidence.executionId,
    persisted.evidence,
  );

  return { written: true, file, coverage: persisted.coverage };
}
