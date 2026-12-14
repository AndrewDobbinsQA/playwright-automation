import { test as base, expect } from '@playwright/test';
import {
  EXPECTED_FAILURE_ANNOTATION,
  expectKnownFailure,
} from '../../../helpers/expected-failure';

const KNOWN_DEFECT_URL =
  'https://github.com/AndrewDobbinsQA/playwright-automation/issues/43';

const test = base.extend<{ teardownProbe: boolean }>({
  teardownProbe: async ({}, use) => {
    await use(true);
    throw new Error('Simulated fixture teardown failure');
  },
});

test('should accept an identified expected failure', async () => {
  await expectKnownFailure(
    true,
    KNOWN_DEFECT_URL,
    () => {
      expect(null, 'Simulated known defect').toBe('10');
    },
  );
});

test('should reject an expected failure with an additional teardown error', async ({
  teardownProbe,
}) => {
  expect(teardownProbe).toBe(true);

  await expectKnownFailure(
    true,
    KNOWN_DEFECT_URL,
    () => {
      expect(null, 'Simulated known defect').toBe('10');
    },
  );
});

test('should reject an unrelated exception within the expected-failure callback', async () => {
  await expectKnownFailure(
    true,
    KNOWN_DEFECT_URL,
    () => {
      throw new TypeError('Simulated unrelated programming error');
    },
  );
});

test('should reject an unprotected native expected failure', async () => {
  test.fail(true, `Known defect: ${KNOWN_DEFECT_URL}`);

  expect(null).toBe('10');
});

test('should reject an unexpected pass', async () => {
  await expectKnownFailure(
    true,
    KNOWN_DEFECT_URL,
    () => {
      expect('10').toBe('10');
    },
  );
});

test('should accept a resolved application defect', async () => {
  await expectKnownFailure(
    false,
    KNOWN_DEFECT_URL,
    () => {
      expect('10').toBe('10');
    },
  );
});

test('should accept an ordinary successful test', async () => {
  expect(true).toBe(true);
});

test.describe('Expected-failure retry handling', () => {
  test.describe.configure({ retries: 1 });

  test('should retain safeguard violations across retries', async ({}, testInfo) => {
    await expectKnownFailure(
      true,
      KNOWN_DEFECT_URL,
      () => {
        expect(
          testInfo.retry === 0 ? '10' : null,
          'Simulated known defect',
        ).toBe('10');
      },
    );
  });
});

test('should reject a mismatched expected-failure signature', async () => {
  try {
    await expectKnownFailure(
      true,
      KNOWN_DEFECT_URL,
      () => {
        expect(null, 'Simulated known defect').toBe('10');
      },
    );
  } catch (error) {
    const annotation = test.info().annotations.find(
      annotation =>
        annotation.type === EXPECTED_FAILURE_ANNOTATION,
    );

    if (annotation?.description) {
      const signature = JSON.parse(annotation.description);

      signature.errorMessage = 'Different assertion failure';

      annotation.description = JSON.stringify(signature);
    }

    throw error;
  }
});

test('should reject an unrelated assertion before the expected failure', async () => {
  expect(false, 'Unrelated assertion failure').toBe(true);

  await expectKnownFailure(
    true,
    KNOWN_DEFECT_URL,
    () => {
      expect(null, 'Simulated known defect').toBe('10');
    },
  );
});
