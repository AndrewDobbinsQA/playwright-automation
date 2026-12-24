import type { BrowserStackScenario } from '../types/scope';

interface BrowserStackScenarioDefinition {
  readonly file: string;
  readonly titlePath: readonly string[];
}

export const BROWSERSTACK_SCENARIO_DEFINITIONS = {
  homepage: {
    file: 'tests/ui/homepage.spec.ts',
    titlePath: ['homepage loads successfully'],
  },
  'customer-profile-persistence': {
    file: 'tests/combined/customer/profile.spec.ts',
    titlePath: [
      'Combined customer profile',
      'should persist customer profile changes made through the UI',
    ],
  },
  'customer-profile-integrity': {
    file: 'tests/combined/customer/profile.spec.ts',
    titlePath: [
      'Combined customer profile',
      'should preserve unmodified customer attributes following a UI profile update',
    ],
  },
} as const satisfies Record<BrowserStackScenario, BrowserStackScenarioDefinition>;
