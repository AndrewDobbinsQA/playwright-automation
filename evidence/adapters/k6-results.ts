import type { ExecutionStatus } from '../types/common';
import type { PerformanceInventoryEntry } from '../inventory/types';
import type { PerformanceResult, PerformanceThresholdResult } from '../types/performance-result';
import { evaluatePerformanceThreshold } from '../validation/performance-thresholds';
import { validatePerformanceResult } from '../validation/performance-outcomes';
import { nativeThresholdKey, parseK6Summary } from './k6-summary';

export interface K6ProcessResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  started: boolean;
  interrupted: boolean;
}

export function classifyK6Execution(process: K6ProcessResult): ExecutionStatus {
  if (!process.started) return 'failed-to-start';
  if (process.interrupted || process.signal || process.exitCode === 105) return 'interrupted';
  // Invalid configuration prevents the configured workload from starting.
  if (process.exitCode === 104) return 'failed-to-start';
  // Ordinary completion and native threshold failure both complete the workload.
  return process.exitCode === 0 || process.exitCode === 99 ? 'completed' : 'interrupted';
}

export function createK6PerformanceResult(
  expected: PerformanceInventoryEntry,
  process: K6ProcessResult,
  summary?: unknown,
): PerformanceResult {
  const executionStatus = classifyK6Execution(process);
  const parsed = summary === undefined ? undefined : parseK6Summary(summary, expected);
  if (executionStatus === 'failed-to-start' && parsed?.metrics) {
    throw new Error('A failed-to-start workload cannot contain workload observations');
  }

  const assessed = executionStatus === 'completed' && parsed?.metrics !== undefined && parsed.completeChecks;
  const thresholds: PerformanceThresholdResult[] = expected.thresholds.map(definition => {
    const evaluation = evaluatePerformanceThreshold(definition, parsed?.metrics);
    if (!evaluation.supported) throw new Error('Unsupported performance threshold');

    if (!assessed || !parsed) return { ...definition, outcome: 'not-assessed' };
    if (!evaluation.assessment) throw new Error('Missing threshold assessment');

    const { actualValue, outcome } = evaluation.assessment;
    const native = parsed.nativeThresholds.get(nativeThresholdKey(definition.metric, definition.expression));
    if (native === undefined || native !== (outcome === 'passed')) {
      throw new Error('Native threshold assessment disagrees with workload metrics');
    }
    return { ...definition, actualValue, outcome };
  });

  const base = {
    kind: 'performance' as const,
    source: 'k6' as const,
    scenario: expected.scenario,
    file: expected.file,
    workload: { ...expected.workload },
    thresholds,
    ...(parsed?.metrics === undefined ? {} : { metrics: parsed.metrics }),
  };

  let result: PerformanceResult;
  if (executionStatus === 'completed' && assessed && parsed?.metrics) {
    const [first, ...remaining] = thresholds;
    if (!first) throw new Error('Missing assessed performance thresholds');
    const outcome = thresholds.some(threshold => threshold.outcome === 'failed') ? 'failed' : 'passed';
    if ((process.exitCode === 0 && outcome === 'failed') ||
        (process.exitCode === 99 && outcome === 'passed')) {
      throw new Error('k6 exit status disagrees with the threshold assessments');
    }
    result = {
      ...base,
      executionStatus,
      outcome,
      metrics: parsed.metrics,
      thresholds: [first, ...remaining],
    };
  } else {
    result = { ...base, executionStatus, outcome: 'not-assessed' };
  }

  if (validatePerformanceResult(result, expected, '').length) {
    throw new Error('Inconsistent normalised performance result');
  }
  return result;
}

export function classifyPerformanceExecution(
  results: readonly PerformanceResult[],
  expectedCount: number,
): ExecutionStatus {
  if (results.length === expectedCount &&
      results.every(result => result.executionStatus === 'completed')) return 'completed';
  if (results.length > 0 && results.every(result => result.executionStatus === 'failed-to-start')) {
    return 'failed-to-start';
  }
  return 'interrupted';
}
