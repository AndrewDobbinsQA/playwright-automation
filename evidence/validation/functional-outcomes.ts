import type { ExecutionEvidence } from '../types/execution-evidence';
import type {
  FunctionalAttempt,
  FunctionalOutcome,
  FunctionalResult,
} from '../types/functional-result';
import type { SemanticValidationError } from './semantic-errors';

function attemptOutcome(attempt: FunctionalAttempt): FunctionalOutcome {
  if (attempt.status === 'passed' && attempt.expectedStatus === 'failed') {
    return 'unexpected-pass';
  }

  if (
    attempt.status === 'failed' &&
    attempt.expectedStatus === 'failed' &&
    attempt.expectedFailure.status === 'verified'
  ) {
    return 'expected-failure';
  }

  return attempt.status;
}

function isExpectedFailureAttempt(attempt: FunctionalAttempt): boolean {
  return attempt.expectedStatus === 'failed';
}

/**
 * Derives the portfolio's outcome from a non-empty, ordered, individually
 * validated attempt history. It deliberately preserves safeguard failures
 * across retries instead of relying on the last attempt alone.
 *
 * The adapter is responsible for obtaining actual expected-failure signature
 * verification; this function never infers verification from a test failing.
 */
export function deriveFunctionalOutcome(
  attempts: readonly FunctionalAttempt[],
): FunctionalOutcome {
  const last = attempts[attempts.length - 1];

  if (!last) throw new Error('Functional outcome requires at least one attempt');

  // A test passing when a known defect was expected must remain visible.
  if (attempts.some(attempt => attemptOutcome(attempt) === 'unexpected-pass')) {
    return 'unexpected-pass';
  }

  // An unrelated or unverified failure must not become an accepted regression
  // result merely because a subsequent attempt matches the expected defect.
  if (attempts.some(attempt =>
    isExpectedFailureAttempt(attempt) &&
    attempt.status === 'failed' &&
    attempt.expectedFailure.status !== 'verified',
  )) {
    return 'failed';
  }

  const finalOutcome = attemptOutcome(last);

  if (finalOutcome === 'failed' || finalOutcome === 'timed-out') {
    return finalOutcome;
  }

  if (attempts.some(attempt =>
    isExpectedFailureAttempt(attempt) && attempt.status === 'timed-out',
  )) {
    return 'timed-out';
  }

  // If no definitive outcome was reached, preserve the explicit non-assessment.
  // Safeguard information remains available on the individual attempts.
  if (finalOutcome === 'skipped' || finalOutcome === 'interrupted') {
    return finalOutcome;
  }

  // A safeguard violation on a non-assessed attempt is also retained if
  // execution later reaches an otherwise acceptable outcome.
  if (attempts.some(attempt =>
    isExpectedFailureAttempt(attempt) &&
    attempt.expectedFailure.status === 'violated',
  )) {
    return 'failed';
  }

  const previous = attempts.slice(0, -1);
  const recovered = previous.some(attempt =>
    (attempt.status === 'failed' && attemptOutcome(attempt) !== 'expected-failure') ||
    attempt.status === 'timed-out' ||
    attempt.status === 'interrupted',
  );

  return recovered ? 'flaky' : finalOutcome;
}

/**
 * Checks recorded attempt relationships and the declared functional outcome.
 * Receives structurally validated evidence; it does not re-verify raw errors.
 */
export function validateFunctionalResult(
  result: FunctionalResult,
  instancePath: string,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];

  if (result.attempts.length === 0) {
    return [{
      code: 'INVALID_RETRY_SEQUENCE',
      instancePath: `${instancePath}/attempts`,
      message: 'Functional evidence requires at least one recorded attempt.',
    }];
  }

  result.attempts.forEach((attempt, index) => {
    const path = `${instancePath}/attempts/${index}`;

    if (attempt.retry !== index) {
      errors.push({
        code: 'INVALID_RETRY_SEQUENCE',
        instancePath: `${path}/retry`,
        message: 'Retry indices must start at zero and increase consecutively in recorded order.',
      });
    }

    if (attempt.expectedStatus === 'skipped' && attempt.status === 'passed') {
      errors.push({
        code: 'EXPECTED_STATUS_MISMATCH',
        instancePath: `${path}/status`,
        message: 'An attempt expected to be skipped cannot be reported as passed.',
      });
    }

    const verification = attempt.expectedFailure.status;
    const expectedFailure = isExpectedFailureAttempt(attempt);

    if (
      (expectedFailure && verification === 'not-applicable') ||
      (!expectedFailure && verification !== 'not-applicable')
    ) {
      errors.push({
        code: 'EXPECTED_FAILURE_VERIFICATION_MISMATCH',
        instancePath: `${path}/expectedFailure/status`,
        message: 'Verification applicability must agree with the recorded expected test status.',
      });
    }

    if (verification === 'verified' && attempt.status !== 'failed') {
      errors.push({
        code: 'EXPECTED_FAILURE_VERIFICATION_MISMATCH',
        instancePath: `${path}/expectedFailure/status`,
        message: 'Expected-failure verification requires an actual failed attempt.',
      });
    }
  });

  if (errors.length > 0) return errors;

  const derived = deriveFunctionalOutcome(result.attempts);

  if (result.outcome !== derived) {
    errors.push({
      code: 'FUNCTIONAL_OUTCOME_MISMATCH',
      instancePath: `${instancePath}/outcome`,
      message: `Functional outcome must be ${derived} for the recorded attempt history.`,
    });
  }

  return errors;
}

export function validateFunctionalOutcomes(
  evidence: ExecutionEvidence,
): SemanticValidationError[] {
  if (evidence.source === 'k6') return [];

  return evidence.capabilities.flatMap((capability, capabilityIndex) =>
    capability.results.flatMap((result, resultIndex) =>
      validateFunctionalResult(
        result,
        `/capabilities/${capabilityIndex}/results/${resultIndex}`,
      ),
    ),
  );
}
