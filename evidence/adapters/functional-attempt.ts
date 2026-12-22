import type { TestCase, TestResult } from '@playwright/test/reporter';

import { assessExpectedFailure } from '../../helpers/expected-failure-assessment';
import type { FunctionalAttempt } from '../types/functional-result';

export type NativeAttempt = Pick<TestResult, 'annotations' | 'status' | 'errors' | 'retry' | 'duration'>;

/** Capture at onTestEnd, before runtime annotations change on a retry. */
export function captureFunctionalAttempt(
  expectedStatus: TestCase['expectedStatus'],
  result: NativeAttempt,
): FunctionalAttempt {
  if (expectedStatus !== 'passed' && expectedStatus !== 'failed' && expectedStatus !== 'skipped') {
    throw new Error('Unsupported expected test status');
  }
  const { verification } = assessExpectedFailure(expectedStatus, result);
  return {
    retry: result.retry,
    status: result.status === 'timedOut' ? 'timed-out' : result.status,
    durationMs: result.duration,
    expectedStatus: verification.status === 'not-applicable' ? expectedStatus : 'failed',
    expectedFailure: verification,
  };
}
