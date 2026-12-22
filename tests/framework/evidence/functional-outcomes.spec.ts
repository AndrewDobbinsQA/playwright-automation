import { expect, test } from '@playwright/test';

import type {
  ExpectedFailureVerification,
  ExpectedTestStatus,
  FunctionalAttempt,
  FunctionalAttemptStatus,
  FunctionalOutcome,
  PlaywrightFunctionalResult,
} from '../../../evidence/types/functional-result';
import {
  deriveFunctionalOutcome,
  validateFunctionalOutcomes,
  validateFunctionalResult,
} from '../../../evidence/validation/functional-outcomes';
import type { SemanticValidationCode } from '../../../evidence/validation/semantic-errors';

import {
  createSemanticBrowserStackEvidence,
  createSemanticPerformanceEvidence,
  createSemanticPlaywrightEvidence,
} from './fixtures/semantic-evidence';

const issueUrl = 'https://example.test/issues/42';
const resultPath = '/capabilities/0/results/0';

function attempt(
  status: FunctionalAttemptStatus,
  expectedStatus: ExpectedTestStatus = 'passed',
  expectedFailure: ExpectedFailureVerification = { status: 'not-applicable' },
): FunctionalAttempt {
  return {
    retry: 0,
    status,
    durationMs: 100,
    expectedStatus,
    expectedFailure: { ...expectedFailure },
  };
}

function knownFailure(
  status: FunctionalAttemptStatus,
  verification: 'verified' | 'violated' | 'unverified',
): FunctionalAttempt {
  return attempt(status, 'failed', { status: verification, issueUrl });
}

function indexed(attempts: readonly FunctionalAttempt[]): FunctionalAttempt[] {
  return attempts.map((entry, retry) => ({ ...structuredClone(entry), retry }));
}

function createResult(
  attempts: readonly FunctionalAttempt[],
  outcome: FunctionalOutcome,
): PlaywrightFunctionalResult {
  const original = createSemanticPlaywrightEvidence().capabilities[0].results[0];
  return { ...original, attempts: indexed(attempts), outcome };
}

function expectResultError(
  result: PlaywrightFunctionalResult,
  code: SemanticValidationCode,
  path: string,
): void {
  expect(validateFunctionalResult(result, resultPath)).toContainEqual(
    expect.objectContaining({ code, instancePath: `${resultPath}${path}` }),
  );
}

interface OutcomeCase {
  description: string;
  attempts: FunctionalAttempt[];
  outcome: FunctionalOutcome;
}

const outcomeCases: OutcomeCase[] = [
  { description: 'ordinary pass', attempts: [attempt('passed')], outcome: 'passed' },
  { description: 'ordinary failure', attempts: [attempt('failed')], outcome: 'failed' },
  { description: 'ordinary timeout', attempts: [attempt('timed-out')], outcome: 'timed-out' },
  { description: 'ordinary interruption', attempts: [attempt('interrupted')], outcome: 'interrupted' },
  { description: 'ordinary skip', attempts: [attempt('skipped')], outcome: 'skipped' },
  { description: 'intentional skip', attempts: [attempt('skipped', 'skipped')], outcome: 'skipped' },
  { description: 'failed teardown on an expected skip', attempts: [attempt('failed', 'skipped')], outcome: 'failed' },
  { description: 'verified expected failure', attempts: [knownFailure('failed', 'verified')], outcome: 'expected-failure' },
  { description: 'violated expected failure', attempts: [knownFailure('failed', 'violated')], outcome: 'failed' },
  { description: 'unverified expected failure', attempts: [knownFailure('failed', 'unverified')], outcome: 'failed' },
  { description: 'unexpected pass', attempts: [knownFailure('passed', 'violated')], outcome: 'unexpected-pass' },
  { description: 'unexpected pass without verification', attempts: [knownFailure('passed', 'unverified')], outcome: 'unexpected-pass' },
  { description: 'timeout when expecting failure', attempts: [knownFailure('timed-out', 'violated')], outcome: 'timed-out' },
  { description: 'interrupted expected failure', attempts: [knownFailure('interrupted', 'unverified')], outcome: 'interrupted' },
  { description: 'skipped expected failure', attempts: [knownFailure('skipped', 'violated')], outcome: 'skipped' },
  { description: 'failure recovered on retry', attempts: [attempt('failed'), attempt('passed')], outcome: 'flaky' },
  { description: 'timeout recovered on retry', attempts: [attempt('timed-out'), attempt('passed')], outcome: 'flaky' },
  { description: 'interrupted attempt recovered on retry', attempts: [attempt('interrupted'), attempt('passed')], outcome: 'flaky' },
  { description: 'consecutive passes in a retried suite', attempts: [attempt('passed'), attempt('passed')], outcome: 'passed' },
  { description: 'skip followed by ordinary pass', attempts: [attempt('skipped'), attempt('passed')], outcome: 'passed' },
  { description: 'repeated ordinary failure', attempts: [attempt('failed'), attempt('failed')], outcome: 'failed' },
  { description: 'ordinary failure ends in timeout', attempts: [attempt('failed'), attempt('timed-out')], outcome: 'timed-out' },
  { description: 'ordinary failure ends in interruption', attempts: [attempt('failed'), attempt('interrupted')], outcome: 'interrupted' },
  { description: 'ordinary failure ends in skip', attempts: [attempt('failed'), attempt('skipped')], outcome: 'skipped' },
  { description: 'ordinary failure followed by a verified expected failure', attempts: [attempt('failed'), knownFailure('failed', 'verified')], outcome: 'flaky' },
  { description: 'repeated verified expected failures', attempts: [knownFailure('failed', 'verified'), knownFailure('failed', 'verified')], outcome: 'expected-failure' },
  { description: 'verified failure followed by unexpected pass', attempts: [knownFailure('failed', 'verified'), knownFailure('passed', 'violated')], outcome: 'unexpected-pass' },
  { description: 'unexpected pass followed by verified failure', attempts: [knownFailure('passed', 'violated'), knownFailure('failed', 'verified')], outcome: 'unexpected-pass' },
  { description: 'unexpected pass followed by ordinary failure', attempts: [knownFailure('passed', 'violated'), attempt('failed')], outcome: 'unexpected-pass' },
  { description: 'violated failure followed by verified failure', attempts: [knownFailure('failed', 'violated'), knownFailure('failed', 'verified')], outcome: 'failed' },
  { description: 'unverified failure followed by verified failure', attempts: [knownFailure('failed', 'unverified'), knownFailure('failed', 'verified')], outcome: 'failed' },
  { description: 'violated failure followed by ordinary pass', attempts: [knownFailure('failed', 'violated'), attempt('passed')], outcome: 'failed' },
  { description: 'violated failure followed by interruption', attempts: [knownFailure('failed', 'violated'), attempt('interrupted')], outcome: 'failed' },
  { description: 'expected failure timeout followed by verified failure', attempts: [knownFailure('timed-out', 'violated'), knownFailure('failed', 'verified')], outcome: 'timed-out' },
  { description: 'unverified expected failure timeout followed by pass', attempts: [knownFailure('timed-out', 'unverified'), attempt('passed')], outcome: 'timed-out' },
  { description: 'violated interruption followed by verified failure', attempts: [knownFailure('interrupted', 'violated'), knownFailure('failed', 'verified')], outcome: 'failed' },
  { description: 'unverified interruption followed by verified failure', attempts: [knownFailure('interrupted', 'unverified'), knownFailure('failed', 'verified')], outcome: 'flaky' },
  { description: 'failed attempt after a previous ordinary pass', attempts: [attempt('passed'), attempt('failed')], outcome: 'failed' },
];

test.describe('Functional outcome semantic validation', () => {
  test.describe('Outcome derivation', () => {
    for (const entry of outcomeCases) {
      test(`classifies ${entry.description} as ${entry.outcome}`, () => {
        const result = createResult(entry.attempts, entry.outcome);
        expect(deriveFunctionalOutcome(result.attempts)).toBe(entry.outcome);
        expect(validateFunctionalResult(result, resultPath)).toEqual([]);
      });
    }

    const falseClaims: OutcomeCase[] = [
      { description: 'ordinary failure as passed', attempts: [attempt('failed')], outcome: 'passed' },
      { description: 'ordinary failure as expected failure', attempts: [attempt('failed')], outcome: 'expected-failure' },
      { description: 'unverified failure as expected failure', attempts: [knownFailure('failed', 'unverified')], outcome: 'expected-failure' },
      { description: 'violated failure as expected failure', attempts: [knownFailure('failed', 'violated')], outcome: 'expected-failure' },
      { description: 'verified failure as an ordinary pass', attempts: [knownFailure('failed', 'verified')], outcome: 'passed' },
      { description: 'unexpected pass as an ordinary pass', attempts: [knownFailure('passed', 'violated')], outcome: 'passed' },
      { description: 'recovered ordinary failure as a clean pass', attempts: [attempt('failed'), attempt('passed')], outcome: 'passed' },
      { description: 'ordinary pass as flaky without a preceding failure', attempts: [attempt('passed')], outcome: 'flaky' },
      { description: 'unexpected pass concealed by a later verified failure', attempts: [knownFailure('passed', 'violated'), knownFailure('failed', 'verified')], outcome: 'expected-failure' },
      { description: 'guard violation concealed by a later verified failure', attempts: [knownFailure('failed', 'violated'), knownFailure('failed', 'verified')], outcome: 'expected-failure' },
      { description: 'timeout concealed by a later verified failure', attempts: [knownFailure('timed-out', 'violated'), knownFailure('failed', 'verified')], outcome: 'expected-failure' },
      { description: 'skipped attempt as passed', attempts: [attempt('skipped')], outcome: 'passed' },
      { description: 'interrupted attempt as passed', attempts: [attempt('interrupted')], outcome: 'passed' },
    ];

    for (const entry of falseClaims) {
      test(`rejects ${entry.description}`, () => {
        expectResultError(
          createResult(entry.attempts, entry.outcome),
          'FUNCTIONAL_OUTCOME_MISMATCH',
          '/outcome',
        );
      });
    }
  });

  test.describe('Retry sequence', () => {
    for (const retry of [1, 2]) {
      test(`rejects a first retry index of ${retry}`, () => {
        const result = createResult([attempt('passed')], 'passed');
        result.attempts[0].retry = retry;
        expectResultError(result, 'INVALID_RETRY_SEQUENCE', '/attempts/0/retry');
      });
    }

    test('rejects a duplicated retry index', () => {
      const result = createResult([attempt('failed'), attempt('passed')], 'flaky');
      result.attempts[1].retry = 0;
      expectResultError(result, 'INVALID_RETRY_SEQUENCE', '/attempts/1/retry');
    });

    test('rejects a gap in retry indices', () => {
      const result = createResult([attempt('failed'), attempt('passed')], 'flaky');
      result.attempts[1].retry = 2;
      expectResultError(result, 'INVALID_RETRY_SEQUENCE', '/attempts/1/retry');
    });

    test('rejects out-of-order retries rather than silently reordering them', () => {
      const result = createResult([attempt('failed'), attempt('passed')], 'flaky');
      result.attempts.reverse();
      expect(validateFunctionalResult(result, resultPath)).toEqual([
        expect.objectContaining({ code: 'INVALID_RETRY_SEQUENCE', instancePath: `${resultPath}/attempts/0/retry` }),
        expect.objectContaining({ code: 'INVALID_RETRY_SEQUENCE', instancePath: `${resultPath}/attempts/1/retry` }),
      ]);
    });

    test('defensively rejects an empty attempt sequence', () => {
      const result = createResult([], 'passed');
      expectResultError(result, 'INVALID_RETRY_SEQUENCE', '/attempts');
      expect(() => deriveFunctionalOutcome([])).toThrow();
    });
  });

  test.describe('Expected-failure verification consistency', () => {
    for (const expectedStatus of ['passed', 'skipped'] as const) {
      for (const status of ['verified', 'violated', 'unverified'] as const) {
        test(`rejects ${status} verification when expected status is ${expectedStatus}`, () => {
          const result = createResult([
            attempt('failed', expectedStatus, { status, issueUrl }),
          ], 'failed');
          expectResultError(result, 'EXPECTED_FAILURE_VERIFICATION_MISMATCH', '/attempts/0/expectedFailure/status');
        });
      }
    }

    for (const status of ['passed', 'failed', 'skipped', 'timed-out', 'interrupted'] as const) {
      test(`rejects not-applicable verification on an expected failure with ${status} status`, () => {
        const result = createResult([attempt(status, 'failed')], 'failed');
        expectResultError(result, 'EXPECTED_FAILURE_VERIFICATION_MISMATCH', '/attempts/0/expectedFailure/status');
      });
    }

    for (const status of ['passed', 'skipped', 'timed-out', 'interrupted'] as const) {
      test(`rejects verified expected failure on a ${status} attempt`, () => {
        const result = createResult([knownFailure(status, 'verified')], 'failed');
        expectResultError(result, 'EXPECTED_FAILURE_VERIFICATION_MISMATCH', '/attempts/0/expectedFailure/status');
      });
    }

    test('rejects a pass when the attempt was expected to be skipped', () => {
      const result = createResult([attempt('passed', 'skipped')], 'passed');
      expectResultError(result, 'EXPECTED_STATUS_MISMATCH', '/attempts/0/status');
    });

    test('accepts a recorded verification violation even when no issue is known', () => {
      const result = createResult([
        attempt('failed', 'failed', { status: 'violated' }),
      ], 'failed');
      expect(validateFunctionalResult(result, resultPath)).toEqual([]);
    });

    test('accepts an honestly unverified expected failure without an issue reference', () => {
      const result = createResult([
        attempt('failed', 'failed', { status: 'unverified' }),
      ], 'failed');
      expect(validateFunctionalResult(result, resultPath)).toEqual([]);
    });
  });

  test.describe('Functional evidence integration', () => {
    test('accepts canonical Playwright evidence', () => {
      expect(validateFunctionalOutcomes(createSemanticPlaywrightEvidence())).toEqual([]);
    });

    test('accepts canonical BrowserStack evidence', () => {
      expect(validateFunctionalOutcomes(createSemanticBrowserStackEvidence())).toEqual([]);
    });

    test('does not apply functional validation to k6 evidence', () => {
      expect(validateFunctionalOutcomes(createSemanticPerformanceEvidence())).toEqual([]);
    });

    test('checks BrowserStack attempts using the same rules', () => {
      const evidence = createSemanticBrowserStackEvidence();
      const result = evidence.capabilities[0].results[0];
      result.attempts = indexed([knownFailure('failed', 'violated')]);
      result.outcome = 'expected-failure';
      expect(validateFunctionalOutcomes(evidence)).toContainEqual(
        expect.objectContaining({ code: 'FUNCTIONAL_OUTCOME_MISMATCH', instancePath: `${resultPath}/outcome` }),
      );
    });

    test('reports errors from every functional result and capability', () => {
      const evidence = createSemanticPlaywrightEvidence();
      const result = evidence.capabilities[0].results[0];
      result.outcome = 'failed';
      const additional = structuredClone(result);
      additional.attempts[0].retry = 1;
      evidence.capabilities.push({
        kind: 'functional',
        capabilityId: 'standalone-database',
        completeness: 'complete',
        results: [additional],
      });
      expect(validateFunctionalOutcomes(evidence)).toEqual([
        expect.objectContaining({ code: 'FUNCTIONAL_OUTCOME_MISMATCH', instancePath: '/capabilities/0/results/0/outcome' }),
        expect.objectContaining({ code: 'INVALID_RETRY_SEQUENCE', instancePath: '/capabilities/1/results/0/attempts/0/retry' }),
      ]);
    });

    test('does not modify or reorder recorded evidence', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].attempts = indexed([
        knownFailure('failed', 'violated'), knownFailure('failed', 'verified'),
      ]);
      const original = structuredClone(evidence);
      validateFunctionalOutcomes(evidence);
      expect(evidence).toEqual(original);
    });

    test('does not retain errors between validations', () => {
      const evidence = createSemanticPlaywrightEvidence();
      evidence.capabilities[0].results[0].outcome = 'failed';
      expect(validateFunctionalOutcomes(evidence)).not.toEqual([]);
      expect(validateFunctionalOutcomes(createSemanticPlaywrightEvidence())).toEqual([]);
    });
  });
});
