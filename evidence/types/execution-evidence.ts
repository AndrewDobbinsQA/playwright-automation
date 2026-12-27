import type {
  EVIDENCE_SCHEMA_VERSION,
  EvidenceCompleteness,
  ExecutionStatus,
} from './common';

import type { ExecutionProvenance } from './provenance';
import type { ExecutionScope } from './scope';

import type {
  BrowserStackCapabilityEvidence,
  PlaywrightCapabilityEvidence,
  PerformanceCapabilityEvidence,
} from './capability-evidence';

interface BaseExecutionEvidence {
  schemaVersion: typeof EVIDENCE_SCHEMA_VERSION;
  executionId: string;
  provenance: ExecutionProvenance;
  startedAt: string;
  finishedAt: string;
  executionStatus: ExecutionStatus;
  completeness: EvidenceCompleteness;
}

export interface PlaywrightExecutionEvidence
  extends BaseExecutionEvidence {
  source: 'playwright';
  // Present only when reserved by a coordinated full regression plan.
  regressionId?: string;
  scope: Extract<ExecutionScope, { source: 'playwright' }>;
  capabilities: PlaywrightCapabilityEvidence[];
}

export interface BrowserStackExecutionEvidence
  extends BaseExecutionEvidence {
  source: 'browserstack';
  scope: Extract<ExecutionScope, { source: 'browserstack' }>;
  capabilities: BrowserStackCapabilityEvidence[];
}

export interface PerformanceExecutionEvidence
  extends BaseExecutionEvidence {
  source: 'k6';
  // Present only when reserved by a coordinated full regression plan.
  regressionId?: string;
  scope: Extract<ExecutionScope, { source: 'k6' }>;
  capabilities: PerformanceCapabilityEvidence[];
}

export type ExecutionEvidence =
  | PlaywrightExecutionEvidence
  | BrowserStackExecutionEvidence
  | PerformanceExecutionEvidence;
