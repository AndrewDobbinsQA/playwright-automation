import type { ExpectedExecutionInventory } from '../inventory/types';
import type { FunctionalCapabilityId } from '../types/capability-evidence';
import type { CapabilityId } from '../types/common';
import type {
  BrowserStackExecutionEvidence,
  ExecutionEvidence,
  PerformanceExecutionEvidence,
  PlaywrightExecutionEvidence,
} from '../types/execution-evidence';
import type { FunctionalOutcome } from '../types/functional-result';
import type {
  PerformanceOutcome,
  PerformanceResult,
} from '../types/performance-result';
import type {
  BrowserStackProject,
  PerformanceScenario,
  PlaywrightProject,
} from '../types/scope';
import type { EvidenceValidationResult } from '../validation/evidence-validator';
import type { CoverageCounts } from '../validation/inventory-coverage';

/** A selected browser/project execution and its independently validated outcome. */
export interface SelectedFunctionalExecution {
  project: PlaywrightProject | BrowserStackProject;
  // Null means the selected execution has no recorded result.
  outcome: FunctionalOutcome | null;
  // Only verified references for an overall expected-failure outcome.
  verifiedIssueUrls: string[];
}

/** Selected logical test metadata from the independently reconciled inventory. */
export interface SelectedLogicalTest {
  testId: string;
  titlePath: string[];
  file: string;
  // Optional only for backwards compatibility with older dashboard projections.
  // Newly aggregated evidence always includes one entry per selected execution.
  executions?: SelectedFunctionalExecution[];
}

export interface FunctionalSelection {
  projects: (PlaywrightProject | BrowserStackProject)[];
  logicalTests: SelectedLogicalTest[];
}

export interface FunctionalCapabilitySummary {
  kind: 'functional';
  capabilityId: FunctionalCapabilityId;
  selection: FunctionalSelection;
  coverage: CoverageCounts;
  outcomes: Record<FunctionalOutcome, number>;
  recordedResults: number;
  attempts: number;
  retries: number;
}

export interface PerformanceScenarioSummary {
  scenario: PerformanceScenario;
  // Null means no result was recorded for this selected scenario.
  // An explicit not-assessed result may still contain partial observations.
  result: PerformanceResult | null;
}

export interface PerformanceCapabilitySummary {
  kind: 'performance';
  capabilityId: 'api-performance';
  coverage: CoverageCounts;
  outcomes: Record<PerformanceOutcome, number>;
  recordedResults: number;
  scenarios: PerformanceScenarioSummary[];
}

export type CapabilitySummary =
  | FunctionalCapabilitySummary
  | PerformanceCapabilitySummary;

interface BaseExecutionSummary {
  evidenceSchemaVersion: ExecutionEvidence['schemaVersion'];
  executionId: string;
  regressionId?: string;
  provenance: ExecutionEvidence['provenance'];
  startedAt: string;
  finishedAt: string;
  executionStatus: ExecutionEvidence['executionStatus'];
  coverage: CoverageCounts;
}

export interface PlaywrightExecutionSummary extends BaseExecutionSummary {
  source: 'playwright';
  scope: PlaywrightExecutionEvidence['scope'];
  capabilities: FunctionalCapabilitySummary[];
}

export interface BrowserStackExecutionSummary extends BaseExecutionSummary {
  source: 'browserstack';
  scope: BrowserStackExecutionEvidence['scope'];
  capabilities: FunctionalCapabilitySummary[];
}

export interface PerformanceExecutionSummary extends BaseExecutionSummary {
  source: 'k6';
  scope: PerformanceExecutionEvidence['scope'];
  capabilities: PerformanceCapabilitySummary[];
}

export type ExecutionSummary =
  | PlaywrightExecutionSummary
  | BrowserStackExecutionSummary
  | PerformanceExecutionSummary;

/** The reference inventory is supplied independently of the evidence document. */
export interface AggregationInput {
  evidence: unknown;
  inventory: ExpectedExecutionInventory;
}

export interface CapabilityHistory {
  capabilityId: CapabilityId;
  // References to individual execution summaries in newest-first order.
  executionIds: string[];
}

export interface AggregatedExecutionEvidence {
  executions: ExecutionSummary[];
  capabilities: CapabilityHistory[];
}

export type ExecutionAggregationError =
  | {
      code: 'INVALID_EXECUTION_EVIDENCE';
      inputIndex: number;
      validation: Extract<EvidenceValidationResult, { valid: false }>;
    }
  | {
      code: 'DUPLICATE_EXECUTION_ID';
      inputIndex: number;
      firstInputIndex: number;
      executionId: string;
    };

export type ExecutionAggregationResult =
  | {
      valid: true;
      aggregation: AggregatedExecutionEvidence;
    }
  | {
      valid: false;
      error: ExecutionAggregationError;
    };
