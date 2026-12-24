import type { TestCase, TestResult } from '@playwright/test/reporter';

import {
  EXPECTED_FAILURE_ANNOTATION,
  type ExpectedFailureSignature,
} from './expected-failure';
import type { ExpectedFailureVerification } from '../evidence/types/functional-result';

export interface ExpectedFailureAssessment {
  verification: ExpectedFailureVerification;
  violation?: string;
}

type AttemptObservation = Pick<TestResult, 'annotations' | 'status' | 'errors'>;

// Only an issue reference is retained. Raw signatures, errors and stacks
// never cross the evidence boundary.
function issueReference(description?: string): string | undefined {
  const prefix = 'Known defect: ';
  if (!description?.startsWith(prefix)) return undefined;
  const reference = description.slice(prefix.length);
  try {
    const url = new URL(reference);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash && reference === reference.trim()
      ? reference : undefined;
  } catch {
    return undefined;
  }
}

export function assessExpectedFailure(
  expectedStatus: TestCase['expectedStatus'],
  result: AttemptObservation,
): ExpectedFailureAssessment {
  const annotation = result.annotations.find(item => item.type === 'fail');
  if (!annotation) {
    return expectedStatus === 'failed'
      ? {
          verification: { status: 'unverified' },
          violation: 'Missing expected-failure annotation',
        }
      : { verification: { status: 'not-applicable' } };
  }

  const issueUrl = issueReference(annotation.description);
  const violation = (reason: string): ExpectedFailureAssessment => ({
    verification: issueUrl === undefined
      ? { status: 'violated' }
      : { status: 'violated', issueUrl },
    violation: reason,
  });

  if (result.status === 'passed') {
    return violation('Expected failure passed unexpectedly');
  }

  const signatures = result.annotations.filter(
    item => item.type === EXPECTED_FAILURE_ANNOTATION,
  );
  if (signatures.length !== 1 || !signatures[0].description) {
    return violation('Missing or ambiguous expected-failure signature');
  }

  let signature: ExpectedFailureSignature;
  try {
    signature = JSON.parse(signatures[0].description);
  } catch {
    return violation('Invalid expected-failure signature');
  }

  if (!signature || typeof signature.issueUrl !== 'string' ||
      typeof signature.errorMessage !== 'string') {
    return violation('Incomplete expected-failure signature');
  }
  if (annotation.description !== `Known defect: ${signature.issueUrl}`) {
    return violation('Expected-failure issue reference does not match');
  }
  if (result.status !== 'failed') {
    return violation(`Unexpected execution status: ${result.status}`);
  }
  if (result.errors.length !== 1) {
    return violation(`Expected exactly one error but received ${result.errors.length}`);
  }

  const actual = result.errors[0];
  const messageMatches = actual.message === signature.errorMessage ||
    actual.message === `Error: ${signature.errorMessage}`;
  const stackMatches = typeof signature.errorStack === 'string' &&
    signature.errorStack.length > 0 && actual.stack === signature.errorStack;

  if (!messageMatches || !stackMatches) {
    return violation('Actual error does not match the intended failure');
  }
  if (!issueUrl) return violation('Invalid expected-failure issue reference');

  return { verification: { status: 'verified', issueUrl } };
}
