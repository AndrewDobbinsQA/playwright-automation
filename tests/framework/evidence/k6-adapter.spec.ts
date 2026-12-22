import { expect, test } from '@playwright/test';

import { classifyK6Execution, classifyPerformanceExecution, createK6PerformanceResult, type K6ProcessResult } from '../../../evidence/adapters/k6-results';
import { parsePerformanceScope } from '../../../evidence/adapters/k6-scope';
import { parseK6Summary } from '../../../evidence/adapters/k6-summary';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { buildPerformanceInventory } from '../../../evidence/inventory/performance-inventory';
import type { PerformanceInventoryEntry } from '../../../evidence/inventory/types';
import { validateSemanticExecutionEvidence } from '../../../evidence/validation/semantic-validator';
import { createSemanticInventory, createSemanticPerformanceEvidence } from './fixtures/semantic-evidence';

const REQUESTS = 'http_reqs{phase:workload}';
const DURATION = 'http_req_duration{phase:workload}';
const FAILED = 'http_req_failed{phase:workload}';
const CHECKS = 'checks{phase:workload}';
const count = 590;

interface NativeMetric {
  type: string;
  contains: string;
  values: Record<string, number>;
  thresholds: Record<string, { ok: boolean }>;
}

function fixture(expected = buildPerformanceInventory()[0]) {
  const metrics: Record<string, NativeMetric> = {
    [REQUESTS]: { type: 'counter', contains: 'default', values: { count, rate: 9.8 }, thresholds: {} },
    [DURATION]: {
      type: 'trend', contains: 'time',
      values: { count, avg: 25, min: 10, med: 23, max: 90, 'p(90)': 32, 'p(95)': 37.56, 'p(99)': 70.84 },
      thresholds: {},
    },
    [FAILED]: {
      type: 'rate', contains: 'default',
      values: { rate: 0, passes: 0, fails: count },
      thresholds: {},
    },
    [CHECKS]: {
      type: 'rate', contains: 'default',
      values: { rate: 1, passes: count * expected.checks.length, fails: 0 },
      thresholds: {},
    },
    // Deliberately different untagged results: these include warm-up requests.
    http_reqs: { type: 'counter', contains: 'default', values: { count: 600, rate: 10 }, thresholds: {} },
    http_req_duration: { type: 'trend', contains: 'time', values: { count: 600, 'p(99)': 1200 }, thresholds: {} },
  };
  for (const threshold of expected.thresholds) {
    metrics[threshold.metric].thresholds[threshold.expression] = { ok: true };
  }
  return {
    expected,
    summary: {
      metrics,
      root_group: {
        checks: expected.checks.map(name => ({ name, passes: count, fails: 0, path: `::${name}` })),
        groups: [] as unknown[],
      },
      state: { testRunDurationMs: 61_000 },
      other: 'never copied to evidence',
    },
  };
}

function exited(exitCode = 0, overrides: Partial<K6ProcessResult> = {}): K6ProcessResult {
  return { exitCode, signal: null, started: true, interrupted: false, ...overrides };
}

test.describe('Performance capture scope', () => {
  test('defaults to full performance execution', () => {
    expect(parsePerformanceScope([])).toEqual({ source: 'k6', mode: 'full' });
  });

  for (const scenarios of [['catalogue-browsing'], ['product-details'], ['product-details', 'catalogue-browsing']]) {
    test(`selects ${scenarios.join(', ')}`, () => {
      expect(parsePerformanceScope(scenarios)).toEqual({ source: 'k6', mode: 'targeted', scenarios });
    });
  }

  for (const args of [['unknown'], ['catalogue-browsing', 'catalogue-browsing'], ['--vus', '1'], ['']]) {
    test(`rejects unsupported selection ${JSON.stringify(args)}`, () => expect(() => parsePerformanceScope(args)).toThrow());
  }
});

test.describe('k6 summary normalisation', () => {
  for (const expected of buildPerformanceInventory()) {
    test(`captures native workload statistics for ${expected.scenario}`, () => {
      const { summary } = fixture(expected);
      const parsed = parseK6Summary(summary, expected);
      expect(parsed.completeChecks).toBe(true);
      expect(parsed.metrics).toMatchObject({
        phase: 'workload',
        responseTime: { count: 590, averageMs: 25, minimumMs: 10, medianMs: 23, maximumMs: 90, p90Ms: 32, p95Ms: 37.56, p99Ms: 70.84 },
        requests: { count, failedCount: 0, ratePerSecond: 9.8 },
        checks: expected.checks.map(name => ({ name, passedCount: count, failedCount: 0 })),
      });
      expect(parsed.nativeThresholds.size).toBe(expected.thresholds.length);
    });
  }

  test('normalises the native true observations for failed HTTP requests', () => {
    const { expected, summary } = fixture();
    summary.metrics[FAILED].values = { passes: 2, fails: count - 2, rate: 2 / count };
    expect(parseK6Summary(summary, expected).metrics?.requests.failedCount).toBe(2);
  });

  test('excludes warm-up-only metrics instead of recording a pass', () => {
    const { expected, summary } = fixture();
    for (const key of [REQUESTS, DURATION, FAILED, CHECKS]) delete summary.metrics[key];
    expect(parseK6Summary(summary, expected).metrics).toBeUndefined();
  });

  test('represents no observed workload without fabricating statistics', () => {
    const { expected, summary } = fixture();
    summary.metrics[REQUESTS].values.count = 0;
    delete summary.metrics[DURATION];
    delete summary.metrics[FAILED];
    delete summary.metrics[CHECKS];
    expect(parseK6Summary(summary, expected).metrics).toBeUndefined();
  });

  const invalid: [string, (summary: ReturnType<typeof fixture>['summary']) => void][] = [
    ['missing workload request counter', s => { delete s.metrics[REQUESTS]; }],
    ['missing workload trend', s => { delete s.metrics[DURATION]; }],
    ['missing workload failure rate', s => { delete s.metrics[FAILED]; }],
    ['unsupported metric type', s => { s.metrics[DURATION].type = 'counter'; }],
    ['unsupported latency unit', s => { s.metrics[DURATION].contains = 'default'; }],
    ['mismatched duration count', s => { s.metrics[DURATION].values.count--; }],
    ['negative percentile', s => { s.metrics[DURATION].values['p(95)'] = -1; }],
    ['non-finite percentile', s => { s.metrics[DURATION].values['p(99)'] = NaN; }],
    ['fractional request count', s => { s.metrics[REQUESTS].values.count = 1.5; }],
    ['zero request rate with activity', s => { s.metrics[REQUESTS].values.rate = 0; }],
    ['mismatched failure observations', s => { s.metrics[FAILED].values.fails--; }],
    ['inconsistent failure ratio', s => { s.metrics[FAILED].values.rate = 0.5; }],
    ['unknown check', s => { s.root_group.checks[0].name = 'unexpected'; }],
    ['duplicate check', s => { s.root_group.checks.push(s.root_group.checks[0]); }],
    ['check count above requests', s => { s.root_group.checks[0].passes++; }],
    ['check aggregate mismatch', s => { s.metrics[CHECKS].values.passes++; }],
    ['nested check hierarchy', s => { s.root_group.groups.push({}); }],
    ['unexpected threshold expression', s => { s.metrics[REQUESTS].thresholds['count>1'] = { ok: true }; }],
    ['inconsistent zero-request result', s => { s.metrics[REQUESTS].values.count = 0; }],
  ];

  for (const [name, mutate] of invalid) {
    test(`rejects ${name}`, () => {
      const { expected, summary } = fixture();
      mutate(summary);
      expect(() => parseK6Summary(summary, expected)).toThrow();
    });
  }

  test('rejects malformed summary input', () => {
    expect(() => parseK6Summary(null, fixture().expected)).toThrow();
  });

  test('observes the configured check order, regardless of native ordering', () => {
    const { expected, summary } = fixture();
    summary.root_group.checks.reverse();
    expect(parseK6Summary(summary, expected).metrics?.checks.map(check => check.name)).toEqual(expected.checks);
  });
});

test.describe('k6 outcome and evidence reconciliation', () => {
  test('retains a passing execution only when all native assessments agree', () => {
    const { expected, summary } = fixture();
    const result = createK6PerformanceResult(expected, exited(), summary);
    expect(result.executionStatus).toBe('completed');
    expect(result.outcome).toBe('passed');
    expect(result.thresholds.map(threshold => threshold.outcome)).toEqual(Array(5).fill('passed'));
    expect(JSON.stringify(result)).not.toContain('never copied');
    expect(JSON.stringify(result)).not.toContain('::');
  });

  function thresholdFailure(expected?: PerformanceInventoryEntry) {
    const data = fixture(expected);
    const metric = data.summary.metrics[DURATION];
    metric.values['p(99)'] = 210;
    metric.values.max = 300;
    const p99 = data.expected.thresholds.find(threshold => threshold.expression.startsWith('p(99)'));
    if (!p99) throw new Error('Missing fixture threshold');
    metric.thresholds[p99.expression].ok = false;
    return data;
  }

  test('records a native threshold breach as complete failing evidence', () => {
    const { expected, summary } = thresholdFailure();
    const result = createK6PerformanceResult(expected, exited(99), summary);
    expect(result).toMatchObject({ executionStatus: 'completed', outcome: 'failed' });
    expect(result.thresholds.find(threshold => threshold.expression.startsWith('p(99)'))).toMatchObject({ actualValue: 210, outcome: 'failed' });
  });

  test('rejects a successful process that reports failed thresholds', () => {
    const { expected, summary } = thresholdFailure();
    expect(() => createK6PerformanceResult(expected, exited(), summary)).toThrow('exit status');
  });

  test('rejects a failed threshold exit with passing observations', () => {
    const { expected, summary } = fixture();
    expect(() => createK6PerformanceResult(expected, exited(99), summary)).toThrow('exit status');
  });

  test('rejects a missing native threshold result', () => {
    const { expected, summary } = fixture();
    delete summary.metrics[REQUESTS].thresholds['count>=500'];
    expect(() => createK6PerformanceResult(expected, exited(), summary)).toThrow('Native threshold assessment');
  });

  test('rejects a threshold assessment that contradicts the measured value', () => {
    const { expected, summary } = fixture();
    summary.metrics[REQUESTS].thresholds['count>=500'].ok = false;
    expect(() => createK6PerformanceResult(expected, exited(99), summary)).toThrow('Native threshold assessment');
  });

  test('rejects internally inconsistent trend values', () => {
    const { expected, summary } = fixture();
    summary.metrics[DURATION].values.avg = 1000;
    expect(() => createK6PerformanceResult(expected, exited(), summary)).toThrow('Inconsistent normalised');
  });

  test('does not assess an interrupted workload, even if its metrics meet the limits', () => {
    const { expected, summary } = fixture();
    const result = createK6PerformanceResult(expected, exited(105), summary);
    expect(result).toMatchObject({ executionStatus: 'interrupted', outcome: 'not-assessed' });
    expect(result.metrics?.requests.count).toBe(count);
    expect(result.thresholds.every(item => item.outcome === 'not-assessed' && item.actualValue === undefined)).toBe(true);
  });

  test('records a completed workload without complete checks as not assessed', () => {
    const { expected, summary } = fixture();
    summary.root_group.checks[0].passes--;
    summary.metrics[CHECKS].values.passes--;
    const result = createK6PerformanceResult(expected, exited(), summary);
    expect(result).toMatchObject({ executionStatus: 'completed', outcome: 'not-assessed' });
    expect(result.metrics?.checks[0].passedCount).toBe(count - 1);
  });

  test('records startup failure without metrics or assessed thresholds', () => {
    const { expected } = fixture();
    const result = createK6PerformanceResult(expected, exited(104));
    expect(result).toMatchObject({ executionStatus: 'failed-to-start', outcome: 'not-assessed' });
    expect(result.metrics).toBeUndefined();
    expect(result.thresholds.every(item => item.outcome === 'not-assessed')).toBe(true);
  });

  test('rejects workload observations after a declared startup failure', () => {
    const { expected, summary } = fixture();
    expect(() => createK6PerformanceResult(expected, exited(104), summary)).toThrow('failed-to-start');
  });

  test('never interprets missing summary as a passing workload', () => {
    const { expected } = fixture();
    expect(createK6PerformanceResult(expected, exited())).toMatchObject({
      executionStatus: 'completed', outcome: 'not-assessed',
    });
  });

  for (const [name, process, status] of [
    ['normal completion', exited(), 'completed'],
    ['threshold breach', exited(99), 'completed'],
    ['invalid configuration', exited(104), 'failed-to-start'],
    ['missing executable', exited(1, { started: false }), 'failed-to-start'],
    ['external abort', exited(105), 'interrupted'],
    ['script failure', exited(107), 'interrupted'],
    ['signal', exited(1, { signal: 'SIGTERM' }), 'interrupted'],
    ['requested interruption', exited(0, { interrupted: true }), 'interrupted'],
  ] as const) {
    test(`classifies ${name}`, () => expect(classifyK6Execution(process)).toBe(status));
  }

  test('full scope remains completed when one workload breaches a threshold', () => {
    const inventory = buildPerformanceInventory();
    const first = fixture(inventory[0]);
    const second = thresholdFailure(inventory[1]);
    const results = [
      createK6PerformanceResult(first.expected, exited(), first.summary),
      createK6PerformanceResult(second.expected, exited(99), second.summary),
    ];
    expect(classifyPerformanceExecution(results, 2)).toBe('completed');
    expect(results.map(result => result.outcome)).toEqual(['passed', 'failed']);
  });

  test('full scope is interrupted when a scenario is not reached', () => {
    const { expected, summary } = fixture();
    expect(classifyPerformanceExecution([createK6PerformanceResult(expected, exited(), summary)], 2)).toBe('interrupted');
  });

  for (const failure of [false, true]) {
    test(`reconciles ${failure ? 'failed' : 'passing'} performance evidence`, () => {
      const { expected, summary } = failure ? thresholdFailure() : fixture();
      const evidence = createSemanticPerformanceEvidence();
      evidence.capabilities[0].results = [createK6PerformanceResult(expected, exited(failure ? 99 : 0), summary)];
      const inventory = createSemanticInventory();
      const derived = deriveExecutionCompleteness(evidence, inventory);
      expect(derived.valid).toBe(true);
      if (!derived.valid) throw new Error('Invalid reconciliation');
      expect(derived.coverage).toMatchObject({ expected: 1, complete: 1, partial: 0, missing: 0 });
      expect(validateSemanticExecutionEvidence(derived.evidence, inventory).valid).toBe(true);
    });
  }
});
