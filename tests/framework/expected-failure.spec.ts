import { spawnSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

interface ProbeScenario {
  title: string;
  expectedExitCode: number;
  expectedDiagnostic?: string;
  expectedNativeFailure?: string;
}

const scenarios: ProbeScenario[] = [
  {
    title: 'should accept an identified expected failure',
    expectedExitCode: 0,
  },
  {
    title: 'should reject an expected failure with an additional teardown error',
    expectedExitCode: 1,
    expectedDiagnostic:
      'Expected exactly one error but received 2',
  },
  {
    title: 'should reject an unrelated exception within the expected-failure callback',
    expectedExitCode: 1,
    expectedDiagnostic:
      'Missing or ambiguous expected-failure signature',
  },
  {
    title: 'should reject an unprotected native expected failure',
    expectedExitCode: 1,
    expectedDiagnostic:
      'Missing or ambiguous expected-failure signature',
  },
  {
    title: 'should reject an unexpected pass',
    expectedExitCode: 1,
    expectedDiagnostic:
      'Expected failure passed unexpectedly',
  },
  {
    title: 'should accept a resolved application defect',
    expectedExitCode: 0,
  },
  {
    title: 'should accept an ordinary successful test',
    expectedExitCode: 0,
  },
  {
    title: 'should retain safeguard violations across retries',
    expectedExitCode: 1,
    expectedDiagnostic:
      'Expected failure passed unexpectedly',
  },
  {
    title: 'should reject a mismatched expected-failure signature',
    expectedExitCode: 1,
    expectedDiagnostic:
        'Actual error does not match the intended failure',
    },
    {
    title: 'should reject an unrelated assertion before the expected failure',
    expectedExitCode: 1,
    expectedNativeFailure: 'Unrelated assertion failure',
    },
];

for (const scenario of scenarios) {
  test(scenario.title, async ({}, testInfo) => {
    const result = spawnSync(
      process.execPath,
      [
        require.resolve('@playwright/test/cli'),
        'test',
        '--config=playwright.framework-probe.config.ts',
        '--grep',
        `${scenario.title}$`,
      ],
      {
        encoding: 'utf8',
        timeout: 20_000,
      },
    );

    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;

    const diagnosticOutput = output.replace(
      '[Expected Failure Safeguard] Reporter active.',
      '',
    );

    await testInfo.attach('probe-output', {
      body: output,
      contentType: 'text/plain',
    });

    expect(result.error, output).toBeUndefined();
    expect(result.signal, output).toBeNull();
    expect(result.status, output).toBe(
      scenario.expectedExitCode,
    );

    expect(output).toContain(
      '[Expected Failure Safeguard] Reporter active.',
    );

    if (scenario.expectedDiagnostic) {
      expect(output).toContain(
        '[Expected Failure Safeguard]',
      );
      expect(output).toContain(
        scenario.expectedDiagnostic,
      );
      expect(output).toContain('1 violation(s) detected.');
    } else if (scenario.expectedNativeFailure) {
      expect(diagnosticOutput).not.toContain(
        '[Expected Failure Safeguard]',
      );
      expect(output).toContain(scenario.expectedNativeFailure);
      expect(output).toContain('1 failed');
    } else {
      expect(diagnosticOutput).not.toContain(
        '[Expected Failure Safeguard]',
      );
      expect(output).toContain('1 passed');
    }

    if (
      scenario.title ===
      'should retain safeguard violations across retries'
    ) {
      expect(output).toContain('1 flaky');
      expect(output).toContain('(attempt 1)');
    }
  });
}
