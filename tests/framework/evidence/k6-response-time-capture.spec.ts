import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

import { createK6PerformanceResult, type K6ProcessResult } from '../../../evidence/adapters/k6-results';
import {
  captureK6ResponseTimeSeries,
  MAX_K6_METRIC_BYTES,
  MAX_K6_METRIC_LINE_BYTES,
  MAX_K6_RESPONSE_SAMPLES,
  readK6ResponseTimeSeries,
} from '../../../evidence/adapters/k6-response-time-series';
import { deriveExecutionCompleteness } from '../../../evidence/capture/derive-completeness';
import { buildPerformanceInventory } from '../../../evidence/inventory/performance-inventory';
import type { PerformanceInventoryEntry } from '../../../evidence/inventory/types';
import type { PerformanceTrend } from '../../../evidence/types/performance-result';
import { validateSemanticExecutionEvidence } from '../../../evidence/validation/semantic-validator';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../../performance/config/scenario-definitions';
import { createSemanticInventory, createSemanticPerformanceEvidence } from './fixtures/semantic-evidence';

const catalogue = buildPerformanceInventory()[0];
const product = buildPerformanceInventory()[1];
const origin = '2026-12-26T12:00:00.000000001Z';
const secret = 'private-request-marker';

function point(time: string, value: number, phase = 'workload', scenario = 'catalogue_browsing', metric = 'http_req_duration') {
  return {
    type: 'Point', metric,
    data: { time, value, tags: { phase, scenario, url: secret } },
  };
}

function trend(values: number[]): PerformanceTrend {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (ratio: number) => {
    const index = (sorted.length - 1) * ratio;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  };
  return {
    count: values.length,
    averageMs: values.reduce((sum, value) => sum + value, 0) / values.length,
    minimumMs: sorted[0], medianMs: percentile(0.5), maximumMs: sorted[sorted.length - 1],
    p90Ms: percentile(0.9), p95Ms: percentile(0.95), p99Ms: percentile(0.99),
  };
}

function nativeAssessment(expected: PerformanceInventoryEntry, values: number[], exitCode: number) {
  const measured = trend(values);
  const checks = values.length * expected.checks.length;
  const metrics = {
    'http_req_duration{phase:workload}': {
      type: 'trend', contains: 'time',
      values: { count: measured.count, avg: measured.averageMs, min: measured.minimumMs, med: measured.medianMs,
        max: measured.maximumMs, 'p(90)': measured.p90Ms, 'p(95)': measured.p95Ms, 'p(99)': measured.p99Ms },
      thresholds: Object.fromEntries(expected.thresholds.filter(t => t.metric === 'http_req_duration{phase:workload}').map(t => [t.expression, { ok: true }])),
    },
    'http_reqs{phase:workload}': {
      type: 'counter', contains: 'default', values: { count: measured.count, rate: 9 },
      thresholds: { 'count>=500': { ok: measured.count >= 500 } },
    },
    'http_req_failed{phase:workload}': {
      type: 'rate', contains: 'default', values: { rate: 0, passes: 0, fails: measured.count },
      thresholds: { 'rate==0': { ok: true } },
    },
    'checks{phase:workload}': {
      type: 'rate', contains: 'default', values: { rate: 1, passes: checks, fails: 0 },
      thresholds: { 'rate==1': { ok: true } },
    },
  };
  const processResult: K6ProcessResult = { exitCode, started: true, interrupted: false, signal: null };
  return createK6PerformanceResult(expected, processResult, {
    metrics,
    root_group: { checks: expected.checks.map(name => ({ name, passes: measured.count, fails: 0 })), groups: [] },
  });
}

function workloadPoints(expected: PerformanceInventoryEntry, values: number[]) {
  const scenario = PERFORMANCE_SCENARIO_DEFINITIONS[expected.scenario].scenarioName;
  return values.map((value, index) => point(
    new Date(Date.UTC(2026, 11, 26, 12, 0, 0, index * 100)).toISOString(),
    value, 'workload', scenario,
  ));
}

test.describe('k6 granular response-time capture', () => {
  let root: string;
  let file: string;
  test.beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'k6-intervals-test-'));
    file = join(root, 'metrics.json');
  });
  test.afterEach(() => { rmSync(root, { recursive: true, force: true }); });

  function write(records: unknown[], separator = '\n', suffix = '\n') {
    writeFileSync(file, records.map(record => JSON.stringify(record)).join(separator) + suffix);
  }
  function read(values: number[], expected = catalogue) {
    return readK6ResponseTimeSeries(file, expected, trend(values));
  }

  test('filters warm-up, metric declarations and unrelated HTTP and check observations', () => {
    write([
      { type: 'Metric', metric: 'http_req_duration', data: { type: 'trend', contains: 'time' } },
      point('2026-12-26T11:59:59Z', 800, 'warmup', ''),
      point(origin, 101, 'workload', 'catalogue_browsing', 'http_req_waiting'),
      point(origin, 1, 'workload', 'catalogue_browsing', 'checks'),
      point(origin, 10), point('2026-12-26T12:00:02Z', 20),
    ]);
    const series = read([10, 20]);
    expect(series).toEqual({
      metric: 'http_req_duration{phase:workload}', unit: 'milliseconds',
      origin: 'first-workload-response', intervalMs: 5000,
      intervals: [{ startMs: 0, endMs: 5000, sampleCount: 2,
        statistics: { averageMs: 15, minimumMs: 10, maximumMs: 20 } }],
    });
    expect(JSON.stringify(series)).not.toContain(secret);
    expect(JSON.stringify(series)).not.toContain('2026-');
  });

  test('uses the earliest response rather than the first output row and preserves gaps', () => {
    write([point('2026-12-26T12:00:12Z', 40), point(origin, 10), point('2026-12-26T12:00:02Z', 30)]);
    expect(read([40, 10, 30]).intervals).toEqual([
      { startMs: 0, endMs: 5000, sampleCount: 2, statistics: { averageMs: 20, minimumMs: 10, maximumMs: 30 } },
      { startMs: 5000, endMs: 10000, sampleCount: 0, statistics: null },
      { startMs: 10000, endMs: 15000, sampleCount: 1, statistics: { averageMs: 40, minimumMs: 40, maximumMs: 40 } },
    ]);
  });

  test('preserves nanosecond precision at half-open interval boundaries', () => {
    write([point(origin, 10), point('2026-12-26T12:00:05.000000000Z', 20),
      point('2026-12-26T12:00:05.000000001Z', 30)]);
    expect(read([10, 20, 30]).intervals.map(interval => interval.sampleCount)).toEqual([2, 1]);
  });

  test('normalises timezone offsets before selecting the first response', () => {
    write([point('2026-12-26T13:00:05.000000001+01:00', 20), point(origin, 10)]);
    expect(read([10, 20]).intervals.map(interval => interval.sampleCount)).toEqual([1, 1]);
  });

  test('retains a real zero-duration observation rather than treating it as a missing interval', () => {
    write([point(origin, 0)]);
    expect(read([0]).intervals[0]).toMatchObject({ sampleCount: 1, statistics: { averageMs: 0, minimumMs: 0, maximumMs: 0 } });
  });

  test('accepts independently selected product-details observations', () => {
    write([point(origin, 15, 'workload', 'product_details')]);
    expect(read([15], product).intervals[0].statistics?.averageMs).toBe(15);
  });

  test('allows a response in the configured graceful-stop boundary interval', () => {
    write([point(origin, 10), point('2026-12-26T12:01:05.000000001Z', 20)]);
    const intervals = read([10, 20]).intervals;
    expect(intervals).toHaveLength(14);
    expect(intervals[13]).toMatchObject({ startMs: 65000, sampleCount: 1 });
  });

  test('rejects responses beyond the bounded observation window', () => {
    write([point(origin, 10), point('2026-12-26T12:01:10.000000001Z', 20)]);
    expect(() => read([10, 20])).toThrow('outside workload window');
  });

  test('accepts CRLF and a complete unterminated final JSON line', () => {
    write([point(origin, 10), point(origin, 20)], '\r\n', '');
    expect(read([10, 20]).intervals[0].sampleCount).toBe(2);
  });

  test('processes metric records across buffer boundaries, including multibyte UTF-8', () => {
    write([{ type: 'Metric', metric: 'unrelated', data: { description: 'é'.repeat(40_000) } }, point(origin, 15)]);
    expect(read([15]).intervals[0].statistics?.averageMs).toBe(15);
  });

  for (const [name, records, error] of [
    ['wrong workload', [point(origin, 10, 'workload', 'product_details')], 'phase or scenario'],
    ['missing workload scenario', [point(origin, 10, 'workload', '')], 'phase or scenario'],
    ['unknown phase', [point(origin, 10, 'setup')], 'phase or scenario'],
    ['missing phase', [{ ...point(origin, 10), data: { time: origin, value: 10, tags: { scenario: 'catalogue_browsing' } } }], 'phase or scenario'],
    ['untagged duration', [{ ...point(origin, 10), data: { time: origin, value: 10 } }], 'metric record'],
    ['negative duration', [point(origin, -1)], 'response duration'],
    ['non-numeric duration', [{ ...point(origin, 10), data: { time: origin, value: '10', tags: { phase: 'workload', scenario: 'catalogue_browsing' } } }], 'response duration'],
    ['impossible date', [point('2026-02-30T12:00:00Z', 10)], 'response timestamp'],
    ['missing timezone', [point('2026-12-26T12:00:00', 10)], 'response timestamp'],
    ['invalid offset', [point('2026-12-26T12:00:00+24:00', 10)], 'response timestamp'],
    ['excessive fractional precision', [point('2026-12-26T12:00:00.0000000001Z', 10)], 'response timestamp'],
    ['invalid record type', [{ type: 'Other', metric: 'http_req_duration' }], 'metric record'],
    ['invalid record shape', [null], 'metric record'],
    ['warm-up only', [point(origin, 10, 'warmup')], 'Missing k6 workload responses'],
    ['missing sample', [], 'Missing k6 workload responses'],
    ['extra sample', [point(origin, 10), point(origin, 10)], 'Excess k6 workload responses'],
  ] as const) {
    test(`rejects ${name}`, () => {
      write([...records]);
      expect(() => read([10])).toThrow(error);
    });
  }

  test('rejects malformed JSON without surfacing raw diagnostic content', () => {
    writeFileSync(file, '{"private":' + secret);
    expect(() => read([10])).toThrow('Unreadable k6 metric record');
  });

  test('rejects invalid UTF-8 in a metric record', () => {
    writeFileSync(file, Buffer.from([0xff, 0x0a]));
    expect(() => read([10])).toThrow('Unreadable k6 metric record');
  });

  test('rejects non-finite raw duration', () => {
    writeFileSync(file, JSON.stringify(point(origin, 10)).replace('"value":10', '"value":1e999'));
    expect(() => read([10])).toThrow('response duration');
  });

  test('rejects an absent raw metric file', () => {
    expect(() => read([10])).toThrow();
  });

  test('rejects a symlink to raw metrics', () => {
    const target = join(root, 'target.json');
    writeFileSync(target, JSON.stringify(point(origin, 10)));
    symlinkSync(target, file);
    expect(() => read([10])).toThrow('Unsafe k6 metric file');
  });

  test('rejects a directory rather than a regular metric file', () => {
    mkdirSync(file);
    expect(() => read([10])).toThrow('Unsafe k6 metric file');
  });

  test('rejects an oversized raw metric file before parsing it', () => {
    writeFileSync(file, '');
    truncateSync(file, MAX_K6_METRIC_BYTES + 1);
    expect(() => read([10])).toThrow('oversized k6 metric file');
  });

  test('rejects an oversized NDJSON record across chunk boundaries', () => {
    writeFileSync(file, ' '.repeat(MAX_K6_METRIC_LINE_BYTES + 1));
    expect(() => read([10])).toThrow('Oversized k6 metric record');
  });

  test('rejects an excessive declared response count before reading samples', () => {
    expect(() => readK6ResponseTimeSeries(file, catalogue, { ...trend([10]), count: MAX_K6_RESPONSE_SAMPLES + 1 }))
      .toThrow('Unsupported k6 response count');
  });

  test('rejects a sample count that cannot reconcile with native summary', () => {
    write([point(origin, 10)]);
    expect(() => read([10, 20])).toThrow('Missing k6 workload responses');
  });

  test('rejects a weighted mean inconsistent with the native summary', () => {
    write([point(origin, 10), point(origin, 90), point('2026-12-26T12:00:05Z', 10)]);
    expect(() => read([10, 90, 90])).toThrow('disagree with workload summary');
  });

  test('rejects different extrema even if count and mean match', () => {
    write([point(origin, 10), point(origin, 30)]);
    expect(() => read([15, 25])).toThrow('disagree with workload summary');
  });

  for (const [name, expected, count, nativeExit, expectedOutcome] of [
    ['passing catalogue workload', catalogue, 500, 0, 'passed'],
    ['passing product workload', product, 500, 0, 'passed'],
    ['completed threshold breach', catalogue, 499, 99, 'failed'],
    ['interrupted workload', catalogue, 250, 105, 'not-assessed'],
  ] as const) {
    test(`captures and reconciles ${name} without changing its assessment`, () => {
      const values = Array.from({ length: count }, (_, index) => index % 2 === 0 ? 10 : 20);
      const original = nativeAssessment(expected, values, nativeExit);
      write(workloadPoints(expected, values).reverse());
      const captured = captureK6ResponseTimeSeries(file, expected, original);
      expect(captured.status).toBe('captured');
      expect(captured.result.outcome).toBe(expectedOutcome);
      expect(captured.result.thresholds).toEqual(original.thresholds);
      expect(captured.result.executionStatus).toBe(original.executionStatus);
      expect(original.metrics?.responseTimeSeries).toBeUndefined();
      expect(captured.result.metrics?.responseTimeSeries?.intervals.reduce((sum, interval) => sum + interval.sampleCount, 0)).toBe(count);

      const evidence = createSemanticPerformanceEvidence();
      evidence.scope = { source: 'k6', mode: 'targeted', scenarios: [expected.scenario] };
      evidence.executionStatus = original.executionStatus;
      evidence.capabilities[0].results = [captured.result];
      const inventory = createSemanticInventory();
      const derived = deriveExecutionCompleteness(evidence, inventory);
      expect(derived.valid).toBe(true);
      if (!derived.valid) throw new Error('Unexpected invalid evidence');
      expect(validateSemanticExecutionEvidence(derived.evidence, inventory).valid).toBe(true);
      expect(derived.coverage.completeness).toBe(nativeExit === 105 ? 'partial' : 'complete');
    });
  }

  test('preserves a valid passed assessment when the raw file is missing', () => {
    const original = nativeAssessment(catalogue, Array(500).fill(10), 0);
    const captured = captureK6ResponseTimeSeries(file, catalogue, original);
    expect(captured).toEqual({ status: 'unavailable', result: original, reason: 'Unable to read k6 metric file' });
    expect(captured.result.metrics?.responseTimeSeries).toBeUndefined();
    expect(JSON.stringify(captured)).not.toContain(root);
  });

  test('preserves a valid failed assessment when raw observations disagree', () => {
    const original = nativeAssessment(catalogue, Array(499).fill(10), 99);
    write(workloadPoints(catalogue, Array(499).fill(20)));
    const captured = captureK6ResponseTimeSeries(file, catalogue, original);
    expect(captured).toMatchObject({ status: 'unavailable', result: original, reason: 'k6 response samples disagree with workload summary' });
    expect(captured.result.outcome).toBe('failed');
    expect(captured.result.metrics?.responseTimeSeries).toBeUndefined();
  });

  test('does not fabricate a series when startup failed before workload observations', () => {
    const original = createK6PerformanceResult(catalogue, { started: false, exitCode: null, interrupted: false, signal: null });
    expect(captureK6ResponseTimeSeries(file, catalogue, original)).toEqual({ status: 'not-applicable', result: original });
  });

  test('does not infer granular evidence from raw points when the summary is unavailable', () => {
    const original = createK6PerformanceResult(catalogue, { started: true, exitCode: 105, interrupted: false, signal: null });
    write([point(origin, 10)]);
    expect(captureK6ResponseTimeSeries(file, catalogue, original)).toEqual({ status: 'not-applicable', result: original });
  });
});
