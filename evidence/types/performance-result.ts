import type { ExecutionStatus } from './common';
import type { PerformanceScenario } from './scope';

export const PERFORMANCE_OUTCOMES = [
  'passed',
  'failed',
  'not-assessed',
] as const;

export type PerformanceOutcome =
  (typeof PERFORMANCE_OUTCOMES)[number];

export interface PerformanceWorkload {
  executor: 'constant-vus';
  virtualUsers: number;
  durationMs: number;
  gracefulStopMs: number;
  thinkTimeMs: number;
}

export interface PerformanceTrend {
  count: number;
  averageMs: number;
  minimumMs: number;
  medianMs: number;
  maximumMs: number;
  p90Ms: number;
  p95Ms: number;
  p99Ms: number;
}

export interface PerformanceRequestMetrics {
  count: number;
  failedCount: number;
  ratePerSecond: number;
}

export interface PerformanceCheckResult {
  name: string;
  passedCount: number;
  failedCount: number;
}

export interface PerformanceMetrics {
  phase: 'workload';
  responseTime: PerformanceTrend;
  requests: PerformanceRequestMetrics;
  checks: PerformanceCheckResult[];
}

export const PERFORMANCE_THRESHOLD_METRICS = [
  'http_req_duration{phase:workload}',
  'http_req_failed{phase:workload}',
  'checks{phase:workload}',
  'http_reqs{phase:workload}',
] as const;

export type PerformanceThresholdMetric =
  (typeof PERFORMANCE_THRESHOLD_METRICS)[number];

export const PERFORMANCE_THRESHOLD_UNITS = [
  'milliseconds',
  'ratio',
  'count',
] as const;

export type PerformanceThresholdUnit =
  (typeof PERFORMANCE_THRESHOLD_UNITS)[number];

interface BasePerformanceThreshold {
  metric: PerformanceThresholdMetric;
  expression: string;
  unit: PerformanceThresholdUnit;
}

export type PerformanceThresholdResult =
  BasePerformanceThreshold &
    (
      | {
          outcome: 'passed' | 'failed';
          actualValue: number;
        }
      | {
          outcome: 'not-assessed';
          actualValue?: number;
        }
    );

interface BasePerformanceResult {
  kind: 'performance';
  source: 'k6';
  scenario: PerformanceScenario;
  file: string;
  workload: PerformanceWorkload;
  thresholds: PerformanceThresholdResult[];
}

export interface AssessedPerformanceResult
  extends BasePerformanceResult {
  executionStatus: 'completed';
  outcome: 'passed' | 'failed';
  metrics: PerformanceMetrics;
  thresholds: [PerformanceThresholdResult, ...PerformanceThresholdResult[]];
}

export interface UnassessedCompletedPerformanceResult
  extends BasePerformanceResult {
  executionStatus: 'completed';
  outcome: 'not-assessed';
  metrics?: PerformanceMetrics;
}

export type CompletedPerformanceResult =
  | AssessedPerformanceResult
  | UnassessedCompletedPerformanceResult;

export interface IncompletePerformanceResult
  extends BasePerformanceResult {
  executionStatus: Exclude<ExecutionStatus, 'completed'>;
  outcome: 'not-assessed';
  metrics?: PerformanceMetrics;
}

export type PerformanceResult =
  | CompletedPerformanceResult
  | IncompletePerformanceResult;
