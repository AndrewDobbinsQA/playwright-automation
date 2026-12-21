import type {
  PlaywrightExecutionEvidence,
  BrowserStackExecutionEvidence,
} from '../../../evidence/types/execution-evidence';
import type {
  PlaywrightFunctionalResult,
  BrowserStackFunctionalResult,
} from '../../../evidence/types/functional-result';
import type {
  AssessedPerformanceResult,
  PerformanceResult,
  UnassessedCompletedPerformanceResult,
} from '../../../evidence/types/performance-result';

type Assert<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type Not<T extends boolean> = T extends true ? false : true;

type PlaywrightResult = PlaywrightExecutionEvidence['capabilities'][number]['results'][number];
type BrowserStackResult = BrowserStackExecutionEvidence['capabilities'][number]['results'][number];

// These assertions are evaluated by tsc, not the Playwright runner.
export type EvidenceContractAssertions = [
  Assert<IsAssignable<PlaywrightFunctionalResult, PlaywrightResult>>,
  Assert<IsAssignable<BrowserStackFunctionalResult, BrowserStackResult>>,
  Assert<Not<IsAssignable<BrowserStackFunctionalResult, PlaywrightResult>>>,
  Assert<Not<IsAssignable<PlaywrightFunctionalResult, BrowserStackResult>>>,
  Assert<IsAssignable<AssessedPerformanceResult, PerformanceResult>>,
  Assert<Not<IsAssignable<Omit<AssessedPerformanceResult, 'metrics'>, PerformanceResult>>>,
  Assert<Not<IsAssignable<Omit<AssessedPerformanceResult, 'thresholds'> & { thresholds: [] }, PerformanceResult>>>,
  Assert<Not<IsAssignable<Omit<AssessedPerformanceResult, 'executionStatus' | 'outcome'> & { executionStatus: 'interrupted'; outcome: 'passed' }, PerformanceResult>>>,
  Assert<IsAssignable<Omit<UnassessedCompletedPerformanceResult, 'metrics'>, PerformanceResult>>,
];
