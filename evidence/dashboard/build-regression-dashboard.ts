import type {
  AggregatedExecutionEvidence, FunctionalCapabilitySummary, PerformanceCapabilitySummary,
} from '../aggregation/types';
import { assessReleaseReadiness, type ReleaseReadiness } from '../readiness/assess-release-readiness';
import type { FullRegressionAssessment, FullRegressionSource } from '../regression/types';
import type { ExecutionStatus, EvidenceCompleteness, ExecutionOrigin } from '../types/common';
import type { ExecutionProvenance } from '../types/provenance';
import type { CoverageCounts, CapabilityCoverage } from '../validation/inventory-coverage';

/** Compact per-capability counts, not a second copy of all individual results. */
export type RegressionCapabilitySummary = CapabilityCoverage & (
  | { kind: 'functional'; outcomes: FunctionalCapabilitySummary['outcomes'] | null; recordedResults: number }
  | { kind: 'performance'; outcomes: PerformanceCapabilitySummary['outcomes'] | null; recordedResults: number }
);

export interface RegressionComponentSummary {
  source: FullRegressionSource;
  executionId: string;
  executionStatus: ExecutionStatus | null;
  startedAt: string | null;
  finishedAt: string | null;
  coverage: CoverageCounts;
  capabilities: RegressionCapabilitySummary[];
}

export interface FullRegressionSummary {
  regressionId: string;
  startedAt: string;
  finishedAt: string;
  executionStatus: ExecutionStatus;
  completeness: EvidenceCompleteness;
  provenance: ExecutionProvenance;
  components: RegressionComponentSummary[];
  // Additive projection; previously published snapshots may omit it.
  readiness?: ReleaseReadiness;
}

export interface FullRegressionDashboardGroup {
  origin: ExecutionOrigin;
  latestAttemptId: string;
  lastCompleteId: string | null;
  regressions: FullRegressionSummary[];
}

/** Caller supplies validated coordinated assessments and the aggregation of
 * their original present components. Missing reservations are never looked up
 * using a different run, even if a newer independent full suite exists.
 */
export function buildRegressionDashboard(
  assessments: readonly FullRegressionAssessment[],
  aggregation: AggregatedExecutionEvidence,
): FullRegressionDashboardGroup[] {
  const byId = new Map(aggregation.executions.map(execution => [execution.executionId, execution]));
  const regressionIds = new Set<string>();
  const groups = new Map<ExecutionOrigin, FullRegressionSummary[]>();

  for (const assessment of assessments) {
    const { manifest, completeness } = assessment;
    const { plan } = manifest;
    if (regressionIds.has(plan.regressionId)) throw new Error('Duplicate regression identity');
    regressionIds.add(plan.regressionId);
    const components = assessment.components.map((component): RegressionComponentSummary => {
      const summary = byId.get(component.executionId);
      if (component.evidence === null) {
        if (summary !== undefined) throw new Error('Missing reservation has unrelated aggregated evidence');
      } else if (!summary || summary.regressionId !== plan.regressionId || summary.source !== component.source ||
        summary.scope.mode !== 'full') {
        throw new Error('Missing or mismatched coordinated component summary');
      }
      const { capabilities, ...coverage } = component.coverage;
      return {
        source: component.source,
        executionId: component.executionId,
        executionStatus: component.evidence?.executionStatus ?? null,
        startedAt: component.evidence?.startedAt ?? null,
        finishedAt: component.evidence?.finishedAt ?? null,
        coverage,
        capabilities: capabilities.map((capability): RegressionCapabilitySummary => {
          const result = summary?.capabilities.find(entry => entry.capabilityId === capability.capabilityId);
          if (summary && !result) throw new Error('Missing coordinated capability summary');
          if (capability.capabilityId === 'api-performance') {
            if (result && result.kind !== 'performance') throw new Error('Mismatched performance capability summary');
            return { ...capability, kind: 'performance', outcomes: result?.outcomes ?? null, recordedResults: result?.recordedResults ?? 0 };
          }
          if (result && result.kind !== 'functional') throw new Error('Mismatched functional capability summary');
          return { ...capability, kind: 'functional', outcomes: result?.outcomes ?? null, recordedResults: result?.recordedResults ?? 0 };
        }),
      };
    });
    const regression: FullRegressionSummary = {
      regressionId: plan.regressionId,
      startedAt: plan.startedAt,
      finishedAt: manifest.finishedAt,
      executionStatus: manifest.executionStatus,
      completeness,
      provenance: structuredClone(plan.provenance),
      components,
      readiness: assessReleaseReadiness(assessment),
    };
    const group = groups.get(plan.provenance.origin) ?? [];
    group.push(regression);
    groups.set(plan.provenance.origin, group);
  }
  return (['local', 'github-actions'] as const).flatMap(origin => {
    const regressions = groups.get(origin);
    if (!regressions?.length) return [];
    regressions.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt) || a.regressionId.localeCompare(b.regressionId));
    return [{
      origin,
      latestAttemptId: regressions[0].regressionId,
      lastCompleteId: regressions.find(regression =>
        regression.executionStatus === 'completed' && regression.completeness === 'complete' &&
        regression.components.every(component => component.executionStatus === 'completed'),
      )?.regressionId ?? null,
      regressions,
    }];
  });
}
