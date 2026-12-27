import type { ExpectedExecutionInventory } from '../inventory/types';
import type { EvidenceCompleteness, ExecutionStatus } from '../types/common';
import type { PerformanceExecutionEvidence, PlaywrightExecutionEvidence } from '../types/execution-evidence';
import type { ExecutionProvenance } from '../types/provenance';
import type { FullPerformanceScope, FullPlaywrightScope } from '../types/scope';
import type { ExecutionCoverage } from '../validation/inventory-coverage';

export const FULL_REGRESSION_PLAN_VERSION = 1 as const;
export const FULL_REGRESSION_MANIFEST_VERSION = 1 as const;
export const FULL_REGRESSION_WORKFLOW = 'Full Regression Tests';
export const FULL_REGRESSION_COMPONENTS = ['playwright', 'k6'] as const;

export type FullRegressionSource = (typeof FULL_REGRESSION_COMPONENTS)[number];

/** Reservation created before either independent component is executed. */
export interface FullRegressionPlan {
  planVersion: typeof FULL_REGRESSION_PLAN_VERSION;
  regressionId: string;
  startedAt: string;
  provenance: ExecutionProvenance;
  inventory: ExpectedExecutionInventory;
  components: {
    playwright: { executionId: string; scope: FullPlaywrightScope };
    k6: { executionId: string; scope: FullPerformanceScope };
  };
}

/** Terminal orchestration state, not an assertion of component success or coverage. */
export interface FullRegressionManifest {
  manifestVersion: typeof FULL_REGRESSION_MANIFEST_VERSION;
  plan: FullRegressionPlan;
  finishedAt: string;
  executionStatus: ExecutionStatus;
}

export interface FullRegressionComponentAssessment {
  source: FullRegressionSource;
  executionId: string;
  // Null means no associated evidence document was supplied.
  evidence: PlaywrightExecutionEvidence | PerformanceExecutionEvidence | null;
  coverage: ExecutionCoverage;
}

export interface FullRegressionAssessment {
  manifest: FullRegressionManifest;
  completeness: EvidenceCompleteness;
  components: FullRegressionComponentAssessment[];
}
