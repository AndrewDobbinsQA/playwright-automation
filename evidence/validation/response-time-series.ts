import {
  MAX_RESPONSE_TIME_INTERVALS,
  RESPONSE_TIME_INTERVAL_MS,
  type PerformanceResponseTimeSeries,
  type PerformanceTrend,
  type PerformanceWorkload,
} from '../types/performance-result';
import type { SemanticValidationError } from './semantic-errors';

function approximately(actual: number, expected: number): boolean {
  return Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
}

/** Validate the structurally checked series against its own workload summary
 * and the independently selected workload definition. Never infer intervals
 * from aggregate metrics, or make threshold decisions from interval means.
 */
export function validateResponseTimeSeries(
  series: PerformanceResponseTimeSeries,
  trend: PerformanceTrend,
  workload: PerformanceWorkload,
  path: string,
): SemanticValidationError[] {
  const errors: SemanticValidationError[] = [];
  const reject = (relativePath: string, message: string) => errors.push({
    code: 'PERFORMANCE_RESPONSE_TIME_SERIES_INCONSISTENCY',
    instancePath: `${path}${relativePath}`,
    message,
  });

  const { intervals } = series;
  const nominalEndMs = workload.durationMs + workload.gracefulStopMs;
  // Permit the full half-open bucket containing the configured end boundary.
  // The first observed response, not the start of setup, is the time origin.
  const maxIntervals = Math.min(
    MAX_RESPONSE_TIME_INTERVALS,
    Math.floor(nominalEndMs / RESPONSE_TIME_INTERVAL_MS) + 1,
  );
  if (!Number.isSafeInteger(nominalEndMs) || intervals.length === 0 ||
      intervals.length > maxIntervals) {
    reject('/intervals', 'Response-time intervals exceed the bounded workload observation window.');
    return errors;
  }

  if (intervals[0].sampleCount === 0 || intervals[intervals.length - 1].sampleCount === 0) {
    reject('/intervals', 'The observed interval range must start and end with recorded responses.');
  }

  let count = 0;
  let minimum = Infinity;
  let maximum = -Infinity;
  let average = 0;

  intervals.forEach((interval, index) => {
    const location = `/intervals/${index}`;
    const start = index * RESPONSE_TIME_INTERVAL_MS;
    if (interval.startMs !== start || interval.endMs !== start + RESPONSE_TIME_INTERVAL_MS) {
      reject(location, 'Intervals must be contiguous, ordered five-second windows starting at zero.');
    }

    const { sampleCount, statistics } = interval;
    if (!Number.isSafeInteger(sampleCount) || sampleCount < 0 ||
        !Number.isSafeInteger(count + sampleCount)) {
      reject(`${location}/sampleCount`, 'Interval response counts must remain non-negative safe integers.');
      return;
    }
    if (sampleCount === 0) {
      if (statistics !== null) reject(`${location}/statistics`, 'An empty interval cannot contain measured statistics.');
      return;
    }
    if (statistics === null) {
      reject(`${location}/statistics`, 'A populated interval requires measured statistics.');
      return;
    }

    const { averageMs, minimumMs, maximumMs } = statistics;
    if ([averageMs, minimumMs, maximumMs].some(value => !Number.isFinite(value) || value < 0) ||
        minimumMs > maximumMs ||
        (averageMs < minimumMs && !approximately(averageMs, minimumMs)) ||
        (averageMs > maximumMs && !approximately(averageMs, maximumMs))) {
      reject(`${location}/statistics`, 'Interval statistics must be finite, non-negative and ordered.');
      return;
    }

    // Both extrema must have been observed amongst the declared samples.
    // Weighted bounds also cover one-sample and two-sample intervals.
    const minimumPossibleMean = minimumMs * (1 - 1 / sampleCount) + maximumMs / sampleCount;
    const maximumPossibleMean = maximumMs * (1 - 1 / sampleCount) + minimumMs / sampleCount;
    if ((averageMs < minimumPossibleMean && !approximately(averageMs, minimumPossibleMean)) ||
        (averageMs > maximumPossibleMean && !approximately(averageMs, maximumPossibleMean))) {
      reject(`${location}/statistics`, 'Mean and extrema must be possible for the declared response count.');
      return;
    }

    count += sampleCount;
    minimum = Math.min(minimum, minimumMs);
    maximum = Math.max(maximum, maximumMs);
    // Divide before multiplying to avoid an unnecessary large intermediate.
    average += (averageMs - average) * (sampleCount / count);
  });

  if (errors.length) return errors;
  if (count !== trend.count) {
    reject('/intervals', 'Interval sample counts must reconcile with the recorded workload response count.');
  }
  if (!approximately(average, trend.averageMs) ||
      !approximately(minimum, trend.minimumMs) ||
      !approximately(maximum, trend.maximumMs)) {
    reject('/intervals', 'Weighted mean and extrema must reconcile with the recorded workload response-time summary.');
  }
  return errors;
}
