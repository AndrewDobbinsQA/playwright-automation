import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { aggregateExecutionEvidence } from '../aggregation/aggregate-evidence';
import type {
  AggregatedExecutionEvidence,
  AggregationInput,
  ExecutionAggregationError,
} from '../aggregation/types';
import { artifactPath, isSafeArtifactIdentifier } from '../capture/artifact-file';
import {
  INVENTORY_DIRECTORY,
  verifyExecutionInventoryAssociation,
  type InventoryAssociationError,
} from '../capture/inventory-association';
import { validateExpectedInventory } from '../inventory/inventory-validator';
import type { ExpectedExecutionInventory } from '../inventory/types';
import { isRealDirectory, readBoundedArtifact, type ArtifactReadResult } from './read-artifact';

export const MAX_INGESTION_EXECUTIONS = 100;
export const MAX_INGESTION_BYTES = 64 * 1024 * 1024;

export type IngestionPolicy =
  // Explicitly selected local documents for an unpublished preview.
  | { mode: 'local-preview' }
  // A caller independently supplies the expected inventory for each execution.
  // Matching that inventory is not proof of execution authenticity.
  | { mode: 'reference-checked'; references: ReadonlyMap<string, ExpectedExecutionInventory> };

export type IngestionError =
  | { code: 'INVALID_SELECTION' | 'UNSAFE_DIRECTORY' | 'INVALID_INGESTION_POLICY' | 'BATCH_TOO_LARGE' }
  | {
      code: 'ARTIFACT_READ_REJECTED';
      executionId: string;
      artifact: 'evidence' | 'inventory';
      reason: Extract<ArtifactReadResult, { valid: false }>['code'];
    }
  | { code: 'ASSOCIATION_REJECTED'; executionId: string; reason: InventoryAssociationError }
  | { code: 'INVALID_INVENTORY'; executionId: string; instancePath: string; message: string }
  | { code: 'REFERENCE_INVENTORY_MISSING' | 'REFERENCE_INVENTORY_MISMATCH'; executionId: string }
  | { code: 'AGGREGATION_REJECTED'; error: ExecutionAggregationError };

export type IngestionResult =
  | {
      valid: true;
      mode: IngestionPolicy['mode'];
      aggregation: AggregatedExecutionEvidence;
    }
  | { valid: false; error: IngestionError };

function failure(error: IngestionError): IngestionResult {
  return { valid: false, error };
}

/**
 * Ingest an explicit collection of immutable execution/inventory pairs, then
 * use the existing unified validation and aggregation path. No directory-wide
 * discovery, silent skipping, trust inference or writing of public results.
 */
export function ingestExecutionEvidence(
  outputDirectory: string,
  executionIds: readonly string[],
  policy: IngestionPolicy,
): IngestionResult {
  if (
    !executionIds.length || executionIds.length > MAX_INGESTION_EXECUTIONS ||
    new Set(executionIds).size !== executionIds.length ||
    !executionIds.every(id => typeof id === 'string' && isSafeArtifactIdentifier(id))
  ) return failure({ code: 'INVALID_SELECTION' });

  if (policy.mode !== 'local-preview' && policy.mode !== 'reference-checked') {
    return failure({ code: 'INVALID_INGESTION_POLICY' });
  }

  const root = resolve(outputDirectory);
  if (!isRealDirectory(root)) return failure({ code: 'UNSAFE_DIRECTORY' });
  const inventoryRoot = join(root, INVENTORY_DIRECTORY);
  // A legacy directory may have no companions, but an existing symlink or
  // non-directory must not redirect controlled reads.
  try {
    const inventoryDirectory = lstatSync(inventoryRoot, { throwIfNoEntry: false });
    if (inventoryDirectory && !inventoryDirectory.isDirectory()) {
      return failure({ code: 'UNSAFE_DIRECTORY' });
    }
  } catch {
    return failure({ code: 'UNSAFE_DIRECTORY' });
  }

  const inputs: AggregationInput[] = [];
  let totalBytes = 0;

  for (const executionId of executionIds) {
    const evidence = readBoundedArtifact(artifactPath(root, executionId));
    const inventory = readBoundedArtifact(artifactPath(inventoryRoot, executionId));

    if (!evidence.valid && evidence.code !== 'MISSING_ARTIFACT') {
      return failure({ code: 'ARTIFACT_READ_REJECTED', executionId, artifact: 'evidence', reason: evidence.code });
    }
    if (!inventory.valid && inventory.code !== 'MISSING_ARTIFACT') {
      return failure({ code: 'ARTIFACT_READ_REJECTED', executionId, artifact: 'inventory', reason: inventory.code });
    }

    totalBytes += (evidence.valid ? evidence.bytes.length : 0) +
      (inventory.valid ? inventory.bytes.length : 0);
    if (totalBytes > MAX_INGESTION_BYTES) return failure({ code: 'BATCH_TOO_LARGE' });

    const association = verifyExecutionInventoryAssociation(
      executionId,
      evidence.valid ? evidence.bytes : undefined,
      inventory.valid ? inventory.bytes : undefined,
    );
    if (!association.matched) {
      return failure({ code: 'ASSOCIATION_REJECTED', executionId, reason: association.code });
    }

    const validated = validateExpectedInventory(association.inventory);
    if (!validated.valid) {
      return failure({
        code: 'INVALID_INVENTORY', executionId,
        instancePath: validated.instancePath, message: validated.message,
      });
    }

    let reference = validated.inventory;
    if (policy.mode === 'reference-checked') {
      const independent = policy.references.get(executionId);
      if (!independent) return failure({ code: 'REFERENCE_INVENTORY_MISSING', executionId });
      const checked = validateExpectedInventory(independent);
      if (!checked.valid || !isDeepStrictEqual(checked.inventory, validated.inventory)) {
        return failure({ code: 'REFERENCE_INVENTORY_MISMATCH', executionId });
      }
      reference = checked.inventory;
    }

    inputs.push({ evidence: association.evidence, inventory: reference });
  }

  const aggregated = aggregateExecutionEvidence(inputs);
  if (!aggregated.valid) return failure({ code: 'AGGREGATION_REJECTED', error: aggregated.error });

  return { valid: true, mode: policy.mode, aggregation: aggregated.aggregation };
}
