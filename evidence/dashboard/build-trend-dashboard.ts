import type { FullRegressionAssessment } from '../regression/types';
import { buildExecutionTrends } from '../trends/build-execution-trends';
import type { TrendIndexResult } from '../trends/build-trend-index';
import { buildDashboard, type ExecutionDashboard } from './build-dashboard';
import { buildRegressionDashboard } from './build-regression-dashboard';

/** Add the trend projection to the same validated aggregate used for the
 * existing results. Neither this function nor the mode label grants authority. */
export function buildTrendDashboard(
  result: Extract<TrendIndexResult, { valid: true }>,
  generatedAt: string,
  mode: ExecutionDashboard['mode'] = 'local-preview',
  assessments?: readonly FullRegressionAssessment[],
): ExecutionDashboard {
  return {
    ...buildDashboard(result.aggregation, generatedAt, mode),
    ...(assessments === undefined ? {} : {
      fullRegressions: buildRegressionDashboard(assessments, result.aggregation),
    }),
    trends: buildExecutionTrends(result, assessments ?? []),
  };
}
