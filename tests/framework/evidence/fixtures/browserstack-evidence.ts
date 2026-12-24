
import type { BrowserStackExecutionEvidence } from
  '../../../../evidence/types/execution-evidence';

export function createBrowserStackEvidence(): BrowserStackExecutionEvidence {
  return {
    schemaVersion: 1,
    executionId: 'fixture-browserstack-execution',
    source: 'browserstack',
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
      workflow: 'BrowserStack',
      runId: '123456789',
      runAttempt: 1,
      ref: 'refs/heads/main',
      eventName: 'workflow_dispatch',
    },
    scope: {
      source: 'browserstack',
      mode: 'targeted',
      project: 'browserstack-chrome-windows',
      scenario: 'homepage',
    },
    startedAt: '2026-12-21T18:00:00Z',
    finishedAt: '2026-12-21T18:02:15Z',
    executionStatus: 'completed',
    completeness: 'complete',
    capabilities: [
      {
        kind: 'functional',
        capabilityId: 'standalone-ui',
        completeness: 'complete',
        results: [
          {
            kind: 'functional',
            source: 'browserstack',
            project: 'browserstack-chrome-windows',
            testId: 'fixture-homepage-loads',
            titlePath: ['homepage loads successfully'],
            file: 'tests/ui/homepage.spec.ts',
            outcome: 'passed',
            attempts: [
              {
                retry: 0,
                status: 'passed',
                durationMs: 1842,
                expectedStatus: 'passed',
                expectedFailure: {
                  status: 'not-applicable',
                },
              },
            ],
          },
        ],
      },
    ],
  };
}
