
import type { PerformanceExecutionEvidence } from
  '../../../../evidence/types/execution-evidence';

export function createPerformanceEvidence(): PerformanceExecutionEvidence {
  return {
    schemaVersion: 1,
    executionId: 'fixture-performance-execution',
    source: 'k6',
    provenance: {
      origin: 'github-actions',
      framework: {
        commitSha: 'a'.repeat(40),
        workingTreeState: 'clean',
      },
      application: {
        commitSha: 'b'.repeat(40),
        workingTreeState: 'clean',
      },
      workflow: 'Performance',
      runId: '123456790',
      runAttempt: 1,
      ref: 'refs/heads/main',
      eventName: 'workflow_dispatch',
    },
    scope: {
      source: 'k6',
      mode: 'targeted',
      scenarios: ['catalogue-browsing'],
    },
    startedAt: '2026-12-21T18:00:00Z',
    finishedAt: '2026-12-21T18:01:15Z',
    executionStatus: 'completed',
    completeness: 'complete',
    capabilities: [
      {
        kind: 'performance',
        capabilityId: 'api-performance',
        completeness: 'complete',
        results: [
          {
            kind: 'performance',
            source: 'k6',
            scenario: 'catalogue-browsing',
            file: 'performance/tests/api/catalogue-browsing.ts',
            workload: {
              executor: 'constant-vus',
              virtualUsers: 10,
              durationMs: 60000,
              gracefulStopMs: 5000,
              thinkTimeMs: 1000,
            },
            executionStatus: 'completed',
            outcome: 'passed',
            metrics: {
              phase: 'workload',
              responseTime: {
                count: 590,
                averageMs: 25,
                minimumMs: 10,
                medianMs: 23,
                maximumMs: 87.48,
                p90Ms: 32,
                p95Ms: 37.56,
                p99Ms: 70.84,
              },
              requests: {
                count: 590,
                failedCount: 0,
                ratePerSecond: 590 / 60,
              },
              checks: [
                {
                  name: 'status is 200',
                  passedCount: 590,
                  failedCount: 0,
                },
                {
                  name: 'response contains valid JSON',
                  passedCount: 590,
                  failedCount: 0,
                },
                {
                  name: 'current page is 1',
                  passedCount: 590,
                  failedCount: 0,
                },
                {
                  name: 'product catalogue is non-empty',
                  passedCount: 590,
                  failedCount: 0,
                },
                {
                  name: 'products contain essential attributes',
                  passedCount: 590,
                  failedCount: 0,
                },
              ],
            },
            thresholds: [
              {
                metric: 'http_req_duration{phase:workload}',
                expression: 'p(95)<100',
                unit: 'milliseconds',
                outcome: 'passed',
                actualValue: 37.56,
              },
              {
                metric: 'http_req_duration{phase:workload}',
                expression: 'p(99)<200',
                unit: 'milliseconds',
                outcome: 'passed',
                actualValue: 70.84,
              },
              {
                metric: 'http_req_failed{phase:workload}',
                expression: 'rate==0',
                unit: 'ratio',
                outcome: 'passed',
                actualValue: 0,
              },
              {
                metric: 'checks{phase:workload}',
                expression: 'rate==1',
                unit: 'ratio',
                outcome: 'passed',
                actualValue: 1,
              },
              {
                metric: 'http_reqs{phase:workload}',
                expression: 'count>=500',
                unit: 'count',
                outcome: 'passed',
                actualValue: 590,
              },
            ],
          },
        ],
      },
    ],
  };
}
