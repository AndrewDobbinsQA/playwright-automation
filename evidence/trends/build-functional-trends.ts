import type { AggregatedExecutionEvidence, FunctionalCapabilitySummary } from '../aggregation/types';
import type { FunctionalCapabilityId } from '../types/capability-evidence';
import type { ExecutionScope } from '../types/scope';
import type { TrendComparisonGroup, TrendIndex, TrendObservation } from './build-trend-index';

export interface FunctionalTrendObservation extends TrendObservation {
  recordedResults: number;
  // Available recorded counts are retained even for incomplete attempts.
  recordedOutcomes: FunctionalCapabilitySummary['outcomes'] | null;
  // Chart values are deliberately null for gaps, never fabricated zeroes.
  trendOutcomes: FunctionalCapabilitySummary['outcomes'] | null;
}

export interface FunctionalTrendGroup extends Omit<TrendComparisonGroup, 'capabilityId' | 'scope' | 'observations'> {
  capabilityId: FunctionalCapabilityId;
  scope: Exclude<ExecutionScope, { source: 'k6' }>;
  observations: FunctionalTrendObservation[];
}

/** Project only counts already derived from independently validated evidence.
 * The index and aggregation must originate from the same successful build. */
export function buildFunctionalTrends(
  index: TrendIndex,
  aggregation: AggregatedExecutionEvidence,
): FunctionalTrendGroup[] {
  const executions = new Map(aggregation.executions.map(execution => [execution.executionId, execution]));
  return index.groups.flatMap((group): FunctionalTrendGroup[] => {
    if (group.scope.source === 'k6' || group.capabilityId === 'api-performance') return [];
    const observations = group.observations.map((observation): FunctionalTrendObservation => {
      const execution = executions.get(observation.executionId);
      const capability = execution?.capabilities.find(entry => entry.capabilityId === group.capabilityId);
      if (!execution || execution.source !== group.scope.source || capability?.kind !== 'functional') {
        throw new Error('Missing or mismatched functional trend observation');
      }
      return {
        ...structuredClone(observation),
        recordedResults: capability.recordedResults,
        recordedOutcomes: capability.recordedResults > 0 ? { ...capability.outcomes } : null,
        trendOutcomes: observation.eligibleForTrend ? { ...capability.outcomes } : null,
      };
    });
    return [{
      ...structuredClone(group),
      capabilityId: group.capabilityId,
      scope: structuredClone(group.scope),
      observations,
    }];
  });
}
