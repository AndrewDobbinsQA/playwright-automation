import { test } from '@playwright/test';
import { expectInvalidEvidence, expectValidEvidence } from './schema-assertions';

import { createPerformanceEvidence } from './fixtures/performance-evidence';

function withResult(overrides: Record<string, unknown>) {
  const evidence = createPerformanceEvidence();
  const capability = evidence.capabilities[0];
  return {
    ...evidence,
    capabilities: [{
      ...capability,
      results: [{ ...capability.results[0], ...overrides }],
    }],
  };
}

const resultPath = '/capabilities/0/results/0';

function expectInvalid(evidence: unknown, path: string, keyword: string): void {
  expectInvalidEvidence(evidence, `${resultPath}${path}`, keyword);
}

function baselineResult() {
  return createPerformanceEvidence().capabilities[0].results[0];
}

function baselineMetrics() {
  const metrics = baselineResult().metrics;
  if (!metrics) throw new Error('Expected fixture metrics');
  return metrics;
}

test.describe('Performance evidence schema validation', () => {
  test.describe('Workload', () => {
    const cases = [
      ['unsupported executor', { executor: 'unknown' }, '/executor', 'const'],
      ['zero virtual users', { virtualUsers: 0 }, '/virtualUsers', 'minimum'],
      ['fractional virtual users', { virtualUsers: 1.5 }, '/virtualUsers', 'type'],
      ['zero duration', { durationMs: 0 }, '/durationMs', 'minimum'],
      ['negative graceful stop', { gracefulStopMs: -1 }, '/gracefulStopMs', 'minimum'],
      ['negative think time', { thinkTimeMs: -1 }, '/thinkTimeMs', 'minimum'],
    ] as const;

    for (const [name, overrides, path, keyword] of cases) {
      test(`rejects ${name}`, () => {
        expectInvalid(withResult({ workload: { ...baselineResult().workload, ...overrides } }), `/workload${path}`, keyword);
      });
    }
  });

  test.describe('Workload metrics', () => {
    const trendCases = [
      ['zero response-time count', { count: 0 }, '/count', 'minimum'],
      ['negative percentile', { p95Ms: -1 }, '/p95Ms', 'minimum'],
      ['negative average', { averageMs: -1 }, '/averageMs', 'minimum'],
    ] as const;

    for (const [name, overrides, path, keyword] of trendCases) {
      test(`rejects ${name}`, () => {
        const metrics = baselineMetrics();
        expectInvalid(withResult({ metrics: { ...metrics, responseTime: { ...metrics.responseTime, ...overrides } } }), `/metrics/responseTime${path}`, keyword);
      });
    }

    test('rejects warmup metrics', () => {
      expectInvalid(withResult({ metrics: { ...baselineMetrics(), phase: 'warmup' } }), '/metrics/phase', 'const');
    });

    test('rejects negative failed request count', () => {
      const metrics = baselineMetrics();
      expectInvalid(withResult({ metrics: { ...metrics, requests: { ...metrics.requests, failedCount: -1 } } }), '/metrics/requests/failedCount', 'minimum');
    });

    test('rejects negative request rate', () => {
      const metrics = baselineMetrics();
      expectInvalid(withResult({ metrics: { ...metrics, requests: { ...metrics.requests, ratePerSecond: -1 } } }), '/metrics/requests/ratePerSecond', 'minimum');
    });

    test('rejects negative check count', () => {
      const metrics = baselineMetrics();
      expectInvalid(withResult({ metrics: { ...metrics, checks: [{ ...metrics.checks[0], failedCount: -1 }] } }), '/metrics/checks/0/failedCount', 'minimum');
    });

    test('rejects raw metric data', () => {
      expectInvalid(withResult({ metrics: { ...baselineMetrics(), rawMetrics: [] } }), '/metrics', 'additionalProperties');
    });
  });

  test.describe('Threshold assessments', () => {
    const cases = [
      ['unknown metric', { metric: 'unknown' }, '/metric', 'enum'],
      ['unknown unit', { unit: 'unknown' }, '/unit', 'enum'],
      ['unknown outcome', { outcome: 'unknown' }, '/outcome', 'enum'],
      ['negative actual value', { actualValue: -1 }, '/actualValue', 'minimum'],
      ['ratio above one', { unit: 'ratio', actualValue: 1.1 }, '/actualValue', 'maximum'],
      ['fractional count', { unit: 'count', actualValue: 1.5 }, '/actualValue', 'type'],
      ['empty expression', { expression: '' }, '/expression', 'minLength'],
    ] as const;

    for (const [name, overrides, path, keyword] of cases) {
      test(`rejects ${name}`, () => {
        const threshold = baselineResult().thresholds[0];
        expectInvalid(withResult({ thresholds: [{ ...threshold, ...overrides }] }), `/thresholds/0${path}`, keyword);
      });
    }

    for (const outcome of ['passed', 'failed'] as const) {
      test(`rejects ${outcome} threshold without actual value`, () => {
        const { actualValue, ...threshold } = baselineResult().thresholds[0];
        expectInvalid(withResult({ thresholds: [{ ...threshold, outcome }] }), '/thresholds/0', 'required');
      });
    }

    test('accepts unassessed threshold without actual value', () => {
      const { actualValue, ...threshold } = baselineResult().thresholds[0];
      expectValidEvidence(withResult({ outcome: 'not-assessed', thresholds: [{ ...threshold, outcome: 'not-assessed' }] }));
    });
  });

  test.describe('Scenario execution', () => {
    test('rejects unknown scenario', () => {
      expectInvalid(withResult({ scenario: 'unknown' }), '/scenario', 'enum');
    });

    test('accepts a completed failed scenario', () => {
      const result = baselineResult();
      expectValidEvidence(withResult({ outcome: 'failed', thresholds: result.thresholds.map((threshold, index) => index === 0 ? { ...threshold, outcome: 'failed', actualValue: 110 } : threshold) }));
    });

    for (const executionStatus of ['interrupted', 'cancelled', 'failed-to-start'] as const) {
      test(`rejects ${executionStatus} scenario claiming a pass`, () => {
        expectInvalid(withResult({ executionStatus }), '/outcome', 'const');
      });
    }

    test('accepts interrupted scenario with partial metrics', () => {
      expectValidEvidence(withResult({ executionStatus: 'interrupted', outcome: 'not-assessed', thresholds: [] }));
    });

    test('accepts failed-to-start scenario without metrics', () => {
      const evidence = createPerformanceEvidence();
      const { metrics, ...result } = evidence.capabilities[0].results[0];
      expectValidEvidence({ ...evidence, executionStatus: 'failed-to-start', completeness: 'missing', capabilities: [{ ...evidence.capabilities[0], completeness: 'missing', results: [{ ...result, executionStatus: 'failed-to-start', outcome: 'not-assessed', thresholds: [] }] }] });
    });

    for (const outcome of ['passed', 'failed'] as const) {
      test(`rejects ${outcome} scenario without metrics`, () => {
        const evidence = createPerformanceEvidence();
        const { metrics, ...result } = evidence.capabilities[0].results[0];
        expectInvalid({ ...evidence, capabilities: [{ ...evidence.capabilities[0], results: [{ ...result, outcome }] }] }, '', 'required');
      });

      test(`rejects ${outcome} scenario without thresholds`, () => {
        expectInvalid(withResult({ outcome, thresholds: [] }), '/thresholds', 'minItems');
      });
    }
  });
});
