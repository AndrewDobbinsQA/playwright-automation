import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import { validateExecutionEnvelope } from './execution-envelope';
import { validateFunctionalOutcomes } from './functional-outcomes';
import {
  reconcileExecutionInventory,
  validateDeclaredCoverage,
  type ExecutionCoverage,
} from './inventory-coverage';
import { validatePerformanceOutcomes } from './performance-outcomes';
import { validateExecutionProvenance } from './provenance-validator';
import type { SemanticValidationError } from './semantic-errors';

export type SemanticValidationPhase =
  | 'execution'
  | 'inventory'
  | 'outcomes'
  | 'completeness';

export type SemanticValidationResult =
  | {
      valid: true;
      evidence: ExecutionEvidence;
      coverage: ExecutionCoverage;
    }
  | {
      valid: false;
      stage: 'semantic';
      phase: SemanticValidationPhase;
      errors: SemanticValidationError[];
    };

function failure(
  phase: SemanticValidationPhase,
  errors: SemanticValidationError[],
): SemanticValidationResult {
  return { valid: false, stage: 'semantic', phase, errors };
}

/**
 * Validates a document that has already passed structural validation against
 * a trusted, independently generated expected inventory.
 *
 * Stop at the first failing phase. In particular, do not publish derived
 * coverage if provenance, identities or individual assessments are invalid.
 */
export function validateSemanticExecutionEvidence(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
): SemanticValidationResult {
  const executionErrors = [
    ...validateExecutionEnvelope(evidence),
    ...validateExecutionProvenance(evidence, inventory),
  ];

  if (executionErrors.length > 0) return failure('execution', executionErrors);

  const reconciliation = reconcileExecutionInventory(evidence, inventory);

  if (!reconciliation.valid) return failure('inventory', reconciliation.errors);

  const outcomeErrors = evidence.source === 'k6'
    ? validatePerformanceOutcomes(evidence, inventory)
    : validateFunctionalOutcomes(evidence);

  if (outcomeErrors.length > 0) return failure('outcomes', outcomeErrors);

  const completenessErrors = validateDeclaredCoverage(evidence, reconciliation.coverage);

  if (completenessErrors.length > 0) return failure('completeness', completenessErrors);

  return {
    valid: true,
    evidence,
    coverage: reconciliation.coverage,
  };
}
