import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';

import {
  EXPECTED_FAILURE_ANNOTATION,
  type ExpectedFailureSignature,
} from '../helpers/expected-failure';

export default class ExpectedFailureReporter implements Reporter {
  private violations: string[] = [];

  onBegin(): void {
    console.log('[Expected Failure Safeguard] Reporter active.');
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const expectedFailure = result.annotations.find(
      annotation => annotation.type === 'fail',
    );

    if (!expectedFailure) {
      return;
    }

    if (result.status === 'passed') {
      this.recordViolation(
        test,
        result,
        'Expected failure passed unexpectedly',
      );
      return;
    }

    const signatures = result.annotations.filter(
      annotation =>
        annotation.type === EXPECTED_FAILURE_ANNOTATION,
    );

    if (signatures.length !== 1 || !signatures[0].description) {
      this.recordViolation(
        test,
        result,
        'Missing or ambiguous expected-failure signature',
      );
      return;
    }

    let signature: ExpectedFailureSignature;

    try {
      signature = JSON.parse(signatures[0].description);
    } catch {
      this.recordViolation(
        test,
        result,
        'Invalid expected-failure signature',
      );
      return;
    }

    if (
      !signature ||
      typeof signature.issueUrl !== 'string' ||
      typeof signature.errorMessage !== 'string'
    ) {
      this.recordViolation(
        test,
        result,
        'Incomplete expected-failure signature',
      );
      return;
    }

    if (
      expectedFailure.description !==
      `Known defect: ${signature.issueUrl}`
    ) {
      this.recordViolation(
        test,
        result,
        'Expected-failure issue reference does not match',
      );
      return;
    }

    if (result.status !== 'failed') {
      this.recordViolation(
        test,
        result,
        `Unexpected execution status: ${result.status}`,
      );
      return;
    }

    if (result.errors.length !== 1) {
      this.recordViolation(
        test,
        result,
        `Expected exactly one error but received ${result.errors.length}`,
      );
      return;
    }

    const actualError = result.errors[0];

    const messageMatches =
      actualError.message === signature.errorMessage ||
      actualError.message === `Error: ${signature.errorMessage}`;

    const stackMatches =
      typeof signature.errorStack === 'string' &&
      signature.errorStack.length > 0 &&
      actualError.stack === signature.errorStack;

    if (!messageMatches || !stackMatches) {
      this.recordViolation(
        test,
        result,
        'Actual error does not match the intended failure',
      );
    }
  }

  private recordViolation(
    test: TestCase,
    result: TestResult,
    reason: string,
  ): void {
    const message =
      `${test.titlePath().filter(Boolean).join(' > ')} ` +
      `(attempt ${result.retry + 1}): ${reason}`;

    this.violations.push(message);

    console.error(`[Expected Failure Safeguard] ${message}`);
  }

  async onEnd(
    result: FullResult,
  ): Promise<{ status: FullResult['status'] }> {
    if (this.violations.length > 0) {
      console.error(
        `\n[Expected Failure Safeguard] ` +
        `${this.violations.length} violation(s) detected.`,
      );

      if (result.status === 'passed') {
        return { status: 'failed' };
      }
    }

    return { status: result.status };
  }
}
