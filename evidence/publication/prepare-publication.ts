import type { AggregatedExecutionEvidence } from '../aggregation/types';
import type { ExecutionDashboard } from '../dashboard/build-dashboard';
import { buildTrendDashboard } from '../dashboard/build-trend-dashboard';
import { ingestExecutionEvidence, type IngestionError } from '../ingestion/ingest-evidence';
import type { ExpectedExecutionInventory } from '../inventory/types';
import { checkPublicationEligibility, type PublicationDenial } from './publication-policy';

export interface PublicationSelection {
  executionId: string;
  authority: unknown;
}

export type PublicationPreparation =
  | {
      prepared: true;
      aggregation: AggregatedExecutionEvidence;
      dashboard: ExecutionDashboard;
    }
  | {
      prepared: false;
      error:
        | { code: 'INGESTION_REJECTED'; error: IngestionError }
        | { code: 'PUBLICATION_REJECTED'; executionId: string; reason: PublicationDenial }
        | { code: 'DUPLICATE_CI_RUN_ATTEMPT'; executionId: string };
    };

/**
 * Prepare a projection from the complete explicit publication selection.
 * The trusted orchestrator independently regenerates each reference
 * inventory at its recorded clean framework revision and obtains the
 * authority observations. Any rejected input rejects the entire batch.
 * This function performs no writes, deployment or network operations.
 */
export function preparePublication(
  evidenceDirectory: string,
  selection: readonly PublicationSelection[],
  references: ReadonlyMap<string, ExpectedExecutionInventory>,
  trustedRepositoryId: string,
  generatedAt: string,
): PublicationPreparation {
  const result = ingestExecutionEvidence(
    evidenceDirectory,
    selection.map(entry => entry.executionId),
    { mode: 'reference-checked', references },
  );
  if (!result.valid) {
    return { prepared: false, error: { code: 'INGESTION_REJECTED', error: result.error } };
  }

  const authorities = new Map(selection.map(entry => [entry.executionId, entry.authority]));
  const ciAttempts = new Set<string>();

  for (const execution of result.aggregation.executions) {
    const eligibility = checkPublicationEligibility(
      execution,
      authorities.get(execution.executionId),
      trustedRepositoryId,
      references.get(execution.executionId),
    );
    if (!eligibility.eligible) {
      return {
        prepared: false,
        error: {
          code: 'PUBLICATION_REJECTED',
          executionId: execution.executionId,
          reason: eligibility.reason,
        },
      };
    }
    if (execution.provenance.origin === 'github-actions') {
      const attempt = `${execution.provenance.runId}:${execution.provenance.runAttempt}`;
      if (ciAttempts.has(attempt)) {
        return {
          prepared: false,
          error: { code: 'DUPLICATE_CI_RUN_ATTEMPT', executionId: execution.executionId },
        };
      }
      ciAttempts.add(attempt);
    }
  }

  return {
    prepared: true,
    aggregation: result.aggregation,
    dashboard: buildTrendDashboard(result, generatedAt, 'published'),
  };
}
