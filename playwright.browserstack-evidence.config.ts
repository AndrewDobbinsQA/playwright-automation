import { defineConfig } from '@playwright/test';

import baseConfig from './playwright.browserstack.config';

export default defineConfig({
  ...baseConfig,
  forbidOnly: true,
  reporter: [
    ['list'],
    ['html', {
      outputFolder: 'playwright-report-browserstack-evidence',
      open: 'never',
    }],
    ['./reporters/expected-failure.reporter.ts'],
    ['./reporters/execution-evidence.reporter.ts', { source: 'browserstack' }],
  ],
  outputDir: 'test-results-browserstack-evidence',
});
