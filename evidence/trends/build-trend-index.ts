import { createHash } from 'node:crypto';

import { aggregateExecutionEvidence } from '../aggregation/aggregate-evidence';
import type {
  AggregatedExecutionEvidence, AggregationInput, ExecutionAggregationError,
  ExecutionSummary,
} from '../aggregation/types';
import { validateExpectedInventory } from '../inventory/inventory-validator';
import { selectExpectedInventory } from '../inventory/scope-selection';
import type { ExpectedExecutionInventory, InventoryEntry, PerformanceInventoryEntry } from '../inventory/types';
import type { FullRegressionPlan } from '../regression/types';
import type { CapabilityId, ExecutionOrigin } from '../types/common';
import type { ExecutionEvidence } from '../types/execution-evidence';
import type { ExecutionScope } from '../types/scope';
import type { CoverageCounts } from '../validation/inventory-coverage';

export const TREND_INDEX_VERSION = 1 as const;

export interface TrendObservation {
  executionId: string;
  regressionId?: string;
  startedAt: string;
  finishedAt: string;
  provenance: ExecutionSummary['provenance'];
  executionStatus: ExecutionSummary['executionStatus'];
  executionCoverage: CoverageCounts;
  capabilityCoverage: CoverageCounts;
  // A complete failed assessment is eligible. Partial or missing coverage
  // cannot contribute a complete-run measurement to a continuous trend.
  eligibleForTrend: boolean;
}

/** Independently reserved configuration, including workloads with no results. */
export type PerformanceTrendSelection = Pick<PerformanceInventoryEntry, 'scenario' | 'workload' | 'thresholds' | 'checks'>;

export interface TrendComparisonGroup {
  groupId: string;
  // Matching across origins is possible without pooling their observations.
  comparisonId: string;
  capabilityId: CapabilityId;
  origin: ExecutionOrigin;
  scope: ExecutionScope;
  selectedExecutions: number;
  // Present for k6 groups, derived from selection rather than measurements.
  performanceSelection?: PerformanceTrendSelection[];
  completeObservations: number;
  observations: TrendObservation[];
}

export interface TrendIndex {
  trendIndexVersion: typeof TREND_INDEX_VERSION;
  groups: TrendComparisonGroup[];
}

export type TrendIndexResult =
  | { valid: true; aggregation: AggregatedExecutionEvidence; index: TrendIndex }
  | { valid: false; error: ExecutionAggregationError }
  | { valid: false; error: {
      code: 'INVALID_TREND_REFERENCE_INVENTORY';
      inputIndex: number;
      instancePath: string;
      message: string;
    } };

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function normaliseScope(scope: ExecutionScope): ExecutionScope {
  if (scope.mode === 'full') {
    return scope.source === 'playwright'
      ? { source: 'playwright', mode: 'full' }
      : { source: 'k6', mode: 'full' };
  }
  if (scope.source === 'browserstack') {
    return { source: scope.source, mode: scope.mode, project: scope.project, scenario: scope.scenario };
  }
  if (scope.source === 'k6') {
    return { source: scope.source, mode: scope.mode, scenarios: [...scope.scenarios].sort(compareText) };
  }
  return {
    source: scope.source,
    mode: scope.mode,
    projects: [...scope.projects].sort(compareText),
    ...(scope.testIds === undefined ? {} : { testIds: [...scope.testIds].sort(compareText) }),
  };
}

/** Canonical tuples use only independently supplied selection metadata, never
 * recorded outcomes, mutable revisions, measurement values or result order. */
function entryKey(entry: InventoryEntry): string {
  if (entry.source !== 'k6') {
    return JSON.stringify([
      entry.source, entry.capabilityId, entry.project, entry.testId,
      entry.file, entry.titlePath,
      entry.source === 'browserstack' ? entry.scenario : null,
    ]);
  }
  const workload = entry.workload;
  return JSON.stringify([
    entry.source, entry.capabilityId, entry.scenario, entry.file,
    [
      workload.executor, workload.virtualUsers, workload.durationMs,
      workload.gracefulStopMs, workload.thinkTimeMs,
    ],
    entry.thresholds.map(threshold =>
      JSON.stringify([threshold.metric, threshold.expression, threshold.unit]),
    ).sort(compareText),
    [...entry.checks].sort(compareText),
  ]);
}

function performanceSelection(
  inventory: ExpectedExecutionInventory,
  scope: ExecutionScope,
): PerformanceTrendSelection[] {
  return selectExpectedInventory(inventory, scope)
    .filter((entry): entry is PerformanceInventoryEntry => entry.source === 'k6')
    .sort((a, b) => compareText(a.scenario, b.scenario))
    .map(entry => ({
      scenario: entry.scenario,
      workload: { ...entry.workload },
      thresholds: entry.thresholds.map(({ metric, expression, unit }) => ({ metric, expression, unit }))
        .sort((a, b) => compareText(
          JSON.stringify([a.metric, a.expression, a.unit]),
          JSON.stringify([b.metric, b.expression, b.unit]),
        )),
      checks: [...entry.checks].sort(compareText),
    }));
}

function comparison(
  capabilityId: CapabilityId,
  scope: ExecutionScope,
  inventory: ExpectedExecutionInventory,
): { comparisonId: string; selectedExecutions: number } {
  const entries = selectExpectedInventory(inventory, scope)
    .filter(entry => entry.capabilityId === capabilityId)
    .map(entryKey)
    .sort(compareText);
  return {
    comparisonId: hash([TREND_INDEX_VERSION, capabilityId, scope, entries]),
    selectedExecutions: entries.length,
  };
}

/** Compare the entire reserved functional and performance selection, including
 * a component that never produced evidence. Unselected cloud inventory is not
 * a dimension of a coordinated full regression. The caller supplies a validated plan. */
export function coordinatedComparison(plan: FullRegressionPlan): {
  comparisonId: string;
  groupId: string;
  selectedFunctionalExecutions: number;
  selectedPerformanceWorkloads: number;
} {
  const functionalScope = normaliseScope(plan.components.playwright.scope);
  const performanceScope = normaliseScope(plan.components.k6.scope);
  const functional = selectExpectedInventory(plan.inventory, functionalScope).map(entryKey).sort(compareText);
  const performance = selectExpectedInventory(plan.inventory, performanceScope).map(entryKey).sort(compareText);
  const comparisonId = hash([
    TREND_INDEX_VERSION, 'coordinated-regression',
    [functionalScope, functional], [performanceScope, performance],
  ]);
  return {
    comparisonId,
    groupId: hash([TREND_INDEX_VERSION, comparisonId, plan.provenance.origin]),
    selectedFunctionalExecutions: functional.length,
    selectedPerformanceWorkloads: performance.length,
  };
}

/** Revalidate the entire batch before constructing any comparison group.
 * A valid result establishes recorded comparability, not publication authority
 * or proof that repository contents/environment/test implementations were equal.
 * The returned aggregation is reusable by the existing dashboard projection. */
export function buildTrendIndex(inputs: readonly AggregationInput[]): TrendIndexResult {
  for (const [inputIndex, input] of inputs.entries()) {
    const checked = validateExpectedInventory(input.inventory);
    if (!checked.valid) {
      return { valid: false, error: {
        code: 'INVALID_TREND_REFERENCE_INVENTORY', inputIndex,
        instancePath: checked.instancePath, message: checked.message,
      } };
    }
  }

  const aggregated = aggregateExecutionEvidence(inputs);
  if (!aggregated.valid) return aggregated;
  // Successful aggregation structurally validates each document, reconciles
  // its independent inventory and rejects duplicate execution identities.
  const inventories = new Map(inputs.map(input =>
    [(input.evidence as ExecutionEvidence).executionId, input.inventory] as const,
  ));
  const groups = new Map<string, TrendComparisonGroup>();

  // Reverse the canonical aggregate order for chronological observations,
  // preserving sub-millisecond precision and deterministic identity tie breaks.
  for (const execution of [...aggregated.aggregation.executions].reverse()) {
    const inventory = inventories.get(execution.executionId)!;
    const scope = normaliseScope(execution.scope);
    const origin = execution.provenance.origin;
    for (const capability of execution.capabilities) {
      const { capabilityId } = capability;
      const { comparisonId, selectedExecutions } = comparison(capabilityId, scope, inventory);
      const groupId = hash([TREND_INDEX_VERSION, comparisonId, origin]);
      let group = groups.get(groupId);
      if (!group) {
        group = {
          groupId, comparisonId, capabilityId, origin, scope,
          selectedExecutions,
          ...(scope.source === 'k6' ? { performanceSelection: performanceSelection(inventory, scope) } : {}),
          completeObservations: 0, observations: [],
        };
        groups.set(groupId, group);
      }

      const eligibleForTrend = execution.executionStatus === 'completed' &&
        execution.coverage.completeness === 'complete' &&
        capability.coverage.completeness === 'complete';

      group.observations.push({
        executionId: execution.executionId,
        ...(execution.regressionId === undefined ? {} : { regressionId: execution.regressionId }),
        startedAt: execution.startedAt,
        finishedAt: execution.finishedAt,
        provenance: structuredClone(execution.provenance),
        executionStatus: execution.executionStatus,
        executionCoverage: structuredClone(execution.coverage),
        capabilityCoverage: structuredClone(capability.coverage),
        eligibleForTrend,
      });
      if (eligibleForTrend) group.completeObservations++;
    }
  }

  return {
    valid: true,
    aggregation: aggregated.aggregation,
    index: {
      trendIndexVersion: TREND_INDEX_VERSION,
      groups: [...groups.values()].sort((a, b) =>
        compareText(a.capabilityId, b.capabilityId) ||
        compareText(a.groupId, b.groupId),
      ),
    },
  };
}
