import type { ExpectedExecutionInventory } from '../inventory/types';
import {
  validateExecutionEvidence,
  type SchemaValidationError,
} from './schema-validator';
import {
  validateSemanticExecutionEvidence,
  type SemanticValidationResult,
} from './semantic-validator';

export type EvidenceValidationResult =
  | SemanticValidationResult
  | {
      valid: false;
      stage: 'schema';
      errors: SchemaValidationError[];
    };

/**
 * Common validation entry point for unknown execution evidence.
 *
 * Successful validation establishes structural and semantic consistency with
 * the supplied expected inventory at validation time. It does not establish
 * the authenticity of the original report or authorise publication.
 */
export function validateExecutionEvidenceAgainstInventory(
  input: unknown,
  inventory: ExpectedExecutionInventory,
): EvidenceValidationResult {
  const structural = validateExecutionEvidence(input);

  if (!structural.valid) {
    return {
      valid: false,
      stage: 'schema',
      errors: structural.errors,
    };
  }

  return validateSemanticExecutionEvidence(structural.evidence, inventory);
}
