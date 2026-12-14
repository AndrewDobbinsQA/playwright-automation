import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/framework/probes',
  testMatch: '**/*.probe.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [
    ['list'],
    ['./reporters/expected-failure.reporter.ts'],
  ],
  outputDir: 'test-results-framework-probes',
});
