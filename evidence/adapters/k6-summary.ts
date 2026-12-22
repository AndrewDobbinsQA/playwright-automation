import type { PerformanceInventoryEntry } from '../inventory/types';
import type { PerformanceMetrics, PerformanceThresholdMetric } from '../types/performance-result';

type RecordValue = Record<string, unknown>;

function record(input: unknown, label: string): RecordValue {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error(`Invalid k6 summary ${label}`);
  }
  return input as RecordValue;
}

function number(input: unknown, label: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0) {
    throw new Error(`Invalid k6 summary ${label}`);
  }
  return input;
}

function count(input: unknown, label: string): number {
  const value = number(input, label);
  if (!Number.isSafeInteger(value)) throw new Error(`Invalid k6 summary ${label}`);
  return value;
}

function approximately(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(right));
}

function rate(input: unknown, label: string): number {
  const value = number(input, label);
  if (value > 1) throw new Error(`Invalid k6 summary ${label}`);
  return value;
}

interface NativeMetric {
  values: RecordValue;
  thresholds: RecordValue;
}

function metric(metrics: RecordValue, name: PerformanceThresholdMetric, type: string, contains: string): NativeMetric {
  const value = record(metrics[name], name);
  if (value.type !== type || value.contains !== contains) throw new Error(`Unexpected k6 metric type: ${name}`);
  return {
    values: record(value.values, name),
    thresholds: record(value.thresholds ?? {}, name),
  };
}

function readRate(values: RecordValue, label: string) {
  const passes = count(values.passes, label);
  const fails = count(values.fails, label);
  const total = passes + fails;
  if (!Number.isSafeInteger(total)) throw new Error(`Invalid k6 summary ${label}`);
  const actualRate = rate(values.rate, label);
  if (total === 0 || !approximately(actualRate, passes / total)) {
    throw new Error(`Inconsistent k6 rate: ${label}`);
  }
  return { passes, fails, total };
}

export interface ParsedK6Summary {
  metrics?: PerformanceMetrics;
  nativeThresholds: ReadonlyMap<string, boolean>;
  completeChecks: boolean;
}

export function nativeThresholdKey(metric: PerformanceThresholdMetric, expression: string): string {
  return JSON.stringify([metric, expression]);
}

/**
 * Interpret the legacy handleSummary object from the pinned workload.
 * The original full metric keys are essential: never fall back to metrics
 * that include warm-up observations.
 */
export function parseK6Summary(input: unknown, expected: PerformanceInventoryEntry): ParsedK6Summary {
  const root = record(input, 'document');
  const native = record(root.metrics, 'metrics');
  const requestsKey = 'http_reqs{phase:workload}';
  const durationKey = 'http_req_duration{phase:workload}';
  const failedKey = 'http_req_failed{phase:workload}';
  const checksKey = 'checks{phase:workload}';

  const keys = [requestsKey, durationKey, failedKey, checksKey] as const;
  const nativeThresholds = new Map<string, boolean>();

  if (!keys.some(key => native[key] !== undefined)) {
    // A warm-up-only abort contains no workload evidence.
    return { nativeThresholds, completeChecks: false };
  }

  const requests = metric(native, requestsKey, 'counter', 'default');
  const requestCount = count(requests.values.count, 'request count');
  if (requestCount === 0) {
    // A zero-request summary must never be mistaken for completed coverage.
    const trend = native[durationKey] === undefined ? undefined : metric(native, durationKey, 'trend', 'time');
    if (trend && count(trend.values.count, 'trend count') !== 0) {
      throw new Error('Inconsistent zero-request workload');
    }
    for (const key of [failedKey, checksKey] as const) {
      if (native[key] === undefined) continue;
      const values = metric(native, key, 'rate', 'default').values;
      if (count(values.passes, key) !== 0 || count(values.fails, key) !== 0) {
        throw new Error('Inconsistent zero-request workload');
      }
    }
    return { nativeThresholds, completeChecks: false };
  }

  const duration = metric(native, durationKey, 'trend', 'time');
  const failures = metric(native, failedKey, 'rate', 'default');
  const checks = native[checksKey] === undefined ? undefined : metric(native, checksKey, 'rate', 'default');

  const ratePerSecond = number(requests.values.rate, 'requests per second');
  if (ratePerSecond === 0) throw new Error('Inconsistent request rate');
  const trendCount = count(duration.values.count, 'duration observations');
  const failureCounts = readRate(failures.values, 'failed requests');
  if (trendCount !== requestCount || failureCounts.total !== requestCount) {
    throw new Error('Inconsistent workload request observations');
  }

  const group = record(root.root_group, 'root group');
  if (!Array.isArray(group.checks) || !Array.isArray(group.groups) || group.groups.length !== 0) {
    throw new Error('Unexpected k6 response check hierarchy');
  }

  // The current scenarios perform all response checks at the root and only
  // during the workload phase. Reconcile named check counts with the tagged
  // workload aggregate so any out-of-phase checks cannot be counted as workload.
  const checkNames = new Set<string>();
  const actualChecks = group.checks.map((raw: unknown) => {
    const check = record(raw, 'response check');
    if (typeof check.name !== 'string' || !expected.checks.includes(check.name) || checkNames.has(check.name)) {
      throw new Error('Unexpected or duplicate k6 response check');
    }
    checkNames.add(check.name);
    return {
      name: check.name,
      passedCount: count(check.passes, 'passed checks'),
      failedCount: count(check.fails, 'failed checks'),
    };
  });
  const passed = actualChecks.reduce((sum, check) => sum + check.passedCount, 0);
  const failed = actualChecks.reduce((sum, check) => sum + check.failedCount, 0);
  if (!Number.isSafeInteger(passed + failed) ||
      actualChecks.some(check => check.passedCount + check.failedCount > requestCount)) {
    throw new Error('Inconsistent k6 response check counts');
  }

  if (checks && passed + failed > 0) {
    const aggregate = readRate(checks.values, 'workload checks');
    if (aggregate.passes !== passed || aggregate.fails !== failed) {
      throw new Error('Named checks differ from workload-tagged aggregate');
    }
  } else if (passed + failed > 0 ||
      (checks && (count(checks.values.passes, 'workload checks') !== 0 ||
        count(checks.values.fails, 'workload checks') !== 0))) {
    throw new Error('Missing or inconsistent workload check aggregate');
  }

  const metrics: PerformanceMetrics = {
    phase: 'workload',
    responseTime: {
      count: trendCount,
      averageMs: number(duration.values.avg, 'average duration'),
      minimumMs: number(duration.values.min, 'minimum duration'),
      medianMs: number(duration.values.med, 'median duration'),
      maximumMs: number(duration.values.max, 'maximum duration'),
      p90Ms: number(duration.values['p(90)'], 'p90 duration'),
      p95Ms: number(duration.values['p(95)'], 'p95 duration'),
      p99Ms: number(duration.values['p(99)'], 'p99 duration'),
    },
    requests: {
      count: requestCount,
      // For the native http_req_failed rate metric, a true observation is
      // a failed HTTP request (reported by k6 as a rate-metric "pass").
      failedCount: failureCounts.passes,
      ratePerSecond,
    },
    checks: expected.checks.flatMap(name => {
      const check = actualChecks.find(item => item.name === name);
      return check ? [check] : [];
    }),
  };

  const expectedKeys = new Set(expected.thresholds.map(definition =>
    nativeThresholdKey(definition.metric, definition.expression),
  ));
  const tagged: [PerformanceThresholdMetric, NativeMetric | undefined][] = [
    [requestsKey, requests], [durationKey, duration], [failedKey, failures], [checksKey, checks],
  ];
  for (const [name, observation] of tagged) {
    if (!observation) continue;
    for (const [expression, raw] of Object.entries(observation.thresholds)) {
      const key = nativeThresholdKey(name, expression);
      const threshold = record(raw, 'threshold');
      if (!expectedKeys.has(key) || typeof threshold.ok !== 'boolean') {
        throw new Error('Unexpected k6 native threshold');
      }
      nativeThresholds.set(key, threshold.ok);
    }
  }

  return {
    metrics,
    nativeThresholds,
    completeChecks: actualChecks.length === expected.checks.length &&
      actualChecks.every(check => check.passedCount + check.failedCount === requestCount),
  };
}
