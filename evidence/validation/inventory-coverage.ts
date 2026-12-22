import { selectExpectedInventory } from '../inventory/scope-selection';
import type {
  ExpectedExecutionInventory,
  InventoryEntry,
} from '../inventory/types';
import type {
  CapabilityId,
  EvidenceCompleteness,
} from '../types/common';
import type { ExecutionEvidence } from '../types/execution-evidence';
import type { FunctionalResult } from '../types/functional-result';
import type { PerformanceResult } from '../types/performance-result';
import type { SemanticValidationError } from './semantic-errors';

type ExecutionResult = FunctionalResult | PerformanceResult;

export interface CoverageCounts {
  expected: number;
  complete: number;
  partial: number;
  missing: number;
  completeness: EvidenceCompleteness;
}

export interface CapabilityCoverage extends CoverageCounts {
  capabilityId: CapabilityId;
}

export interface ExecutionCoverage extends CoverageCounts {
  capabilities: CapabilityCoverage[];
}

export type InventoryReconciliationResult =
  | { valid: true; coverage: ExecutionCoverage }
  | { valid: false; errors: SemanticValidationError[] };

function executionKey(entry: InventoryEntry | ExecutionResult): string {
  return entry.source === 'k6'
    ? JSON.stringify([entry.source, entry.scenario])
    : JSON.stringify([entry.source, entry.project, entry.testId]);
}

function metadataMatches(
  expected: InventoryEntry,
  actual: ExecutionResult,
  capabilityId: CapabilityId,
): boolean {
  if (
    expected.capabilityId !== capabilityId ||
    expected.source !== actual.source ||
    expected.file !== actual.file
  ) {
    return false;
  }

  if (expected.source === 'k6' && actual.source === 'k6') {
    return expected.scenario === actual.scenario;
  }

  if (expected.source !== 'k6' && actual.source !== 'k6') {
    return (
      expected.project === actual.project &&
      expected.testId === actual.testId &&
      expected.titlePath.length === actual.titlePath.length &&
      expected.titlePath.every((title, index) => title === actual.titlePath[index])
    );
  }

  return false;
}

/**
 * A complete observation is a definitive assessment, not necessarily a pass.
 * Skipped/interrupted functional results are explicit but incomplete evidence.
 * A performance placeholder without workload observations remains missing.
 */
function observationCompleteness(result: ExecutionResult): EvidenceCompleteness {
  if (result.kind === 'functional') {
    return result.outcome === 'skipped' || result.outcome === 'interrupted'
      ? 'partial'
      : 'complete';
  }

  if (
    result.executionStatus === 'completed' &&
    result.outcome !== 'not-assessed'
  ) {
    return 'complete';
  }

  if (
    result.metrics !== undefined ||
    result.thresholds.some(
      threshold => threshold.outcome !== 'not-assessed' || threshold.actualValue !== undefined,
    )
  ) {
    return 'partial';
  }

  return 'missing';
}

function summarise(observations: readonly EvidenceCompleteness[]): CoverageCounts {
  const expected = observations.length;
  const complete = observations.filter(value => value === 'complete').length;
  const partial = observations.filter(value => value === 'partial').length;
  const missing = expected - complete - partial;

  return {
    expected,
    complete,
    partial,
    missing,
    completeness: complete === expected && expected > 0
      ? 'complete'
      : complete + partial > 0
        ? 'partial'
        : 'missing',
  };
}

/**
 * Matches a structurally valid evidence document to its selected inventory.
 * Derives coverage independently of the document's claimed completeness.
 * Outcome classifications are checked separately by source-specific validators.
 */
export function reconcileExecutionInventory(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
): InventoryReconciliationResult {
  let expectedEntries: InventoryEntry[];

  try {
    expectedEntries = selectExpectedInventory(inventory, evidence.scope);
  } catch {
    return {
      valid: false,
      errors: [{
        code: 'INVENTORY_SCOPE_MISMATCH',
        instancePath: '/scope',
        message: 'Execution scope cannot be resolved against the expected inventory.',
      }],
    };
  }

  const errors: SemanticValidationError[] = [];
  const expectedByKey = new Map<string, InventoryEntry>();
  const expectedCapabilities = new Set<CapabilityId>();

  for (const entry of expectedEntries) {
    const key = executionKey(entry);

    if (expectedByKey.has(key)) {
      return {
        valid: false,
        errors: [{
          code: 'DUPLICATE_EXPECTED_EXECUTION',
          instancePath: '/scope',
          message: 'The selected inventory contains duplicate execution identities.',
        }],
      };
    }

    expectedByKey.set(key, entry);
    expectedCapabilities.add(entry.capabilityId);
  }

  const seenCapabilities = new Set<CapabilityId>();
  const seenExecutions = new Set<string>();
  const observed = new Map<string, EvidenceCompleteness>();

  evidence.capabilities.forEach((capability, capabilityIndex) => {
    const path = `/capabilities/${capabilityIndex}`;
    const capabilityId = capability.capabilityId;

    if (!expectedCapabilities.has(capabilityId)) {
      errors.push({
        code: 'UNEXPECTED_CAPABILITY',
        instancePath: `${path}/capabilityId`,
        message: 'Capability is outside the selected execution scope.',
      });
    }

    if (seenCapabilities.has(capabilityId)) {
      errors.push({
        code: 'DUPLICATE_CAPABILITY',
        instancePath: `${path}/capabilityId`,
        message: 'Capability evidence must occur only once per execution.',
      });
    }
    seenCapabilities.add(capabilityId);

    capability.results.forEach((result, resultIndex) => {
      const resultPath = `${path}/results/${resultIndex}`;
      const key = executionKey(result);

      if (seenExecutions.has(key)) {
        errors.push({
          code: 'DUPLICATE_EXECUTION',
          instancePath: resultPath,
          message: 'An expected execution must not be reported more than once.',
        });
        return;
      }
      seenExecutions.add(key);

      const expected = expectedByKey.get(key);

      if (!expected) {
        errors.push({
          code: 'UNEXPECTED_EXECUTION',
          instancePath: resultPath,
          message: 'Result is not part of the selected execution inventory.',
        });
        return;
      }

      if (!metadataMatches(expected, result, capabilityId)) {
        errors.push({
          code: 'EXECUTION_METADATA_MISMATCH',
          instancePath: resultPath,
          message: 'Result specification, title or capability does not match the expected execution.',
        });
        return;
      }

      observed.set(key, observationCompleteness(result));
    });
  });

  if (errors.length > 0) return { valid: false, errors };

  const byCapability = new Map<CapabilityId, EvidenceCompleteness[]>();
  const allObservations: EvidenceCompleteness[] = [];

  for (const [key, entry] of expectedByKey) {
    const observation = observed.get(key) ?? 'missing';
    const observations = byCapability.get(entry.capabilityId) ?? [];

    observations.push(observation);
    byCapability.set(entry.capabilityId, observations);
    allObservations.push(observation);
  }

  const capabilities = [...byCapability.entries()]
    .map(([capabilityId, observations]) => ({
      capabilityId,
      ...summarise(observations),
    }))
    .sort((a, b) => a.capabilityId < b.capabilityId ? -1 : a.capabilityId > b.capabilityId ? 1 : 0);

  return {
    valid: true,
    coverage: {
      ...summarise(allObservations),
      capabilities,
    },
  };
}

/**
 * Checks declared completeness against a coverage summary already derived
 * from the selected inventory. The unified validator supplies this summary
 * only after identity and outcome validation have succeeded.
 */
export function validateDeclaredCoverage(
  evidence: ExecutionEvidence,
  coverage: ExecutionCoverage,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];

  if (evidence.completeness !== coverage.completeness) {
    errors.push({
      code: 'EXECUTION_COMPLETENESS_MISMATCH',
      instancePath: '/completeness',
      message: `Execution completeness must be ${coverage.completeness} for the selected inventory.`,
    });
  }

  evidence.capabilities.forEach((capability, index) => {
    const expected = coverage.capabilities.find(
      entry => entry.capabilityId === capability.capabilityId,
    );

    if (expected && capability.completeness !== expected.completeness) {
      errors.push({
        code: 'CAPABILITY_COMPLETENESS_MISMATCH',
        instancePath: `/capabilities/${index}/completeness`,
        message: `Capability completeness must be ${expected.completeness} for the selected inventory.`,
      });
    }
  });

  return errors;
}

export function validateInventoryCoverage(
  evidence: ExecutionEvidence,
  inventory: ExpectedExecutionInventory,
): SemanticValidationError[] {
  const reconciliation = reconcileExecutionInventory(evidence, inventory);

  return reconciliation.valid
    ? validateDeclaredCoverage(evidence, reconciliation.coverage)
    : reconciliation.errors;
}
