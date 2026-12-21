import type {
  CapabilityId,
  EvidenceCompleteness,
} from './common';

import type {
  BrowserStackFunctionalResult,
  FunctionalResult,
  PlaywrightFunctionalResult,
} from './functional-result';
import type { PerformanceResult } from './performance-result';

export type FunctionalCapabilityId = Exclude<
  CapabilityId,
  'api-performance'
>;

interface BaseCapabilityEvidence {
  capabilityId: CapabilityId;
  completeness: EvidenceCompleteness;
}

export interface FunctionalCapabilityEvidence<
  TResult extends FunctionalResult = FunctionalResult,
>
  extends BaseCapabilityEvidence {
  kind: 'functional';
  capabilityId: FunctionalCapabilityId;
  results: TResult[];
}

export type PlaywrightCapabilityEvidence =
  FunctionalCapabilityEvidence<PlaywrightFunctionalResult>;

export type BrowserStackCapabilityEvidence =
  FunctionalCapabilityEvidence<BrowserStackFunctionalResult>;

export interface PerformanceCapabilityEvidence
  extends BaseCapabilityEvidence {
  kind: 'performance';
  capabilityId: 'api-performance';
  results: PerformanceResult[];
}

export type CapabilityEvidence =
  | FunctionalCapabilityEvidence
  | PerformanceCapabilityEvidence;
