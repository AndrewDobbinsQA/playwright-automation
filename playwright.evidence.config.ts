import { defineConfig } from '@playwright/test';

import baseConfig from './playwright.config';

export default defineConfig({
  ...baseConfig,
  forbidOnly: true,
  reporter: [
    ['list'],
    ['html', {
      outputFolder: 'playwright-report-evidence',
      open: 'never',
    }],
    ['./reporters/expected-failure.reporter.ts'],
    ['./reporters/execution-evidence.reporter.ts'],
  ],
  outputDir: 'test-results-evidence',
});
