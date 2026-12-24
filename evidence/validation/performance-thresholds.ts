import type { ExpectedPerformanceThreshold } from '../inventory/types';
import type { PerformanceMetrics } from '../types/performance-result';

type Operator = '<' | '<=' | '>' | '>=' | '==';

interface ThresholdDefinition {
  operator: Operator;
  limit: number;
  read: (metrics: PerformanceMetrics) => number | undefined;
}

export type PerformanceThresholdEvaluation =
  | { supported: false }
  | {
      supported: true;
      assessment?: {
        actualValue: number;
        outcome: 'passed' | 'failed';
      };
    };

const trendReaders = {
  avg: (metrics: PerformanceMetrics) => metrics.responseTime.averageMs,
  min: (metrics: PerformanceMetrics) => metrics.responseTime.minimumMs,
  med: (metrics: PerformanceMetrics) => metrics.responseTime.medianMs,
  max: (metrics: PerformanceMetrics) => metrics.responseTime.maximumMs,
  'p(90)': (metrics: PerformanceMetrics) => metrics.responseTime.p90Ms,
  'p(95)': (metrics: PerformanceMetrics) => metrics.responseTime.p95Ms,
  'p(99)': (metrics: PerformanceMetrics) => metrics.responseTime.p99Ms,
};

function parseThreshold(
  definition: ExpectedPerformanceThreshold,
): ThresholdDefinition | undefined {
  // Support only explicitly modelled statistics and comparisons. No evaluation
  // of arbitrary code or unrecognised expressions is performed.
  const match = /^(avg|min|med|max|p\((?:90|95|99)\)|rate|count)(<=|>=|==|<|>)(\d+(?:\.\d+)?)$/
    .exec(definition.expression);

  if (!match || match[0] !== definition.expression) return undefined;

  const [, statistic, comparison, value] = match;
  const operator = comparison as Operator;
  const limit = Number(value);

  if (!Number.isFinite(limit)) return undefined;

  switch (definition.metric) {
    case 'http_req_duration{phase:workload}': {
      if (definition.unit !== 'milliseconds') return undefined;
      const key = Object.keys(trendReaders).find(name => name === statistic) as
        keyof typeof trendReaders | undefined;
      if (!key) return undefined;
      return { operator, limit, read: trendReaders[key] };
    }

    case 'http_req_failed{phase:workload}':
      if (definition.unit !== 'ratio' || statistic !== 'rate' || limit > 1) return undefined;
      return {
        operator, limit,
        read: metrics => metrics.requests.count > 0
          ? metrics.requests.failedCount / metrics.requests.count
          : undefined,
      };

    case 'checks{phase:workload}':
      if (definition.unit !== 'ratio' || statistic !== 'rate' || limit > 1) return undefined;
      return {
        operator, limit,
        read: metrics => {
          const passed = metrics.checks.reduce((total, check) => total + check.passedCount, 0);
          const failed = metrics.checks.reduce((total, check) => total + check.failedCount, 0);
          return passed + failed > 0 ? passed / (passed + failed) : undefined;
        },
      };

    case 'http_reqs{phase:workload}':
      if (definition.unit !== 'count' || statistic !== 'count' || !Number.isSafeInteger(limit)) {
        return undefined;
      }
      return { operator, limit, read: metrics => metrics.requests.count };
  }
}

function compare(actual: number, operator: Operator, limit: number): boolean {
  switch (operator) {
    case '<': return actual < limit;
    case '<=': return actual <= limit;
    case '>': return actual > limit;
    case '>=': return actual >= limit;
    case '==': return actual === limit;
  }
}

/**
 * Recomputes the value and assessment of a supported threshold from the
 * recorded workload metrics. The caller decides whether the workload was
 * sufficiently complete for a definitive assessment.
 */
export function evaluatePerformanceThreshold(
  definition: ExpectedPerformanceThreshold,
  metrics?: PerformanceMetrics,
): PerformanceThresholdEvaluation {
  const parsed = parseThreshold(definition);

  if (!parsed) return { supported: false };
  if (!metrics) return { supported: true };

  const actualValue = parsed.read(metrics);

  if (actualValue === undefined || !Number.isFinite(actualValue)) {
    return { supported: true };
  }

  return {
    supported: true,
    assessment: {
      actualValue,
      outcome: compare(actualValue, parsed.operator, parsed.limit) ? 'passed' : 'failed',
    },
  };
}
