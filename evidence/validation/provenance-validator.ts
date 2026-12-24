import type { ExpectedExecutionInventory } from '../inventory/types';
import type { ExecutionEvidence } from '../types/execution-evidence';
import type { SemanticValidationError } from './semantic-errors';

/**
 * Checks recorded framework provenance against the reference inventory.
 * Matching dirty or unknown working-tree states does not establish identical
 * working contents or make evidence eligible for publication.
 */
export function validateExecutionProvenance(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];
  const actual = evidence.provenance.framework;
  const expected = inventory.framework;

  if (actual.commitSha === null || expected.commitSha === null) {
    errors.push({
      code: 'UNVERIFIABLE_FRAMEWORK_REVISION',
      instancePath: '/provenance/framework/commitSha',
      message: 'A known framework revision is required to match evidence to an inventory.',
    });
  } else if (actual.commitSha !== expected.commitSha) {
    errors.push({
      code: 'FRAMEWORK_REVISION_MISMATCH',
      instancePath: '/provenance/framework/commitSha',
      message: 'Evidence framework revision does not match the expected inventory.',
    });
  }

  if (actual.workingTreeState !== expected.workingTreeState) {
    errors.push({
      code: 'FRAMEWORK_WORKING_TREE_MISMATCH',
      instancePath: '/provenance/framework/workingTreeState',
      message: 'Evidence framework working tree state does not match the expected inventory.',
    });
  }

  return errors;
}
