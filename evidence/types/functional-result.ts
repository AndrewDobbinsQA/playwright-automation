
import type {
  BrowserStackProject,
  PlaywrightProject,
} from './scope';

export const FUNCTIONAL_OUTCOMES = [
  'passed',
  'failed',
  'flaky',
  'expected-failure',
  'unexpected-pass',
  'skipped',
  'timed-out',
  'interrupted',
] as const;

export type FunctionalOutcome =
  (typeof FUNCTIONAL_OUTCOMES)[number];

export const FUNCTIONAL_ATTEMPT_STATUSES = [
  'passed',
  'failed',
  'skipped',
  'timed-out',
  'interrupted',
] as const;

export type FunctionalAttemptStatus =
  (typeof FUNCTIONAL_ATTEMPT_STATUSES)[number];

export const EXPECTED_TEST_STATUSES = [
  'passed',
  'failed',
  'skipped',
] as const;

export type ExpectedTestStatus =
  (typeof EXPECTED_TEST_STATUSES)[number];

export type ExpectedFailureVerification =
  | {
      status: 'not-applicable';
    }
  | {
      status: 'verified';
      issueUrl: string;
    }
  | {
      status: 'violated';
      issueUrl?: string;
    }
  | {
      status: 'unverified';
      issueUrl?: string;
    };

export interface FunctionalAttempt {
  retry: number;
  status: FunctionalAttemptStatus;
  durationMs: number;
  expectedStatus: ExpectedTestStatus;
  expectedFailure: ExpectedFailureVerification;
}

interface BaseFunctionalResult {
  kind: 'functional';
  testId: string;
  titlePath: string[];
  file: string;
  outcome: FunctionalOutcome;
  attempts: FunctionalAttempt[];
}

export interface PlaywrightFunctionalResult
  extends BaseFunctionalResult {
  source: 'playwright';
  project: PlaywrightProject;
}

export interface BrowserStackFunctionalResult
  extends BaseFunctionalResult {
  source: 'browserstack';
  project: BrowserStackProject;
}

export type FunctionalResult =
  | PlaywrightFunctionalResult
  | BrowserStackFunctionalResult;
