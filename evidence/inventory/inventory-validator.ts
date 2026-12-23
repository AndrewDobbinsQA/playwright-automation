import { isDeepStrictEqual } from 'node:util';

import {
  BROWSERSTACK_PROJECTS,
  BROWSERSTACK_SCENARIOS,
  PERFORMANCE_SCENARIOS,
  PLAYWRIGHT_PROJECTS,
} from '../types/scope';
import {
  PERFORMANCE_THRESHOLD_METRICS,
  PERFORMANCE_THRESHOLD_UNITS,
} from '../types/performance-result';
import { evaluatePerformanceThreshold } from '../validation/performance-thresholds';
import { createTestId } from './test-identity';
import type { ExpectedExecutionInventory, ExpectedPerformanceThreshold } from './types';

export type InventoryValidationResult =
  | { valid: true; inventory: ExpectedExecutionInventory }
  | { valid: false; instancePath: string; message: string };

type RecordValue = Record<string, unknown>;

function objectWithKeys(value: unknown, keys: readonly string[]): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

function oneOf(value: unknown, choices: readonly string[]): value is string {
  return typeof value === 'string' && choices.includes(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function nonEmptyStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(nonEmptyString);
}

function integerAtLeast(value: unknown, minimum: number): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function relativeFile(value: unknown, directory: string, extension: string): value is string {
  return typeof value === 'string' &&
    value.startsWith(directory) && value.endsWith(extension) &&
    !/[\\:\x00-\x1f\x7f]/.test(value) &&
    value.split('/').every(segment => segment.trim() && segment !== '.' && segment !== '..');
}

function invalid(instancePath: string, message: string): InventoryValidationResult {
  return { valid: false, instancePath, message };
}

const functionalCapabilities = [
  'standalone-ui', 'standalone-api', 'standalone-database',
  'combined-ui-api', 'combined-ui-api-database',
] as const;

function validFunctionalMetadata(entry: RecordValue): boolean {
  if (
    !oneOf(entry.capabilityId, functionalCapabilities) ||
    !nonEmptyStrings(entry.titlePath) ||
    !relativeFile(entry.file, 'tests/', '.spec.ts')
  ) return false;

  const directory = entry.capabilityId.startsWith('combined-')
    ? 'combined'
    : entry.capabilityId.substring('standalone-'.length);

  if (!entry.file.startsWith(`tests/${directory}/`)) return false;

  try {
    return entry.testId === createTestId(entry.file, entry.titlePath);
  } catch {
    return false;
  }
}

function validProjectCapability(project: string, capabilityId: unknown): boolean {
  if (project === 'api') return capabilityId === 'standalone-api';
  if (project === 'database') return capabilityId === 'standalone-database';
  if (project.startsWith('combined-')) {
    return capabilityId === 'combined-ui-api' || capabilityId === 'combined-ui-api-database';
  }
  return capabilityId === 'standalone-ui';
}

function sameLogicalTest(first: RecordValue, second: RecordValue): boolean {
  return first.file === second.file && first.capabilityId === second.capabilityId &&
    isDeepStrictEqual(first.titlePath, second.titlePath);
}

/**
 * Runtime boundary for a JSON inventory snapshot. Reject unknown fields,
 * invalid identities, ambiguous entries and unsupported workload definitions.
 * This establishes structural and internal consistency only; it cannot prove
 * that all actual tests at a claimed revision were discovered independently.
 */
export function validateExpectedInventory(input: unknown): InventoryValidationResult {
  if (!objectWithKeys(input, ['framework', 'playwright', 'browserstack', 'performance'])) {
    return invalid('', 'Invalid expected inventory envelope.');
  }

  const revision = input.framework;
  if (
    !objectWithKeys(revision, ['commitSha', 'workingTreeState']) ||
    typeof revision.commitSha !== 'string' || revision.commitSha.length !== 40 ||
    !/^[a-f0-9]{40}$/.test(revision.commitSha) ||
    !oneOf(revision.workingTreeState, ['clean', 'dirty', 'unknown'])
  ) return invalid('/framework', 'A valid, known framework revision is required.');

  if (!Array.isArray(input.playwright) || !input.playwright.length) {
    return invalid('/playwright', 'Expected non-empty Playwright inventory.');
  }
  if (!Array.isArray(input.browserstack) || !input.browserstack.length) {
    return invalid('/browserstack', 'Expected non-empty BrowserStack inventory.');
  }
  if (!Array.isArray(input.performance) || !input.performance.length) {
    return invalid('/performance', 'Expected non-empty performance inventory.');
  }

  const logicalTests = new Map<unknown, RecordValue>();
  const playwrightKeys = new Set<string>();

  for (const [index, entry] of input.playwright.entries()) {
    const path = `/playwright/${index}`;
    if (
      !objectWithKeys(entry, ['source', 'project', 'capabilityId', 'file', 'titlePath', 'testId']) ||
      entry.source !== 'playwright' ||
      !oneOf(entry.project, PLAYWRIGHT_PROJECTS) ||
      !validFunctionalMetadata(entry) ||
      !validProjectCapability(entry.project, entry.capabilityId)
    ) return invalid(path, 'Invalid Playwright inventory entry.');

    const key = JSON.stringify([entry.project, entry.testId]);
    if (playwrightKeys.has(key)) return invalid(path, 'Duplicate Playwright execution identity.');
    playwrightKeys.add(key);

    const previous = logicalTests.get(entry.testId);
    if (previous !== undefined && !sameLogicalTest(previous, entry)) {
      return invalid(path, 'Inconsistent canonical test metadata.');
    }
    logicalTests.set(entry.testId, entry);
  }

  const browserstackKeys = new Set<string>();
  const browserstackTests = new Set<string>();
  const scenarioIds = new Map<string, unknown>();
  const scenarioById = new Map<unknown, string>();

  for (const [index, entry] of input.browserstack.entries()) {
    const path = `/browserstack/${index}`;
    if (
      !objectWithKeys(entry, ['source', 'project', 'scenario', 'capabilityId', 'file', 'titlePath', 'testId']) ||
      entry.source !== 'browserstack' ||
      !oneOf(entry.project, BROWSERSTACK_PROJECTS) ||
      !oneOf(entry.scenario, BROWSERSTACK_SCENARIOS) ||
      !validFunctionalMetadata(entry) ||
      (entry.capabilityId !== 'standalone-ui' && entry.capabilityId !== 'combined-ui-api' &&
        entry.capabilityId !== 'combined-ui-api-database')
    ) return invalid(path, 'Invalid BrowserStack inventory entry.');

    const canonical = logicalTests.get(entry.testId);
    if (!canonical || !sameLogicalTest(canonical, entry)) {
      return invalid(path, 'BrowserStack identity does not match the Playwright inventory.');
    }

    const key = JSON.stringify([entry.project, entry.scenario]);
    const execution = JSON.stringify([entry.project, entry.testId]);
    if (browserstackKeys.has(key) || browserstackTests.has(execution)) {
      return invalid(path, 'Duplicate BrowserStack execution identity.');
    }
    browserstackKeys.add(key);
    browserstackTests.add(execution);

    if (
      (scenarioIds.has(entry.scenario) && scenarioIds.get(entry.scenario) !== entry.testId) ||
      (scenarioById.has(entry.testId) && scenarioById.get(entry.testId) !== entry.scenario)
    ) return invalid(path, 'Ambiguous BrowserStack scenario mapping.');

    scenarioIds.set(entry.scenario, entry.testId);
    scenarioById.set(entry.testId, entry.scenario);
  }

  const performanceScenarios = new Set<string>();

  for (const [index, entry] of input.performance.entries()) {
    const path = `/performance/${index}`;
    if (
      !objectWithKeys(entry, ['source', 'scenario', 'file', 'capabilityId', 'workload', 'thresholds', 'checks']) ||
      entry.source !== 'k6' || entry.capabilityId !== 'api-performance' ||
      !oneOf(entry.scenario, PERFORMANCE_SCENARIOS) ||
      !relativeFile(entry.file, 'performance/tests/', '.ts')
    ) return invalid(path, 'Invalid performance inventory entry.');

    if (performanceScenarios.has(entry.scenario)) return invalid(path, 'Duplicate performance scenario.');
    performanceScenarios.add(entry.scenario);

    const workload = entry.workload;
    if (
      !objectWithKeys(workload, ['executor', 'virtualUsers', 'durationMs', 'gracefulStopMs', 'thinkTimeMs']) ||
      workload.executor !== 'constant-vus' ||
      !integerAtLeast(workload.virtualUsers, 1) || !integerAtLeast(workload.durationMs, 1) ||
      !integerAtLeast(workload.gracefulStopMs, 0) || !integerAtLeast(workload.thinkTimeMs, 0)
    ) return invalid(`${path}/workload`, 'Invalid performance workload.');

    if (!nonEmptyStrings(entry.checks) || new Set(entry.checks).size !== entry.checks.length) {
      return invalid(`${path}/checks`, 'Expected unique, non-empty check names.');
    }

    if (!Array.isArray(entry.thresholds) || !entry.thresholds.length) {
      return invalid(`${path}/thresholds`, 'Expected non-empty performance thresholds.');
    }

    const thresholds = new Set<string>();
    for (const [thresholdIndex, threshold] of entry.thresholds.entries()) {
      const thresholdPath = `${path}/thresholds/${thresholdIndex}`;
      if (
        !objectWithKeys(threshold, ['metric', 'expression', 'unit']) ||
        !oneOf(threshold.metric, PERFORMANCE_THRESHOLD_METRICS) ||
        !oneOf(threshold.unit, PERFORMANCE_THRESHOLD_UNITS) ||
        !nonEmptyString(threshold.expression) ||
        !evaluatePerformanceThreshold(threshold as unknown as ExpectedPerformanceThreshold).supported
      ) return invalid(thresholdPath, 'Invalid or unsupported threshold definition.');

      const key = JSON.stringify([threshold.metric, threshold.expression, threshold.unit]);
      if (thresholds.has(key)) return invalid(thresholdPath, 'Duplicate performance threshold.');
      thresholds.add(key);
    }
  }

  // Only the explicitly checked JSON shape crosses this boundary.
  return { valid: true, inventory: input as unknown as ExpectedExecutionInventory };
}
