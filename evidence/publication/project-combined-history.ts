import { aggregateExecutionEvidence } from '../aggregation/aggregate-evidence';
import { buildDashboard, type ExecutionDashboard } from '../dashboard/build-dashboard';
import { buildRegressionDashboard } from '../dashboard/build-regression-dashboard';
import type { FullRegressionAssessment } from '../regression/types';
import { reconcileFullRegression } from '../regression/validate-regression';
import type { HistoryFailure } from './publication-history';
import { combinedAggregationInputs, readCombinedPublicationHistory } from './regression-publication-history';

/** Revalidate both archives and produce only the public, allowlisted projection.
 * An existing independent history needs no migration or rewritten receipts.
 */
export function projectCombinedPublicationHistory(
  historyRoot: string, repositoryId: string, generatedAt: string,
): { valid: true; dashboard: ExecutionDashboard } | HistoryFailure {
  const history = readCombinedPublicationHistory(historyRoot, repositoryId);
  if (!history.valid) return history;
  const time = Date.parse(generatedAt);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== generatedAt) {
    return { valid: false, code: 'INVALID_RECORD' };
  }
  const aggregated = aggregateExecutionEvidence(combinedAggregationInputs(history));
  if (!aggregated.valid) return { valid: false, code: 'AGGREGATION_REJECTED' };
  const assessments: FullRegressionAssessment[] = [];
  for (const record of history.regressions) {
    const result = reconcileFullRegression(record.manifest, Object.values(record.components)
      .filter(evidence => evidence !== null)
      .map(evidence => ({ evidence, referenceInventory: record.manifest.plan.inventory })));
    if (!result.valid) return { valid: false, code: 'INVALID_RECORD', executionId: record.manifest.plan.regressionId };
    assessments.push(result.value);
  }
  try {
    return {
      valid: true,
      dashboard: {
        ...buildDashboard(aggregated.aggregation, generatedAt, 'published'),
        fullRegressions: buildRegressionDashboard(assessments, aggregated.aggregation),
      },
    };
  } catch {
    return { valid: false, code: 'AGGREGATION_REJECTED' };
  }
}
