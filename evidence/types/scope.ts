
export const PLAYWRIGHT_PROJECTS = [
  'chromium',
  'firefox',
  'webkit',
  'api',
  'database',
  'combined-chromium',
  'combined-firefox',
  'combined-webkit',
] as const;

export type PlaywrightProject =
  (typeof PLAYWRIGHT_PROJECTS)[number];

export const BROWSERSTACK_PROJECTS = [
  'browserstack-chrome-windows',
  'browserstack-edge-windows',
  'browserstack-firefox-windows',
] as const;

export type BrowserStackProject =
  (typeof BROWSERSTACK_PROJECTS)[number];

export const BROWSERSTACK_SCENARIOS = [
  'homepage',
  'customer-profile-persistence',
  'customer-profile-integrity',
] as const;

export type BrowserStackScenario =
  (typeof BROWSERSTACK_SCENARIOS)[number];

export const PERFORMANCE_SCENARIOS = [
  'catalogue-browsing',
  'product-details',
] as const;

export type PerformanceScenario =
  (typeof PERFORMANCE_SCENARIOS)[number];

export interface FullPlaywrightScope {
  source: 'playwright';
  mode: 'full';
}

export interface TargetedPlaywrightScope {
  source: 'playwright';
  mode: 'targeted';
  projects: PlaywrightProject[];
  testIds?: string[];
}

export interface BrowserStackScope {
  source: 'browserstack';
  mode: 'targeted';
  project: BrowserStackProject;
  scenario: BrowserStackScenario;
}

export interface FullPerformanceScope {
  source: 'k6';
  mode: 'full';
}

export interface TargetedPerformanceScope {
  source: 'k6';
  mode: 'targeted';
  scenarios: PerformanceScenario[];
}

export type ExecutionScope =
  | FullPlaywrightScope
  | TargetedPlaywrightScope
  | BrowserStackScope
  | FullPerformanceScope
  | TargetedPerformanceScope;
