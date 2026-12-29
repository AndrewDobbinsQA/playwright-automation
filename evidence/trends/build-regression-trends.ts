import type { AggregatedExecutionEvidence } from '../aggregation/types';
import { buildRegressionDashboard } from '../dashboard/build-regression-dashboard';
import type { RegressionComponentSummary } from '../dashboard/build-regression-dashboard';
import type { FullRegressionAssessment } from '../regression/types';
import type { EvidenceCompleteness, ExecutionOrigin, ExecutionStatus } from '../types/common';
import { FUNCTIONAL_OUTCOMES, type FunctionalOutcome } from '../types/functional-result';
import { PERFORMANCE_OUTCOMES, type PerformanceOutcome } from '../types/performance-result';
import type { ExecutionProvenance } from '../types/provenance';
import type { CoverageCounts } from '../validation/inventory-coverage';
import { coordinatedComparison } from './build-trend-index';

export interface RegressionTrendComponent<Outcome extends string> {
  executionId: string;
  executionStatus: ExecutionStatus | null;
  startedAt: string | null;
  finishedAt: string | null;
  coverage: CoverageCounts;
  recordedResults: number;
  recordedOutcomes: Record<Outcome, number> | null;
  trendOutcomes: Record<Outcome, number> | null;
}

export interface RegressionTrendObservation {
  regressionId: string;
  startedAt: string;
  finishedAt: string;
  provenance: ExecutionProvenance;
  executionStatus: ExecutionStatus;
  completeness: EvidenceCompleteness;
  eligibleForTrend: boolean;
  functional: RegressionTrendComponent<FunctionalOutcome>;
  performance: RegressionTrendComponent<PerformanceOutcome>;
}

export interface RegressionTrendGroup {
  groupId: string;
  comparisonId: string;
  origin: ExecutionOrigin;
  selectedFunctionalExecutions: number;
  selectedPerformanceWorkloads: number;
  completeObservations: number;
  observations: RegressionTrendObservation[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Aggregate within a component only: functional execution counts and
 * performance workload counts deliberately remain different quantities. */
function componentTrend<Outcome extends string>(
  component: RegressionComponentSummary,
  allowed: readonly Outcome[],
  eligible: boolean,
): RegressionTrendComponent<Outcome> {
  const counts = Object.fromEntries(allowed.map(outcome => [outcome, 0])) as Record<Outcome, number>;
  let recordedResults = 0;
  for (const capability of component.capabilities) {
    recordedResults += capability.recordedResults;
    if (capability.outcomes === null) continue;
    const outcomes = capability.outcomes as Partial<Record<Outcome, number>>;
    for (const outcome of allowed) counts[outcome] += outcomes[outcome] ?? 0;
  }
  // Contradictory source counts must not be represented as zero or complete.
  if (allowed.reduce((sum, outcome) => sum + counts[outcome], 0) !== recordedResults) {
    throw new Error('Mismatched coordinated trend outcomes');
  }
  return {
    executionId: component.executionId,
    executionStatus: component.executionStatus,
    startedAt: component.startedAt,
    finishedAt: component.finishedAt,
    coverage: structuredClone(component.coverage),
    recordedResults,
    recordedOutcomes: recordedResults > 0 ? { ...counts } : null,
    trendOutcomes: eligible ? { ...counts } : null,
  };
}

/** Only explicitly reconciled manifests are considered coordinated runs.
 * The caller supplies validated assessments and the aggregation of their
 * original associated documents. The shared dashboard projection enforces
 * reservation identity, disallows substitution, and preserves missing coverage. */
export function buildRegressionTrends(
  assessments: readonly FullRegressionAssessment[],
  aggregation: AggregatedExecutionEvidence,
): RegressionTrendGroup[] {
  const plans = new Map(assessments.map(assessment =>
    [assessment.manifest.plan.regressionId, assessment.manifest.plan] as const,
  ));
  const dashboard = buildRegressionDashboard(assessments, aggregation);
  const groups = new Map<string, RegressionTrendGroup>();
  for (const originGroup of dashboard) {
    for (const regression of originGroup.regressions) {
      const plan = plans.get(regression.regressionId)!;
      const comparison = coordinatedComparison(plan);
      const functional = regression.components.find(component => component.source === 'playwright');
      const performance = regression.components.find(component => component.source === 'k6');
      if (!functional || !performance) throw new Error('Missing coordinated trend reservation');
      const eligibleForTrend = regression.executionStatus === 'completed' &&
        regression.completeness === 'complete' &&
        regression.components.every(component => component.executionStatus === 'completed');
      let group = groups.get(comparison.groupId);
      if (!group) {
        group = { ...comparison, origin: originGroup.origin, completeObservations: 0, observations: [] };
        groups.set(comparison.groupId, group);
      }
      group.observations.push({
        regressionId: regression.regressionId,
        startedAt: regression.startedAt,
        finishedAt: regression.finishedAt,
        provenance: structuredClone(regression.provenance),
        executionStatus: regression.executionStatus,
        completeness: regression.completeness,
        eligibleForTrend,
        functional: componentTrend(functional, FUNCTIONAL_OUTCOMES, eligibleForTrend),
        performance: componentTrend(performance, PERFORMANCE_OUTCOMES, eligibleForTrend),
      });
      if (eligibleForTrend) group.completeObservations++;
    }
  }
  for (const group of groups.values()) {
    // Manifest timestamps are canonical fixed-precision ISO UTC strings.
    group.observations.sort((a, b) =>
      compareText(a.finishedAt, b.finishedAt) || compareText(a.regressionId, b.regressionId));
  }
  return [...groups.values()].sort((a, b) => compareText(a.groupId, b.groupId));
}
