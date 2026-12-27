import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import { validateExpectedInventory } from '../inventory/inventory-validator';
import type { ExpectedExecutionInventory } from '../inventory/types';
import { CAPABILITY_IDS, EXECUTION_STATUSES, type ExecutionStatus } from '../types/common';
import type { ExecutionProvenance } from '../types/provenance';
import { PERFORMANCE_SCENARIOS, PLAYWRIGHT_PROJECTS } from '../types/scope';
import { validateExecutionEvidenceAgainstInventory } from '../validation/evidence-validator';
import type { ExecutionCoverage } from '../validation/inventory-coverage';
import {
  FULL_REGRESSION_COMPONENTS,
  FULL_REGRESSION_MANIFEST_VERSION,
  FULL_REGRESSION_PLAN_VERSION,
  FULL_REGRESSION_WORKFLOW,
  type FullRegressionAssessment,
  type FullRegressionComponentAssessment,
  type FullRegressionManifest,
  type FullRegressionPlan,
  type FullRegressionSource,
} from './types';

type RecordValue = Record<string, unknown>;
type InvalidRegression = { valid: false; instancePath: string; message: string };
type Validation<T> = { valid: true; value: T } | InvalidRegression;

function invalid(instancePath: string, message: string): InvalidRegression {
  return { valid: false, instancePath, message };
}

function objectWithKeys(value: unknown, keys: readonly string[]): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

function uuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

/** Coordinated timestamps are canonical UTC milliseconds, as emitted by capture. */
function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    return false;
  }
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value;
}

function knownRevision(value: unknown): boolean {
  return objectWithKeys(value, ['commitSha', 'workingTreeState']) &&
    typeof value.commitSha === 'string' && value.commitSha.length === 40 &&
    /^[0-9a-f]{40}$/.test(value.commitSha) &&
    (value.workingTreeState === 'clean' || value.workingTreeState === 'dirty');
}

function validProvenance(value: unknown): value is ExecutionProvenance {
  const commonKeys = ['origin', 'framework', 'application'];
  const ciKeys = [...commonKeys, 'workflow', 'runId', 'runAttempt', 'ref', 'eventName'];
  if (objectWithKeys(value, commonKeys)) {
    return value.origin === 'local' && knownRevision(value.framework) && knownRevision(value.application);
  }
  return objectWithKeys(value, ciKeys) &&
    value.origin === 'github-actions' &&
    knownRevision(value.framework) && knownRevision(value.application) &&
    value.workflow === FULL_REGRESSION_WORKFLOW &&
    typeof value.runId === 'string' && /^[1-9][0-9]*$/.test(value.runId) &&
    !/\s/.test(value.runId) &&
    typeof value.runAttempt === 'number' && Number.isSafeInteger(value.runAttempt) &&
    value.runAttempt > 0 &&
    typeof value.ref === 'string' && /^refs\/heads\/\S+$/.test(value.ref) && !/\s/.test(value.ref) &&
    value.eventName === 'workflow_dispatch';
}

export function validateFullRegressionPlan(input: unknown): Validation<FullRegressionPlan> {
  if (!objectWithKeys(input, ['planVersion', 'regressionId', 'startedAt', 'provenance', 'inventory', 'components'])) {
    return invalid('', 'Invalid regression plan envelope.');
  }
  if (input.planVersion !== FULL_REGRESSION_PLAN_VERSION) {
    return invalid('/planVersion', 'Unsupported regression plan version.');
  }
  if (!uuid(input.regressionId)) return invalid('/regressionId', 'Expected a canonical v4 UUID.');
  if (!timestamp(input.startedAt)) return invalid('/startedAt', 'Expected a canonical UTC timestamp.');
  if (!validProvenance(input.provenance)) {
    return invalid('/provenance', 'Expected known repository revisions and valid coordinated execution provenance.');
  }

  const inventory = validateExpectedInventory(input.inventory);
  if (!inventory.valid) return invalid('/inventory' + inventory.instancePath, inventory.message);
  if (!isDeepStrictEqual(inventory.inventory.framework, input.provenance.framework)) {
    return invalid('/inventory/framework', 'Inventory must match the reserved framework revision and working tree state.');
  }
  const projects = new Set(inventory.inventory.playwright.map(entry => entry.project));
  const capabilities = new Set<string>(inventory.inventory.playwright.map(entry => entry.capabilityId));
  const scenarios = new Set(inventory.inventory.performance.map(entry => entry.scenario));
  if (
    PLAYWRIGHT_PROJECTS.some(project => !projects.has(project)) ||
    CAPABILITY_IDS.filter(id => id !== 'api-performance').some(id => !capabilities.has(id))
  ) {
    return invalid('/inventory/playwright', 'Full regression requires all configured Playwright projects and functional capabilities.');
  }
  if (PERFORMANCE_SCENARIOS.some(scenario => !scenarios.has(scenario))) {
    return invalid('/inventory/performance', 'Full regression requires all configured performance scenarios.');
  }

  if (!objectWithKeys(input.components, FULL_REGRESSION_COMPONENTS)) {
    return invalid('/components', 'Exactly two independent components are required: Playwright and k6.');
  }
  const ids = new Set([input.regressionId]);
  for (const source of FULL_REGRESSION_COMPONENTS) {
    const component = input.components[source];
    if (!objectWithKeys(component, ['executionId', 'scope']) || !uuid(component.executionId)) {
      return invalid('/components/' + source, 'Expected a reserved component execution UUID and full scope.');
    }
    if (ids.has(component.executionId)) {
      return invalid('/components/' + source + '/executionId', 'Regression and component identities must be distinct.');
    }
    ids.add(component.executionId);
    if (!isDeepStrictEqual(component.scope, { source, mode: 'full' })) {
      return invalid('/components/' + source + '/scope', 'Component scope must be its independent full suite.');
    }
  }

  return { valid: true, value: structuredClone(input) as unknown as FullRegressionPlan };
}

export function createFullRegressionPlan(
  inventory: ExpectedExecutionInventory,
  provenance: ExecutionProvenance,
  startedAt = new Date().toISOString(),
): FullRegressionPlan {
  const validation = validateFullRegressionPlan({
    planVersion: FULL_REGRESSION_PLAN_VERSION,
    regressionId: randomUUID(),
    startedAt,
    provenance,
    inventory,
    components: {
      playwright: { executionId: randomUUID(), scope: { source: 'playwright', mode: 'full' } },
      k6: { executionId: randomUUID(), scope: { source: 'k6', mode: 'full' } },
    },
  });
  if (!validation.valid) throw new Error(validation.instancePath + ': ' + validation.message);
  return validation.value;
}

export function validateFullRegressionManifest(input: unknown): Validation<FullRegressionManifest> {
  if (!objectWithKeys(input, ['manifestVersion', 'plan', 'finishedAt', 'executionStatus'])) {
    return invalid('', 'Invalid regression manifest envelope.');
  }
  if (input.manifestVersion !== FULL_REGRESSION_MANIFEST_VERSION) {
    return invalid('/manifestVersion', 'Unsupported regression manifest version.');
  }
  const plan = validateFullRegressionPlan(input.plan);
  if (!plan.valid) return invalid('/plan' + plan.instancePath, plan.message);
  if (!timestamp(input.finishedAt) || input.finishedAt < plan.value.startedAt) {
    return invalid('/finishedAt', 'Regression finish must be a canonical timestamp at or after its start.');
  }
  if (typeof input.executionStatus !== 'string' || !EXECUTION_STATUSES.some(status => status === input.executionStatus)) {
    return invalid('/executionStatus', 'Unsupported regression execution status.');
  }
  return {
    valid: true,
    value: {
      manifestVersion: FULL_REGRESSION_MANIFEST_VERSION,
      plan: plan.value,
      finishedAt: input.finishedAt,
      executionStatus: input.executionStatus as ExecutionStatus,
    },
  };
}

export function createFullRegressionManifest(
  plan: FullRegressionPlan,
  executionStatus: ExecutionStatus,
  finishedAt = new Date().toISOString(),
): FullRegressionManifest {
  const validation = validateFullRegressionManifest({
    manifestVersion: FULL_REGRESSION_MANIFEST_VERSION, plan, finishedAt, executionStatus,
  });
  if (!validation.valid) throw new Error(validation.instancePath + ': ' + validation.message);
  return validation.value;
}

function missingCoverage(plan: FullRegressionPlan, source: FullRegressionSource): ExecutionCoverage {
  const entries = source === 'playwright' ? plan.inventory.playwright : plan.inventory.performance;
  const counts = (expected: number) => ({
    expected, complete: 0, partial: 0, missing: expected, completeness: 'missing' as const,
  });
  return {
    ...counts(entries.length),
    capabilities: CAPABILITY_IDS.flatMap(capabilityId => {
      const expected = entries.filter(entry => entry.capabilityId === capabilityId).length;
      return expected > 0 ? [{ capabilityId, ...counts(expected) }] : [];
    }),
  };
}

/**
 * Reconcile only the explicitly selected documents against a pre-existing plan.
 * This establishes internal identity, chronology, inventory and outcome consistency.
 * It does not authenticate a reservation, establish checkout content equality for
 * dirty repositories, or authorise publication. Those are independent boundaries.
 */
export function reconcileFullRegression(
  input: unknown,
  associatedInputs: readonly unknown[],
): Validation<FullRegressionAssessment> {
  const manifest = validateFullRegressionManifest(input);
  if (!manifest.valid) return manifest;
  const { plan, finishedAt, executionStatus } = manifest.value;
  if (!Array.isArray(associatedInputs) || associatedInputs.length > FULL_REGRESSION_COMPONENTS.length) {
    return invalid('/associatedInputs', 'Expected at most one evidence document per reserved component.');
  }
  const components: FullRegressionComponentAssessment[] = FULL_REGRESSION_COMPONENTS.map(source => ({
    source,
    executionId: plan.components[source].executionId,
    evidence: null,
    coverage: missingCoverage(plan, source),
  }));

  for (const [index, associated] of associatedInputs.entries()) {
    const path = '/associatedInputs/' + index;
    if (!objectWithKeys(associated, ['evidence', 'referenceInventory'])) {
      return invalid(path, 'Expected evidence and its associated reference inventory.');
    }
    if (!isDeepStrictEqual(associated.referenceInventory, plan.inventory)) {
      return invalid(path + '/referenceInventory', 'Associated inventory differs from the reserved inventory.');
    }
    const validated = validateExecutionEvidenceAgainstInventory(associated.evidence, plan.inventory);
    if (!validated.valid) {
      return invalid(path + '/evidence', 'Component failed independent ' + validated.stage + ' validation.');
    }

    const evidence = validated.evidence;
    if (evidence.source === 'browserstack') {
      return invalid(path + '/evidence/source', 'Targeted cloud execution is outside the full regression.');
    }
    const expected = plan.components[evidence.source];
    const component = components.find(entry => entry.source === evidence.source)!;
    if (component.evidence !== null) return invalid(path, 'Duplicate component evidence.');
    if (evidence.regressionId !== plan.regressionId || evidence.executionId !== expected.executionId) {
      return invalid(path + '/evidence', 'Evidence does not match the reserved regression and component identities.');
    }
    if (!isDeepStrictEqual(evidence.scope, expected.scope)) {
      return invalid(path + '/evidence/scope', 'Component did not execute its reserved full scope.');
    }
    if (!isDeepStrictEqual(evidence.provenance, plan.provenance)) {
      return invalid(path + '/evidence/provenance', 'Component provenance differs from the reserved regression.');
    }
    if (
      !timestamp(evidence.startedAt) || !timestamp(evidence.finishedAt) ||
      evidence.startedAt < plan.startedAt || evidence.finishedAt > finishedAt
    ) return invalid(path + '/evidence', 'Component timestamps fall outside the reserved regression window.');
    if (executionStatus === 'failed-to-start' && evidence.executionStatus !== 'failed-to-start') {
      return invalid(path + '/evidence/executionStatus', 'A regression that failed to start cannot contain a started component.');
    }

    component.evidence = structuredClone(evidence);
    component.coverage = validated.coverage;
  }

  const [functional, performance] = components;
  if (
    functional.evidence !== null && performance.evidence !== null &&
    functional.evidence.finishedAt > performance.evidence.startedAt
  ) return invalid('/associatedInputs', 'Playwright must finish before independent k6 execution starts.');

  const completeness = components.every(component => component.coverage.completeness === 'complete')
    ? 'complete'
    : components.every(component => component.coverage.completeness === 'missing')
      ? 'missing'
      : 'partial';

  return { valid: true, value: { manifest: manifest.value, components, completeness } };
}
