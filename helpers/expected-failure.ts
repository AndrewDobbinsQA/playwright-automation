import { test } from '@playwright/test';

export const EXPECTED_FAILURE_ANNOTATION =
  'expected-failure-signature';

export interface ExpectedFailureSignature {
  issueUrl: string;
  errorMessage: string;
  errorStack?: string;
}

export async function expectKnownFailure(
  condition: boolean,
  issueUrl: string,
  assertion: () => void | Promise<void>,
): Promise<void> {
  if (!condition) {
    await assertion();
    return;
  }

  test.fail(true, `Known defect: ${issueUrl}`);

    try {
    await assertion();
  } catch (error) {
    if (
      error instanceof Error &&
      'matcherResult' in error &&
      typeof error.matcherResult === 'object' &&
      error.matcherResult !== null &&
      'pass' in error.matcherResult &&
      typeof error.matcherResult.pass === 'boolean'
    ) {
      const signature: ExpectedFailureSignature = {
        issueUrl,
        errorMessage: error.message,
        errorStack: error.stack,
      };

      test.info().annotations.push({
        type: EXPECTED_FAILURE_ANNOTATION,
        description: JSON.stringify(signature),
      });
    }

    throw error;
  }
}
