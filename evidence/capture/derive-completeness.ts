import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import {
  reconcileExecutionInventory,
  type ExecutionCoverage,
} from '../validation/inventory-coverage';
import type { SemanticValidationError } from '../validation/semantic-errors';

export type DerivedCompletenessResult<TEvidence extends ExecutionEvidence> =
  | { valid: true; evidence: TEvidence; coverage: ExecutionCoverage }
  | { valid: false; errors: SemanticValidationError[] };

/**
 * Shared adapter helper: populate declared completeness from the expected
 * inventory after assembling provisional results. This does not replace the
 * unified evidence validator, which also checks provenance and outcomes.
 */
export function deriveExecutionCompleteness<TEvidence extends ExecutionEvidence>(
  provisional: TEvidence,
  inventory: ExpectedExecutionInventory,
): DerivedCompletenessResult<TEvidence> {
  const reconciliation = reconcileExecutionInventory(provisional, inventory);

  if (!reconciliation.valid) return reconciliation;

  const evidence = structuredClone(provisional);
  const { coverage } = reconciliation;

  evidence.completeness = coverage.completeness;

  for (const capability of evidence.capabilities) {
    const expected = coverage.capabilities.find(entry => entry.capabilityId === capability.capabilityId);

    if (!expected) throw new Error('Reconciled capability is absent from the expected coverage');

    capability.completeness = expected.completeness;
  }

  return { valid: true, evidence, coverage };
}
