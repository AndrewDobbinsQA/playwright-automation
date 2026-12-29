import type { AggregatedExecutionEvidence } from '../aggregation/types';
import type { ExpectedPerformanceThreshold } from '../inventory/types';
import type { ExecutionStatus } from '../types/common';
import type {
  PerformanceMetrics, PerformanceOutcome, PerformanceRequestMetrics,
  PerformanceResult, PerformanceThresholdResult, PerformanceTrend,
} from '../types/performance-result';
import type { ExecutionScope, PerformanceScenario } from '../types/scope';
import type {
  PerformanceTrendSelection, TrendComparisonGroup, TrendIndex, TrendObservation,
} from './build-trend-index';

/** Across-run statistics, not the original within-run interval series. */
export interface PerformanceTrendMetrics {
  responseTime: PerformanceTrend;
  requests: PerformanceRequestMetrics;
  requestFailureRatio: number | null;
  responseChecks: {
    passedCount: number;
    failedCount: number;
    passRatio: number | null;
  };
}

export interface TrendThresholdAssessment extends ExpectedPerformanceThreshold {
  // A missing threshold observation is different from a recorded unassessed one.
  outcome: PerformanceThresholdResult['outcome'] | null;
  actualValue: number | null;
}

export interface PerformanceWorkloadObservation {
  scenario: PerformanceScenario;
  executionStatus: ExecutionStatus | null;
  recordedOutcome: PerformanceOutcome | null;
  recordedMetrics: PerformanceTrendMetrics | null;
  trendOutcome: Exclude<PerformanceOutcome, 'not-assessed'> | null;
  trendMetrics: PerformanceTrendMetrics | null;
  thresholdAssessments: TrendThresholdAssessment[];
}

export interface PerformanceTrendObservation extends TrendObservation {
  workloads: PerformanceWorkloadObservation[];
}

export interface PerformanceTrendGroup extends Omit<TrendComparisonGroup, 'capabilityId' | 'scope' | 'observations' | 'performanceSelection'> {
  capabilityId: 'api-performance';
  scope: Extract<ExecutionScope, { source: 'k6' }>;
  performanceSelection: PerformanceTrendSelection[];
  observations: PerformanceTrendObservation[];
}

function summariseMetrics(metrics: PerformanceMetrics): PerformanceTrendMetrics {
  const passedCount = metrics.checks.reduce((sum, check) => sum + check.passedCount, 0);
  const failedCount = metrics.checks.reduce((sum, check) => sum + check.failedCount, 0);
  const total = passedCount + failedCount;
  return {
    responseTime: { ...metrics.responseTime },
    requests: { ...metrics.requests },
    requestFailureRatio: metrics.requests.count > 0
      ? metrics.requests.failedCount / metrics.requests.count : null,
    responseChecks: { passedCount, failedCount, passRatio: total > 0 ? passedCount / total : null },
  };
}

function projectWorkload(
  selected: PerformanceTrendSelection,
  result: PerformanceResult | null,
  eligible: boolean,
): PerformanceWorkloadObservation {
  const recordedMetrics = result?.metrics ? summariseMetrics(result.metrics) : null;
  const assessed = result?.executionStatus === 'completed' &&
    (result.outcome === 'passed' || result.outcome === 'failed') ? result : null;
  if (eligible && (!assessed || !recordedMetrics)) {
    throw new Error('Complete trend observation is missing assessed workload measurements');
  }
  const thresholdAssessments = selected.thresholds.map((definition): TrendThresholdAssessment => {
    const threshold = result?.thresholds.find(entry =>
      entry.metric === definition.metric && entry.expression === definition.expression && entry.unit === definition.unit,
    );
    return {
      ...definition,
      outcome: threshold?.outcome ?? null,
      actualValue: threshold?.actualValue ?? null,
    };
  });
  return {
    scenario: selected.scenario,
    executionStatus: result?.executionStatus ?? null,
    recordedOutcome: result?.outcome ?? null,
    recordedMetrics,
    trendOutcome: eligible && assessed ? assessed.outcome : null,
    trendMetrics: eligible ? structuredClone(recordedMetrics) : null,
    thresholdAssessments,
  };
}

/** Keep the two workloads distinct, retaining their observed metrics and
 * threshold assessments without pooling samples or reclassifying outcomes.
 * The comparison index and aggregation must come from the same valid build. */
export function buildPerformanceTrends(
  index: TrendIndex,
  aggregation: AggregatedExecutionEvidence,
): PerformanceTrendGroup[] {
  const executions = new Map(aggregation.executions.map(execution => [execution.executionId, execution]));
  return index.groups.flatMap((group): PerformanceTrendGroup[] => {
    if (group.scope.source !== 'k6' || group.capabilityId !== 'api-performance') return [];
    const selection = group.performanceSelection;
    if (!selection || selection.length !== group.selectedExecutions) {
      throw new Error('Missing independent performance trend selection');
    }
    const observations = group.observations.map((observation): PerformanceTrendObservation => {
      const execution = executions.get(observation.executionId);
      const capability = execution?.capabilities.find(entry => entry.capabilityId === group.capabilityId);
      if (execution?.source !== 'k6' || capability?.kind !== 'performance') {
        throw new Error('Missing or mismatched performance trend observation');
      }
      return {
        ...structuredClone(observation),
        workloads: selection.map(selected => {
          const summary = capability.scenarios.find(entry => entry.scenario === selected.scenario);
          if (!summary) throw new Error('Missing selected performance trend workload');
          return projectWorkload(selected, summary.result, observation.eligibleForTrend);
        }),
      };
    });
    return [{
      ...structuredClone(group),
      capabilityId: 'api-performance',
      scope: structuredClone(group.scope),
      performanceSelection: structuredClone(selection),
      observations,
    }];
  });
}
