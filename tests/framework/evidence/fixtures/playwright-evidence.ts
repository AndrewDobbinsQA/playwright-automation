
import type { PlaywrightExecutionEvidence } from
  '../../../../evidence/types/execution-evidence';

export function createPlaywrightEvidence(): PlaywrightExecutionEvidence {
  return {
    schemaVersion: 1,
    executionId: 'fixture-playwright-execution',
    source: 'playwright',
    provenance: {
      origin: 'local',
      framework: {
        commitSha: 'a'.repeat(40),
        workingTreeState: 'clean',
      },
      application: {
        commitSha: 'b'.repeat(40),
        workingTreeState: 'clean',
      },
    },
    scope: {
      source: 'playwright',
      mode: 'targeted',
      projects: ['chromium'],
      testIds: ['fixture-homepage-loads'],
    },
    startedAt: '2026-12-21T18:00:00Z',
    finishedAt: '2026-12-21T18:02:00Z',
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
            source: 'playwright',
            project: 'chromium',
            testId: 'fixture-homepage-loads',
            titlePath: ['homepage loads successfully'],
            file: 'tests/ui/homepage.spec.ts',
            outcome: 'passed',
            attempts: [
              {
                retry: 0,
                status: 'passed',
                durationMs: 1250,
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
