import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';

import { assessExpectedFailure } from '../helpers/expected-failure-assessment';

export default class ExpectedFailureReporter implements Reporter {
  private violations: string[] = [];

  onBegin(): void {
    console.log('[Expected Failure Safeguard] Reporter active.');
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const assessment = assessExpectedFailure(test.expectedStatus, result);
    if (assessment.violation) {
      this.recordViolation(test, result, assessment.violation);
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
