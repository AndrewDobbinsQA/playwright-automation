import {
  listFunctionalSelections, SELF_SERVICE_BROWSERSTACK_BROWSERS,
  SELF_SERVICE_BROWSERSTACK_SCENARIOS, type SelfServiceRequest,
} from './execution-contract';

export interface ConsoleOption {
  id: string;
  label: string;
  scope: string;
  request: SelfServiceRequest;
  browser?: string;
  scenario?: string;
}

export interface ConsoleCategory {
  id: string;
  label: string;
  description: string;
  options: ConsoleOption[];
}

const browserLabels = {
  chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit',
  chrome: 'Chrome', edge: 'Edge',
};
const scenarioLabels = {
  homepage: 'Homepage',
  'customer-profile-persistence': 'Customer profile persistence',
  'customer-profile-integrity': 'Customer profile integrity',
};

const functionalCategories = [
  { id: 'standalone-ui', label: 'Standalone UI', description: 'Validate browser-based user journeys.' },
  { id: 'standalone-api', label: 'Standalone API', description: 'Validate API behaviour and responses directly.' },
  { id: 'standalone-database', label: 'Standalone database', description: 'Validate database behaviour directly.' },
  { id: 'combined-ui-api', label: 'Combined UI/API', description: 'Validate user journeys alongside API behaviour.' },
  { id: 'combined-ui-api-database', label: 'Combined UI/API/database', description: 'Validate user journeys, API responses and persisted data together.' },
] as const;

/** The server catalogue derives every selectable request from the allowlist.
 * Scope describes the configured selection, not an asserted count or outcome. */
export function buildConsoleCatalogue(): ConsoleCategory[] {
  const functional = listFunctionalSelections();
  return [
    {
      id: 'full-regression', label: 'Full regression',
      description: 'Run the complete configured functional suite and both API performance workloads.',
      options: [{
        id: 'full-regression', label: 'Full regression',
        scope: 'All configured functional executions and both API performance workloads. Cloud browser execution is separate.',
        request: { requestVersion: 1, kind: 'full-regression' },
      }],
    },
    ...functionalCategories.map(category => ({
      ...category,
      options: functional.filter(selection => selection.capabilityId === category.id).map(selection => {
        const browser = selection.projects[0].replace('combined-', '');
        const label = selection.projects.length === 3 ? 'All configured browsers' :
          browser === 'api' || browser === 'database' ? 'Full suite' :
          browserLabels[browser as keyof typeof browserLabels];
        return {
          id: selection.selection, label,
          scope: selection.projects.length === 3 ? 'All configured tests in this capability across Chromium, Firefox and WebKit.' :
            browser === 'api' || browser === 'database' ? 'All configured tests in this capability.' :
              `All configured tests in this capability on ${label}.`,
          request: { requestVersion: 1 as const, kind: 'functional' as const, selection: selection.selection },
        };
      }),
    })),
    {
      id: 'api-performance', label: 'API performance',
      description: 'Measure API response times, throughput and threshold outcomes.',
      options: [{
        id: 'performance', label: 'Both workloads',
        scope: 'Catalogue browsing and product details using their configured workload settings.',
        request: { requestVersion: 1, kind: 'performance' },
      }],
    },
    {
      id: 'browserstack', label: 'Cloud browser execution',
      description: 'Run a supported user journey on a Windows browser through BrowserStack.',
      options: SELF_SERVICE_BROWSERSTACK_BROWSERS.flatMap(browser =>
        SELF_SERVICE_BROWSERSTACK_SCENARIOS.map(scenario => ({
          id: `${browser}-${scenario}`,
          label: `${browserLabels[browser]} · ${scenarioLabels[scenario]}`,
          browser: browserLabels[browser], scenario: scenarioLabels[scenario],
          scope: `${scenarioLabels[scenario]} on ${browserLabels[browser]} for Windows via BrowserStack.`,
          request: { requestVersion: 1 as const, kind: 'browserstack' as const, browser, scenario },
        }))),
    },
  ];
}
