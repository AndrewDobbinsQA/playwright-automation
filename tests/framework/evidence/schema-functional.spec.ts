import { test } from '@playwright/test';
import { expectInvalidEvidence, expectValidEvidence } from './schema-assertions';

import { createPlaywrightEvidence } from './fixtures/playwright-evidence';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';

const resultPath = '/capabilities/0/results/0';

function withResult(overrides: Record<string, unknown>, browserstack = false) {
  const evidence = browserstack ? createBrowserStackEvidence() : createPlaywrightEvidence();
  const capability = evidence.capabilities[0];
  return {
    ...evidence,
    capabilities: [{
      ...capability,
      results: [{ ...capability.results[0], ...overrides }],
    }],
  };
}

function withAttempt(overrides: Record<string, unknown>) {
  const attempt = createPlaywrightEvidence().capabilities[0].results[0].attempts[0];
  return withResult({ attempts: [{ ...attempt, ...overrides }] });
}

test.describe('Functional evidence schema validation', () => {
  test.describe('Functional results', () => {
    const cases = [
      { name: 'unknown outcome', overrides: { outcome: 'unknown' }, path: '/outcome', keyword: 'enum' },
      { name: 'empty test ID', overrides: { testId: '' }, path: '/testId', keyword: 'minLength' },
      { name: 'empty title path', overrides: { titlePath: [] }, path: '/titlePath', keyword: 'minItems' },
      { name: 'blank title segment', overrides: { titlePath: [' '] }, path: '/titlePath/0', keyword: 'pattern' },
      { name: 'empty file path', overrides: { file: '' }, path: '/file', keyword: 'minLength' },
      { name: 'empty attempts', overrides: { attempts: [] }, path: '/attempts', keyword: 'minItems' },
      { name: 'raw error data', overrides: { rawError: 'synthetic error' }, path: '', keyword: 'additionalProperties' },
      { name: 'unsupported source', overrides: { source: 'k6' }, path: '/source', keyword: 'enum' },
      { name: 'BrowserStack project in Playwright result', overrides: { project: 'browserstack-chrome-windows' }, path: '/project', keyword: 'enum' },
    ];
    for (const { name, overrides, path, keyword } of cases) {
      test(`rejects ${name}`, () => expectInvalidEvidence(withResult(overrides), resultPath + path, keyword));
    }
    test('rejects a Playwright project in a BrowserStack result', () => {
      expectInvalidEvidence(withResult({ project: 'chromium' }, true), resultPath + '/project', 'enum');
    });
    test('accepts a flaky result with multiple attempts', () => {
      const attempt = createPlaywrightEvidence().capabilities[0].results[0].attempts[0];
      expectValidEvidence(withResult({ outcome: 'flaky', attempts: [{ ...attempt, status: 'failed' }, { ...attempt, retry: 1 }] }));
    });
  });

  test.describe('Functional attempts', () => {
    const cases = [
      { name: 'negative retry', overrides: { retry: -1 }, path: '/retry', keyword: 'minimum' },
      { name: 'fractional retry', overrides: { retry: 1.5 }, path: '/retry', keyword: 'type' },
      { name: 'negative duration', overrides: { durationMs: -1 }, path: '/durationMs', keyword: 'minimum' },
      { name: 'unknown attempt status', overrides: { status: 'unknown' }, path: '/status', keyword: 'enum' },
      { name: 'unknown expected status', overrides: { expectedStatus: 'unknown' }, path: '/expectedStatus', keyword: 'enum' },
      { name: 'raw stack trace', overrides: { stack: 'synthetic stack' }, path: '', keyword: 'additionalProperties' },
    ];
    for (const { name, overrides, path, keyword } of cases) {
      test(`rejects ${name}`, () => expectInvalidEvidence(withAttempt(overrides), resultPath + '/attempts/0' + path, keyword));
    }
    test('accepts zero duration', () => expectValidEvidence(withAttempt({ durationMs: 0 })));
  });

  test.describe('Expected failure verification', () => {
    const issueUrl = 'https://example.com/issues/1';
    const verificationPath = resultPath + '/attempts/0/expectedFailure';
    const cases = [
      { name: 'verified failure without issue URL', verification: { status: 'verified' }, path: '', keyword: 'required' },
      { name: 'malformed issue URL', verification: { status: 'verified', issueUrl: 'not-a-url' }, path: '/issueUrl', keyword: 'format' },
      { name: 'non-HTTPS issue URL', verification: { status: 'verified', issueUrl: 'http://example.com/issues/1' }, path: '/issueUrl', keyword: 'pattern' },
      { name: 'issue URL on not-applicable verification', verification: { status: 'not-applicable', issueUrl }, path: '', keyword: 'additionalProperties' },
    ];
    for (const { name, verification, path, keyword } of cases) {
      test(`rejects ${name}`, () => expectInvalidEvidence(withAttempt({ expectedFailure: verification }), verificationPath + path, keyword));
    }
    test('accepts a verified expected failure', () => {
      const attempt = createPlaywrightEvidence().capabilities[0].results[0].attempts[0];
      expectValidEvidence(withResult({ outcome: 'expected-failure', attempts: [{ ...attempt, status: 'failed', expectedStatus: 'failed', expectedFailure: { status: 'verified', issueUrl } }] }));
    });
    test('accepts violated verification without an issue URL', () => {
      expectValidEvidence(withAttempt({ expectedFailure: { status: 'violated' } }));
    });
    test('accepts unverified verification with an issue URL', () => {
      expectValidEvidence(withAttempt({ expectedFailure: { status: 'unverified', issueUrl } }));
    });
  });
});
