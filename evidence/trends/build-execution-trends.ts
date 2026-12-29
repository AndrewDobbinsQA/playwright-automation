import type { FullRegressionAssessment } from '../regression/types';
import { buildFunctionalTrends, type FunctionalTrendGroup } from './build-functional-trends';
import { buildPerformanceTrends, type PerformanceTrendGroup } from './build-performance-trends';
import { buildRegressionTrends, type RegressionTrendGroup } from './build-regression-trends';
import type { TrendIndexResult } from './build-trend-index';

export const EXECUTION_TRENDS_VERSION = 1 as const;

export interface ExecutionTrends {
  trendProjectionVersion: typeof EXECUTION_TRENDS_VERSION;
  functional: FunctionalTrendGroup[];
  performance: PerformanceTrendGroup[];
  fullRegressions: RegressionTrendGroup[];
}

/** Shared read-only projection for preview and publication. Publication authority
 * remains with the caller; only independently reconciled manifests belong here. */
export function buildExecutionTrends(
  result: Extract<TrendIndexResult, { valid: true }>,
  assessments: readonly FullRegressionAssessment[],
): ExecutionTrends {
  return {
    trendProjectionVersion: EXECUTION_TRENDS_VERSION,
    functional: buildFunctionalTrends(result.index, result.aggregation),
    performance: buildPerformanceTrends(result.index, result.aggregation),
    fullRegressions: buildRegressionTrends(assessments, result.aggregation),
  };
}
