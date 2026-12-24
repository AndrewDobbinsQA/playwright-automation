import { expect, test } from '@playwright/test';

import { captureFunctionalAttempt, type NativeAttempt } from '../../../evidence/adapters/functional-attempt';
import { assessExpectedFailure } from '../../../helpers/expected-failure-assessment';
import { EXPECTED_FAILURE_ANNOTATION } from '../../../helpers/expected-failure';

const issueUrl = 'https://github.com/example/project/issues/1';
const signature = { issueUrl, errorMessage: 'private error', errorStack: 'private stack' };

function observation(overrides: Partial<NativeAttempt> = {}): NativeAttempt {
  return { status: 'passed', duration: 10, retry: 0, annotations: [], errors: [], ...overrides };
}

function knownFailure(overrides: Partial<NativeAttempt> = {}): NativeAttempt {
  return observation({
    status: 'failed',
    annotations: [
      { type: 'fail', description: `Known defect: ${issueUrl}` },
      { type: EXPECTED_FAILURE_ANNOTATION, description: JSON.stringify(signature) },
    ],
    errors: [{ message: signature.errorMessage, stack: signature.errorStack }],
    ...overrides,
  });
}

test.describe('Functional attempt capture', () => {
  const statuses = [
    ['passed', 'passed'],
    ['failed', 'failed'],
    ['skipped', 'skipped'],
    ['timedOut', 'timed-out'],
    ['interrupted', 'interrupted'],
  ] as const;

  for (const [native, normalised] of statuses) {
    test(`normalises ${native}`, () => {
      expect(captureFunctionalAttempt('passed', observation({ status: native, retry: 2 }))).toEqual({
        retry: 2,
        status: normalised,
        durationMs: 10,
        expectedStatus: 'passed',
        expectedFailure: { status: 'not-applicable' },
      });
    });
  }

  for (const status of ['timedOut', 'interrupted'] as const) {
    test(`rejects unsupported expected status ${status}`, () => {
      expect(() => captureFunctionalAttempt(status, observation())).toThrow('Unsupported expected test status');
    });
  }

  test('retains an expected skip', () => {
    expect(captureFunctionalAttempt('skipped', observation({ status: 'skipped' })).expectedStatus).toBe('skipped');
  });

  test('captures only the safe verified issue reference', () => {
    const attempt = captureFunctionalAttempt('failed', knownFailure());
    expect(attempt.expectedFailure).toEqual({ status: 'verified', issueUrl });
    expect(JSON.stringify(attempt)).not.toContain('private');
    expect(JSON.stringify(attempt)).not.toContain(EXPECTED_FAILURE_ANNOTATION);
  });

  test('accepts the existing prefixed error-message representation', () => {
    expect(assessExpectedFailure('failed', knownFailure({
      errors: [{ message: `Error: ${signature.errorMessage}`, stack: signature.errorStack }],
    })).verification.status).toBe('verified');
  });

  test('runtime fail annotation identifies expected failure', () => {
    expect(captureFunctionalAttempt('passed', knownFailure()).expectedStatus).toBe('failed');
  });

  test('unprotected failed expectation is unverified', () => {
    const attempt = captureFunctionalAttempt('failed', observation({ status: 'failed' }));
    expect(attempt.expectedFailure).toEqual({ status: 'unverified' });
  });

  const violations: [string, () => NativeAttempt, string][] = [
    ['unexpected pass', () => knownFailure({ status: 'passed', errors: [] }), 'Expected failure passed unexpectedly'],
    ['additional error', () => knownFailure({ errors: [...knownFailure().errors, { message: 'teardown' }] }), 'Expected exactly one error but received 2'],
    ['unrelated message', () => knownFailure({ errors: [{ message: 'unrelated', stack: signature.errorStack }] }), 'Actual error does not match the intended failure'],
    ['different stack', () => knownFailure({ errors: [{ message: signature.errorMessage, stack: 'another stack' }] }), 'Actual error does not match the intended failure'],
    ['timeout', () => knownFailure({ status: 'timedOut' }), 'Unexpected execution status: timedOut'],
    ['interruption', () => knownFailure({ status: 'interrupted' }), 'Unexpected execution status: interrupted'],
    ['missing signature', () => knownFailure({ annotations: knownFailure().annotations.slice(0, 1) }), 'Missing or ambiguous expected-failure signature'],
    ['duplicate signature', () => knownFailure({ annotations: [...knownFailure().annotations, knownFailure().annotations[1]] }), 'Missing or ambiguous expected-failure signature'],
    ['invalid JSON', () => knownFailure({ annotations: [knownFailure().annotations[0], { type: EXPECTED_FAILURE_ANNOTATION, description: '{' }] }), 'Invalid expected-failure signature'],
    ['null signature', () => knownFailure({ annotations: [knownFailure().annotations[0], { type: EXPECTED_FAILURE_ANNOTATION, description: 'null' }] }), 'Incomplete expected-failure signature'],
    ['mismatched issue', () => knownFailure({ annotations: [{ type: 'fail', description: 'Known defect: https://github.com/example/project/issues/2' }, knownFailure().annotations[1]] }), 'Expected-failure issue reference does not match'],
  ];

  for (const [name, create, diagnostic] of violations) {
    test(`rejects ${name} consistently with the safeguard`, () => {
      const native = create();
      const assessment = assessExpectedFailure('failed', native);
      expect(assessment.violation).toBe(diagnostic);
      expect(assessment.verification.status).toBe('violated');
      expect(captureFunctionalAttempt('failed', native).expectedFailure).toEqual(assessment.verification);
    });
  }

  for (const reference of [
    'http://example.com/issue',
    'https://user:password@example.com/issue',
    'https://example.com/issue?token=secret',
    'https://example.com/issue#secret',
    'not a URL',
  ]) {
    test(`excludes unsafe issue reference: ${reference}`, () => {
      const result = knownFailure({
        annotations: [
          { type: 'fail', description: `Known defect: ${reference}` },
          { type: EXPECTED_FAILURE_ANNOTATION, description: JSON.stringify({ ...signature, issueUrl: reference }) },
        ],
      });
      const assessment = assessExpectedFailure('failed', result);
      expect(assessment.verification).toEqual({ status: 'violated' });
      expect(assessment.violation).toBe('Invalid expected-failure issue reference');
    });
  }
});
