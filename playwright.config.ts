import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

export default defineConfig({
  // Test discovery and execution
  testDir: './tests',
  fullyParallel: true,

  // CI configuration
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,

  // Reporting
  reporter: [
    ['list'],
    ['html'],
    ['./reporters/expected-failure.reporter.ts'],
  ],

  // Shared test configuration
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:4200',
    testIdAttribute: 'data-test',
    trace: 'on-first-retry',
  },

  projects: [
    // Standalone UI testing
    {
      name: 'chromium',
      testMatch: '**/ui/**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'firefox',
      testMatch: '**/ui/**/*.spec.ts',
      use: {
        ...devices['Desktop Firefox'],
      },
    },
    {
      name: 'webkit',
      testMatch: '**/ui/**/*.spec.ts',
      use: {
        ...devices['Desktop Safari'],
      },
    },

    // Standalone API testing
    {
      name: 'api',
      testMatch: '**/api/**/*.spec.ts',
    },

    // Standalone database testing
    {
      name: 'database',
      testMatch: '**/database/**/*.spec.ts',
    },

    // Combined UI and API testing
    {
      name: 'combined-chromium',
      testMatch: '**/combined/**/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'combined-firefox',
      testMatch: '**/combined/**/*.spec.ts',
      use: {
        ...devices['Desktop Firefox'],
      },
    },
    {
      name: 'combined-webkit',
      testMatch: '**/combined/**/*.spec.ts',
      use: {
        ...devices['Desktop Safari'],
      },
    },
  ],
});
