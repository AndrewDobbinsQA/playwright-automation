import type { FunctionalCapabilityId } from '../types/capability-evidence';
import type { BrowserStackScenario, PlaywrightProject } from '../types/scope';

export const SELF_SERVICE_REQUEST_VERSION = 1;
export const SELF_SERVICE_REF = 'main';
export const TARGETED_FUNCTIONAL_WORKFLOW_NAME = 'Targeted Functional Tests';
export const TARGETED_FUNCTIONAL_WORKFLOW_ID = 'targeted-functional.yml';
export const TARGETED_FUNCTIONAL_ARTIFACT_PREFIX = 'targeted-functional-execution-evidence';

interface FunctionalSelectionDefinition {
  capabilityId: FunctionalCapabilityId;
  projects: readonly PlaywrightProject[];
}

const functionalSelections = {
  'standalone-api': { capabilityId: 'standalone-api', projects: ['api'] },
  'standalone-database': { capabilityId: 'standalone-database', projects: ['database'] },
  'standalone-ui-chromium': { capabilityId: 'standalone-ui', projects: ['chromium'] },
  'standalone-ui-firefox': { capabilityId: 'standalone-ui', projects: ['firefox'] },
  'standalone-ui-webkit': { capabilityId: 'standalone-ui', projects: ['webkit'] },
  'standalone-ui-all': { capabilityId: 'standalone-ui', projects: ['chromium', 'firefox', 'webkit'] },
  'combined-ui-api-chromium': { capabilityId: 'combined-ui-api', projects: ['combined-chromium'] },
  'combined-ui-api-firefox': { capabilityId: 'combined-ui-api', projects: ['combined-firefox'] },
  'combined-ui-api-webkit': { capabilityId: 'combined-ui-api', projects: ['combined-webkit'] },
  'combined-ui-api-all': { capabilityId: 'combined-ui-api', projects: ['combined-chromium', 'combined-firefox', 'combined-webkit'] },
  'combined-ui-api-database-chromium': { capabilityId: 'combined-ui-api-database', projects: ['combined-chromium'] },
  'combined-ui-api-database-firefox': { capabilityId: 'combined-ui-api-database', projects: ['combined-firefox'] },
  'combined-ui-api-database-webkit': { capabilityId: 'combined-ui-api-database', projects: ['combined-webkit'] },
  'combined-ui-api-database-all': { capabilityId: 'combined-ui-api-database', projects: ['combined-chromium', 'combined-firefox', 'combined-webkit'] },
} as const satisfies Record<string, FunctionalSelectionDefinition>;

export type FunctionalSelection = keyof typeof functionalSelections;

export const SELF_SERVICE_BROWSERSTACK_BROWSERS = Object.freeze(['chrome', 'edge', 'firefox'] as const);
export const SELF_SERVICE_BROWSERSTACK_SCENARIOS = Object.freeze([
  'homepage', 'customer-profile-persistence', 'customer-profile-integrity',
] as const satisfies readonly BrowserStackScenario[]);

type BrowserStackBrowser = (typeof SELF_SERVICE_BROWSERSTACK_BROWSERS)[number];
type SelfServiceBrowserStackScenario = (typeof SELF_SERVICE_BROWSERSTACK_SCENARIOS)[number];

export type SelfServiceRequest =
  | { requestVersion: 1; kind: 'functional'; selection: FunctionalSelection }
  | { requestVersion: 1; kind: 'browserstack'; browser: BrowserStackBrowser; scenario: SelfServiceBrowserStackScenario }
  | { requestVersion: 1; kind: 'performance' }
  | { requestVersion: 1; kind: 'full-regression' };

export type SelfServiceDispatch =
  | { workflowId: 'targeted-functional.yml'; ref: 'main'; inputs: { selection: FunctionalSelection } }
  | { workflowId: 'browserstack.yml'; ref: 'main'; inputs: { browser: BrowserStackBrowser; scenario: SelfServiceBrowserStackScenario } }
  | { workflowId: 'performance.yml' | 'full-regression.yml'; ref: 'main'; inputs: Record<string, never> };

export type ExecutionRequestValidation =
  | { valid: true; request: SelfServiceRequest; dispatch: SelfServiceDispatch }
  | { valid: false; code: 'INVALID_REQUEST' | 'UNSUPPORTED_VERSION' | 'UNSUPPORTED_SELECTION' };

function isFunctionalSelection(value: unknown): value is FunctionalSelection {
  return typeof value === 'string' && Object.hasOwn(functionalSelections, value);
}

export function getFunctionalSelection(selection: unknown): FunctionalSelectionDefinition | undefined {
  if (!isFunctionalSelection(selection)) return undefined;
  const definition = functionalSelections[selection];
  return { capabilityId: definition.capabilityId, projects: [...definition.projects] };
}

export function listFunctionalSelections(): Array<{ selection: FunctionalSelection } & FunctionalSelectionDefinition> {
  return (Object.keys(functionalSelections) as FunctionalSelection[]).map(selection => ({
    selection,
    ...getFunctionalSelection(selection)!,
  }));
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

function oneOf<T extends string>(value: unknown, choices: readonly T[]): value is T {
  return typeof value === 'string' && choices.some(choice => choice === value);
}

/**
 * Accept only the explicitly supported versioned JSON request shapes.
 * Reconstruct canonical requests and dispatch parameters; never forward client
 * properties, repository identifiers, refs, arbitrary inputs or selectors.
 */
export function validateExecutionRequest(input: unknown): ExecutionRequestValidation {
  if (!isPlainRecord(input) || !Object.hasOwn(input, 'requestVersion') ||
      !Object.hasOwn(input, 'kind')) return { valid: false, code: 'INVALID_REQUEST' };
  if (input.requestVersion !== SELF_SERVICE_REQUEST_VERSION) {
    return { valid: false, code: 'UNSUPPORTED_VERSION' };
  }

  const base = ['requestVersion', 'kind'];
  switch (input.kind) {
    case 'functional': {
      if (!exactKeys(input, [...base, 'selection'])) return { valid: false, code: 'INVALID_REQUEST' };
      if (!isFunctionalSelection(input.selection)) return { valid: false, code: 'UNSUPPORTED_SELECTION' };
      const selection = input.selection;
      return {
        valid: true,
        request: { requestVersion: 1, kind: 'functional', selection },
        dispatch: { workflowId: TARGETED_FUNCTIONAL_WORKFLOW_ID, ref: SELF_SERVICE_REF, inputs: { selection } },
      };
    }
    case 'browserstack': {
      if (!exactKeys(input, [...base, 'browser', 'scenario'])) return { valid: false, code: 'INVALID_REQUEST' };
      if (!oneOf(input.browser, SELF_SERVICE_BROWSERSTACK_BROWSERS) ||
          !oneOf(input.scenario, SELF_SERVICE_BROWSERSTACK_SCENARIOS)) {
        return { valid: false, code: 'UNSUPPORTED_SELECTION' };
      }
      const { browser, scenario } = input;
      return {
        valid: true,
        request: { requestVersion: 1, kind: 'browserstack', browser, scenario },
        dispatch: { workflowId: 'browserstack.yml', ref: SELF_SERVICE_REF, inputs: { browser, scenario } },
      };
    }
    case 'performance':
    case 'full-regression': {
      if (!exactKeys(input, base)) return { valid: false, code: 'INVALID_REQUEST' };
      const kind = input.kind;
      return {
        valid: true,
        request: { requestVersion: 1, kind },
        dispatch: {
          workflowId: kind === 'performance' ? 'performance.yml' : 'full-regression.yml',
          ref: SELF_SERVICE_REF, inputs: {},
        },
      };
    }
    default:
      return { valid: false, code: 'UNSUPPORTED_SELECTION' };
  }
}
