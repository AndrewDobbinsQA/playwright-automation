import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';

import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../performance/config/scenario-definitions';
import type { PerformanceInventoryEntry } from '../inventory/types';
import {
  MAX_RESPONSE_TIME_INTERVALS,
  RESPONSE_TIME_INTERVAL_MS,
  type PerformanceResponseTimeSeries,
  type PerformanceResult,
  type PerformanceTrend,
  type ResponseTimeInterval,
} from '../types/performance-result';
import { validateResponseTimeSeries } from '../validation/response-time-series';

export const MAX_K6_METRIC_BYTES = 64 * 1024 * 1024;
export const MAX_K6_METRIC_LINE_BYTES = 256 * 1024;
export const MAX_K6_RESPONSE_SAMPLES = 100_000;
const INTERVAL_NS = BigInt(RESPONSE_TIME_INTERVAL_MS) * 1_000_000n;

type RecordValue = Record<string, unknown>;
type ResponseSample = { timeNs: bigint; durationMs: number };

// Only our own fixed diagnostic messages may leave the raw parser.
class K6ResponseTimeError extends Error {}

function record(input: unknown): RecordValue {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new K6ResponseTimeError('Invalid k6 metric record');
  }
  return input as RecordValue;
}

/** k6 writes RFC3339Nano timestamps. Preserve their sub-millisecond precision
 * when locating exact five-second boundaries, including out-of-order points. */
function timestampNs(input: unknown): bigint {
  const match = typeof input === 'string'
    ? /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(input)
    : null;
  if (!match) throw new K6ResponseTimeError('Invalid k6 response timestamp');
  const utc = Date.parse(match[1] + 'Z');
  const timestamp = Date.parse(match[1] + match[3]);
  if (!Number.isFinite(utc) || !Number.isFinite(timestamp) ||
      new Date(utc).toISOString().slice(0, 19) !== match[1]) {
    throw new K6ResponseTimeError('Invalid k6 response timestamp');
  }
  return BigInt(timestamp) * 1_000_000n + BigInt((match[2] ?? '').padEnd(9, '0'));
}

function parseLine(line: Buffer, scenarioName: string): ResponseSample | undefined {
  // Parse without retaining native records or echoing malformed input, tags,
  // URLs, absolute timestamps or other raw diagnostic values.
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line));
  } catch {
    throw new K6ResponseTimeError('Unreadable k6 metric record');
  }
  const row = record(raw);
  if ((row.type !== 'Metric' && row.type !== 'Point') || typeof row.metric !== 'string') {
    throw new K6ResponseTimeError('Invalid k6 metric record');
  }
  if (row.type !== 'Point' || row.metric !== 'http_req_duration') return undefined;

  const data = record(row.data);
  const tags = record(data.tags);
  if (tags.phase === 'warmup') return undefined;
  if (tags.phase !== 'workload' || tags.scenario !== scenarioName) {
    throw new K6ResponseTimeError('Unexpected k6 response phase or scenario');
  }
  if (typeof data.value !== 'number' || !Number.isFinite(data.value) || data.value < 0) {
    throw new K6ResponseTimeError('Invalid k6 response duration');
  }
  return { timeNs: timestampNs(data.time), durationMs: data.value };
}

/** Read bounded NDJSON in byte chunks; neither a large line nor an excessive
 * stream can allocate unbounded memory. Only relevant samples are retained. */
function readSamples(file: string, scenarioName: string, expectedCount: number): ResponseSample[] {
  if (!Number.isSafeInteger(expectedCount) || expectedCount < 1 ||
      expectedCount > MAX_K6_RESPONSE_SAMPLES) {
    throw new K6ResponseTimeError('Unsupported k6 response count');
  }
  if (!lstatSync(file).isFile()) throw new K6ResponseTimeError('Unsafe k6 metric file');
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > MAX_K6_METRIC_BYTES) {
      throw new K6ResponseTimeError('Unsafe or oversized k6 metric file');
    }

    const samples: ResponseSample[] = [];
    let bytes = 0;
    let pending: Buffer = Buffer.alloc(0);
    const chunk = Buffer.alloc(64 * 1024);
    const consume = (line: Buffer) => {
      if (line.length === 0) return;
      const sample = parseLine(line, scenarioName);
      if (!sample) return;
      if (samples.length >= expectedCount) throw new K6ResponseTimeError('Excess k6 workload responses');
      samples.push(sample);
    };

    for (;;) {
      const length = readSync(fd, chunk, 0, chunk.length, null);
      if (length === 0) break;
      bytes += length;
      if (bytes > MAX_K6_METRIC_BYTES) throw new K6ResponseTimeError('Oversized k6 metric file');

      const data = chunk.subarray(0, length);
      let start = 0;
      while (start < length) {
        const newline = data.indexOf(10, start);
        const end = newline < 0 ? length : newline;
        const segment = data.subarray(start, end);
        if (pending.length + segment.length > MAX_K6_METRIC_LINE_BYTES) {
          throw new K6ResponseTimeError('Oversized k6 metric record');
        }
        const line = pending.length ? Buffer.concat([pending, segment]) : segment;
        if (newline < 0) {
          // Copy before the next read reuses the chunk buffer.
          pending = Buffer.from(line);
          break;
        }
        consume(line);
        pending = Buffer.alloc(0);
        start = newline + 1;
      }
    }
    // Accept a complete final JSON record without a trailing newline.
    consume(pending);
    if (samples.length !== expectedCount) throw new K6ResponseTimeError('Missing k6 workload responses');
    return samples;
  } finally {
    closeSync(fd);
  }
}

export function readK6ResponseTimeSeries(
  file: string,
  expected: PerformanceInventoryEntry,
  trend: PerformanceTrend,
): PerformanceResponseTimeSeries {
  const definition = PERFORMANCE_SCENARIO_DEFINITIONS[expected.scenario];
  const samples = readSamples(file, definition.scenarioName, trend.count);
  // Output arrival order need not be chronological across virtual users.
  const origin = samples.reduce(
    (earliest, sample) => sample.timeNs < earliest ? sample.timeNs : earliest,
    samples[0].timeNs,
  );
  const maxIntervals = Math.min(
    MAX_RESPONSE_TIME_INTERVALS,
    Math.floor((expected.workload.durationMs + expected.workload.gracefulStopMs) / RESPONSE_TIME_INTERVAL_MS) + 1,
  );
  const intervals: ResponseTimeInterval[] = [];

  for (const sample of samples) {
    const bucket = (sample.timeNs - origin) / INTERVAL_NS;
    if (bucket >= BigInt(maxIntervals)) throw new K6ResponseTimeError('k6 response outside workload window');
    const index = Number(bucket);
    while (intervals.length <= index) {
      const startMs = intervals.length * RESPONSE_TIME_INTERVAL_MS;
      intervals.push({ startMs, endMs: startMs + RESPONSE_TIME_INTERVAL_MS, sampleCount: 0, statistics: null });
    }
    const interval = intervals[index];
    const value = sample.durationMs;
    interval.sampleCount++;
    if (interval.statistics === null) {
      interval.statistics = { averageMs: value, minimumMs: value, maximumMs: value };
    } else {
      const statistics = interval.statistics;
      statistics.averageMs += (value - statistics.averageMs) / interval.sampleCount;
      statistics.minimumMs = Math.min(statistics.minimumMs, value);
      statistics.maximumMs = Math.max(statistics.maximumMs, value);
    }
  }

  const series: PerformanceResponseTimeSeries = {
    metric: 'http_req_duration{phase:workload}',
    unit: 'milliseconds',
    origin: 'first-workload-response',
    intervalMs: RESPONSE_TIME_INTERVAL_MS,
    intervals,
  };
  if (validateResponseTimeSeries(series, trend, expected.workload, '').length) {
    throw new K6ResponseTimeError('k6 response samples disagree with workload summary');
  }
  return series;
}

export type ResponseTimeCapture =
  | { status: 'captured' | 'not-applicable'; result: PerformanceResult }
  | { status: 'unavailable'; result: PerformanceResult; reason: string };

/** Granular capture supplements a previously validated native assessment.
 * On failure keep the assessment but omit the unverified optional series.
 * The orchestrator must report an unavailable series as a capture failure. */
export function captureK6ResponseTimeSeries(
  file: string,
  expected: PerformanceInventoryEntry,
  result: PerformanceResult,
): ResponseTimeCapture {
  if (!result.metrics) return { status: 'not-applicable', result };
  try {
    const responseTimeSeries = readK6ResponseTimeSeries(file, expected, result.metrics.responseTime);
    return {
      status: 'captured',
      result: { ...result, metrics: { ...result.metrics, responseTimeSeries } },
    };
  } catch (error) {
    // No raw diagnostics, parser exceptions or filesystem paths are published.
    const reason = error instanceof K6ResponseTimeError ? error.message : 'Unable to read k6 metric file';
    return { status: 'unavailable', result, reason };
  }
}
