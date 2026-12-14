import { defineConfig } from '@playwright/test';
import 'dotenv/config';

export default defineConfig({
  // Test discovery and execution
  testDir: './tests',
  testMatch: [
    '**/ui/**/*.spec.ts',
    '**/combined/**/*.spec.ts',
  ],
  fullyParallel: false,

  // Controlled cloud execution
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,

  // Reporting
  reporter: [
    ['list'],
    ['html', {
      outputFolder: 'playwright-report-browserstack',
      open: 'never',
    }],
    ['./reporters/expected-failure.reporter.ts'],
  ],
  outputDir: 'test-results-browserstack',

  // Shared test configuration
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:4200',
    testIdAttribute: 'data-test',
  },
});
