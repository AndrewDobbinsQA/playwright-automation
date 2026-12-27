import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { artifactPath } from '../capture/artifact-file';
import { INVENTORY_DIRECTORY } from '../capture/inventory-association';
import { readBoundedArtifact } from '../ingestion/read-artifact';
import type { ExecutionProvenance } from '../types/provenance';
import { readReservedComponent } from './orchestrate-regression';
import { FULL_REGRESSION_COMPONENTS, type FullRegressionAssessment } from './types';
import { reconcileFullRegression, validateFullRegressionManifest } from './validate-regression';

function entries(path: string, optional = false): string[] {
  const directory = lstatSync(path, { throwIfNoEntry: false });
  if (optional && directory === undefined) return [];
  if (!directory?.isDirectory()) throw new Error('Expected a real capture directory');
  return readdirSync(path).sort();
}

function exactEntries(path: string, expected: string[], optional = false): void {
  if (!isDeepStrictEqual(entries(path, optional), [...expected].sort())) {
    throw new Error('Unexpected capture directory contents');
  }
}

function readJson(path: string): unknown {
  const artifact = readBoundedArtifact(path);
  if (!artifact.valid) throw new Error('Unreadable regression document: ' + artifact.code);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(artifact.bytes));
  } catch {
    throw new Error('Invalid UTF-8 JSON regression document');
  }
}

/** Read an explicit reservation from either a local history directory or an
 * isolated downloaded bundle. The latter must contain exactly its own files.
 * Neither mode establishes publication authority. */
export function readSelectedCoordinatedCapture(
  outputDirectory: string,
  regressionId: string,
  isolated = false,
): FullRegressionAssessment {
  const rootEntries = entries(outputDirectory);
  const regressions = join(outputDirectory, 'regressions');
  const plans = join(regressions, 'plans');
  const inventories = join(outputDirectory, INVENTORY_DIRECTORY);
  entries(regressions);
  const validation = validateFullRegressionManifest(readJson(artifactPath(regressions, regressionId)));
  if (!validation.valid) throw new Error('Invalid regression manifest: ' + validation.instancePath);
  const manifest = validation.value;
  const id = manifest.plan.regressionId;
  const filename = id + '.json';
  if (regressionId !== id) throw new Error('Manifest filename differs from the regression identity');
  if (isolated) {
    exactEntries(regressions, ['plans', filename]);
    exactEntries(plans, [filename]);
  } else {
    entries(plans);
  }
  if (!isDeepStrictEqual(readJson(artifactPath(plans, id)), manifest.plan)) {
    throw new Error('Manifest plan differs from the original reservation');
  }

  const presentNames: string[] = [];
  // Check directory structure before reading associated files; do not follow
  // symlinked inventory directories even when the individual file is regular.
  const inventoryEntries = entries(inventories, true);
  const inputs = FULL_REGRESSION_COMPONENTS.flatMap(source => {
    const executionId = manifest.plan.components[source].executionId;
    const associated = readReservedComponent(outputDirectory, executionId);
    if (!associated) return [];
    presentNames.push(executionId + '.json');
    return [associated];
  });
  if (isolated) {
    if (!isDeepStrictEqual(inventoryEntries, [...presentNames].sort())) {
      throw new Error('Unexpected inventory companion contents');
    }
    exactEntries(outputDirectory, [
      'regressions', ...presentNames,
      ...(rootEntries.includes(INVENTORY_DIRECTORY) ? [INVENTORY_DIRECTORY] : []),
    ]);
  }

  const result = reconcileFullRegression(manifest, inputs);
  if (!result.valid) throw new Error('Regression capture rejected: ' + result.instancePath + ': ' + result.message);
  return result.value;
}

/**
 * Verify a fresh isolated CI capture using independently observed provenance.
 * Do not select the latest run or infer observed checkout state from evidence.
 */
export function verifyCoordinatedCapture(
  outputDirectory: string,
  expectedProvenance: ExecutionProvenance,
): FullRegressionAssessment {
  entries(outputDirectory);
  const manifests = entries(join(outputDirectory, 'regressions')).filter(name => name.endsWith('.json'));
  if (manifests.length !== 1) throw new Error('Expected exactly one terminal regression manifest');
  const result = readSelectedCoordinatedCapture(outputDirectory, manifests[0].slice(0, -5), true);
  if (!isDeepStrictEqual(result.manifest.plan.provenance, expectedProvenance)) {
    throw new Error('Regression provenance differs from the observed checkout and execution context');
  }
  return result;
}
