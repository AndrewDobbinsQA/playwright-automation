import { READINESS_POLICY_VERSION, READINESS_FRESHNESS_MS, READINESS_REASONS, readinessStatus, type ReadinessReason } from '../readiness/policy';
import type { ReleaseReadiness } from '../readiness/assess-release-readiness';
import { getFunctionalSelection, TARGETED_FUNCTIONAL_WORKFLOW_NAME, validateExecutionRequest } from './execution-contract';
import type { SelfServiceRequest } from './execution-contract';
import { FUNCTIONAL_OUTCOMES } from '../types/functional-result';
import { PERFORMANCE_OUTCOMES } from '../types/performance-result';
import type { WorkflowRun } from './github-app-client';
import { readBoundedJson, record, type ServerFetch, UPSTREAM_TIMEOUT_MS } from './server-http';

export const PORTFOLIO_URL = 'https://andrewdobbinsqa.github.io/playwright-automation/';
export const PUBLISHED_DASHBOARD_URL = `${PORTFOLIO_URL}execution-evidence/dashboard.json`;
const MAX_PROJECTION_BYTES = 12 * 1024 * 1024;

export interface EvidenceHeadline {
  kind: 'functional' | 'performance';
  selected: number;
  passed: number;
  failed: number;
  expectedFailures: number;
  other: number;
  notRecorded: number;
}

export type ReadinessHeadline = Pick<ReleaseReadiness, 'policyVersion' | 'regressionId' |
  'status' | 'reasons' | 'assessedAt' | 'freshUntil'>;

export type PublicationObservation =
  | { kind: 'not-completed' }
  | { kind: 'pending' }
  | { kind: 'unavailable' }
  | { kind: 'published'; evidenceUrl: string; completeness: 'complete' | 'partial' | 'missing'; headlines?: EvidenceHeadline[]; readiness?: ReadinessHeadline; finish?: { at: string; completed: boolean } };

const WORKFLOWS = {
  functional: TARGETED_FUNCTIONAL_WORKFLOW_NAME,
  browserstack: 'BrowserStack Tests',
  performance: 'API Performance Tests',
  'full-regression': 'Full Regression Tests',
};

function matchesProvenance(value: unknown, request: SelfServiceRequest, run: WorkflowRun): boolean {
  const provenance = record(value);
  const revision = record(provenance?.framework);
  return provenance?.origin === 'github-actions' && provenance.runId === run.runId &&
    provenance.runAttempt === run.attempt && provenance.workflow === WORKFLOWS[request.kind] &&
    provenance.ref === 'refs/heads/main' && provenance.eventName === 'workflow_dispatch' &&
    revision?.commitSha === run.headSha && revision.workingTreeState === 'clean';
}

// Optional for historical projections that do not include a finish time.
function recordedFinish(value: unknown, completed: boolean): { finish?: { at: string; completed: boolean } } {
  return typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value)) ?
    { finish: { at: value, completed } } : {};
}

function recordedId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.exec(value)?.[0] === value;
}

function completeness(value: unknown): value is 'complete' | 'partial' | 'missing' {
  return value === 'complete' || value === 'partial' || value === 'missing';
}

const FUNCTIONAL_CAPABILITIES = ['standalone-ui', 'standalone-api', 'standalone-database', 'combined-ui-api', 'combined-ui-api-database'];

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Display only actual, mutually exclusive recorded outcomes. Missing results
 * are explicitly distinct from failures. Malformed or absent summaries must
 * not invent counts or prevent a valid exact evidence link from being shown.
 */
function headline(value: unknown, expected: unknown): EvidenceHeadline | undefined {
  const result = record(value);
  const outcomes = record(result?.outcomes);
  const kind = result?.kind;
  if (!outcomes || (kind !== 'functional' && kind !== 'performance') ||
      !count(expected) || !count(result?.recordedResults)) return;
  const keys = kind === 'functional' ? FUNCTIONAL_OUTCOMES : PERFORMANCE_OUTCOMES;
  const values = keys.map(key => outcomes[key]);
  if (!values.every(count) || Object.keys(outcomes).length !== keys.length) return;
  const recorded = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(recorded) || recorded !== result.recordedResults || recorded > expected) return;
  const passed = outcomes.passed as number;
  const failed = outcomes.failed as number;
  const expectedFailures = kind === 'functional' ? outcomes['expected-failure'] as number : 0;
  return { kind, selected: expected, passed, failed, expectedFailures,
    other: recorded - passed - failed - expectedFailures, notRecorded: expected - recorded };
}

function regressionHeadlines(components: unknown[]): EvidenceHeadline[] {
  const summaries: EvidenceHeadline[] = [];
  // Use the coordinated record itself, never another capability's latest run.
  for (const source of ['playwright', 'k6']) {
    const component = record(components.find(value => record(value)?.source === source));
    const kind = source === 'playwright' ? 'functional' : 'performance';
    const allowed = source === 'playwright' ? FUNCTIONAL_CAPABILITIES : ['api-performance'];
    const expected = record(component?.coverage)?.expected;
    if (!component || !Array.isArray(component.capabilities) || !count(expected) ||
        !sameStrings(component.capabilities.map(value => record(value)?.capabilityId), allowed)) continue;
    const total: EvidenceHeadline = { kind, selected: 0, passed: 0, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 };
    let valid = true;
    for (const value of component.capabilities) {
      const capability = record(value);
      const row = headline(capability, capability?.expected);
      if (!row || row.kind !== kind) { valid = false; break; }
      total.selected += row.selected;
      total.passed += row.passed;
      total.failed += row.failed;
      total.expectedFailures += row.expectedFailures;
      total.other += row.other;
      total.notRecorded += row.notRecorded;
    }
    if (valid && total.selected === expected && total.selected > total.notRecorded) summaries.push(total);
  }
  return summaries;
}

/** Read the additive versioned headline only for the exact correlated regression.
 * Reject unsupported or inconsistent projections rather than guessing readiness.
 * Detailed capability and defect evidence remains on the public results page.
 */
function readReadiness(regression: Record<string, unknown>): ReadinessHeadline | undefined {
  const value = record(regression.readiness);
  if (!value || value.policyVersion !== READINESS_POLICY_VERSION ||
      !recordedId(value.regressionId) || value.regressionId !== regression.regressionId ||
      typeof value.assessedAt !== 'string' || value.assessedAt !== regression.finishedAt ||
      typeof value.freshUntil !== 'string' || !Array.isArray(value.reasons) ||
      !value.reasons.every(reason => READINESS_REASONS.some(allowed => allowed === reason)) ||
      new Set(value.reasons).size !== value.reasons.length) return;
  const assessedAt = Date.parse(value.assessedAt);
  if (!Number.isFinite(assessedAt) || new Date(assessedAt).toISOString() !== value.assessedAt ||
      new Date(assessedAt + READINESS_FRESHNESS_MS).toISOString() !== value.freshUntil) return;
  const reasons = value.reasons as ReadinessReason[];
  const status = readinessStatus(reasons);
  if (status !== value.status) return;
  const provenance = record(regression.provenance);
  const candidate = record(value.candidate);
  for (const key of ['framework', 'application']) {
    const from = record(candidate?.[key]);
    const actual = record(provenance?.[key]);
    if (!from || !actual || from.commitSha !== actual.commitSha || from.workingTreeState !== actual.workingTreeState) return;
  }
  const clean = [provenance?.framework, provenance?.application].every(item => {
    const revision = record(item);
    return revision?.workingTreeState === 'clean' && typeof revision.commitSha === 'string' &&
      /^[a-f0-9]{40}$/.test(revision.commitSha);
  });
  if (reasons.includes('unverified-revision') === clean) return;
  const components = regression.components as unknown[];
  const incomplete = regression.completeness !== 'complete' || regression.executionStatus !== 'completed' ||
    components.some(item => record(item)?.executionStatus !== 'completed');
  if (incomplete && !reasons.includes('incomplete-evidence')) return;
  // A favourable headline requires the same complete outcomes as the original
  // compact component projection; a malformed projection must not claim readiness.
  if (status === 'ready' || status === 'review') {
    const headlines = regressionHeadlines(components);
    if (headlines.length !== 2 || headlines.some(row => row.failed !== 0 || row.notRecorded !== 0) ||
        headlines.some(row => row.kind === 'performance' && row.other !== 0) ||
        (headlines.some(row => row.expectedFailures > 0) !== reasons.includes('expected-failures'))) return;
    for (const item of components) {
      const component = record(item);
      if (record(component?.coverage)?.completeness !== 'complete' || !Array.isArray(component?.capabilities)) return;
      for (const item of component.capabilities) {
        const capability = record(item);
        const outcomes = record(capability?.outcomes);
        if (!outcomes || capability?.completeness !== 'complete' ||
            ['failed', 'timed-out', 'skipped', 'interrupted', 'not-assessed'].some(key => count(outcomes[key]) && outcomes[key] !== 0)) return;
        if (status === 'ready' && ['flaky', 'unexpected-pass', 'expected-failure'].some(key => count(outcomes[key]) && outcomes[key] !== 0)) return;
      }
    }
  }
  return { policyVersion: READINESS_POLICY_VERSION, regressionId: value.regressionId, status, reasons,
    assessedAt: value.assessedAt, freshUntil: value.freshUntil };
}

function sameStrings(value: unknown, expected: readonly string[]): boolean {
  return Array.isArray(value) && value.every(item => typeof item === 'string') &&
    value.length === expected.length && JSON.stringify([...value].sort()) === JSON.stringify([...expected].sort());
}

function targetCapability(request: Exclude<SelfServiceRequest, { kind: 'full-regression' }>): string {
  switch (request.kind) {
    case 'functional': return getFunctionalSelection(request.selection)!.capabilityId;
    case 'browserstack': return request.scenario === 'homepage' ? 'standalone-ui' : 'combined-ui-api-database';
    case 'performance': return 'api-performance';
  }
}

function matchesScope(
  scopeValue: unknown, resultValue: unknown, request: Exclude<SelfServiceRequest, { kind: 'full-regression' }>,
): boolean {
  const scope = record(scopeValue);
  const result = record(resultValue);
  if (!scope || !result || result.capabilityId !== targetCapability(request)) return false;
  if (request.kind === 'performance') {
    return scope.source === 'k6' && scope.mode === 'full' && result.kind === 'performance' &&
      Array.isArray(result.scenarios) &&
      sameStrings(result.scenarios.map(item => record(item)?.scenario), ['catalogue-browsing', 'product-details']);
  }
  if (result.kind !== 'functional' || scope.mode !== 'targeted') return false;
  const selection = record(result.selection);
  if (request.kind === 'browserstack') {
    const project = `browserstack-${request.browser}-windows`;
    return scope.source === 'browserstack' && scope.project === project && scope.scenario === request.scenario &&
      sameStrings(selection?.projects, [project]);
  }
  const definition = getFunctionalSelection(request.selection)!;
  if (scope.source !== 'playwright' || !sameStrings(scope.projects, definition.projects) ||
      !sameStrings(selection?.projects, definition.projects)) return false;
  if (!definition.capabilityId.startsWith('combined-')) return scope.testIds === undefined;
  return Array.isArray(scope.testIds) && scope.testIds.length > 0 &&
    scope.testIds.every(id => typeof id === 'string' && /^v1:[a-f0-9]{64}$/.test(id)) &&
    new Set(scope.testIds).size === scope.testIds.length &&
    Array.isArray(selection?.logicalTests) &&
    sameStrings(selection.logicalTests.map(item => record(item)?.testId), scope.testIds);
}

/** Correlation only, not a new publication authority. The caller must obtain
 * the canonical independently admitted dashboard from the fixed Pages origin.
 * Never infer a published execution from a workflow conclusion or latest run.
 */
export function matchPublishedEvidence(
  projection: unknown, input: unknown, run: WorkflowRun,
): PublicationObservation {
  if (run.status !== 'completed') return { kind: 'not-completed' };
  const validated = validateExecutionRequest(input);
  const dashboard = record(projection);
  if (!validated.valid || !dashboard || dashboard.dashboardVersion !== 1 || dashboard.mode !== 'published' ||
      !Array.isArray(dashboard.capabilities)) return { kind: 'unavailable' };
  const request = validated.request;
  const matches: PublicationObservation[] = [];
  if (request.kind === 'full-regression') {
    if (!Array.isArray(dashboard.fullRegressions)) return { kind: 'unavailable' };
    for (const value of dashboard.fullRegressions) {
      const group = record(value);
      if (group?.origin !== 'github-actions' || !Array.isArray(group.regressions)) continue;
      for (const row of group.regressions) {
        const regression = record(row);
        if (!regression || !matchesProvenance(regression.provenance, request, run)) continue;
        if (!recordedId(regression.regressionId) || !completeness(regression.completeness) ||
            !Array.isArray(regression.components) ||
            !sameStrings(regression.components.map(component => record(component)?.source), ['playwright', 'k6']) ||
            !regression.components.every(component => recordedId(record(component)?.executionId))) {
          return { kind: 'unavailable' };
        }
        const headlines = regressionHeadlines(regression.components);
        const readiness = readReadiness(regression);
        matches.push({ kind: 'published', completeness: regression.completeness,
          ...recordedFinish(regression.finishedAt, regression.executionStatus === 'completed' && regression.completeness === 'complete'),
          ...(headlines.length ? { headlines } : {}),
          ...(readiness ? { readiness } : {}),
          evidenceUrl: `${PORTFOLIO_URL}full-regression.html?record=${regression.regressionId}#evidence-heading` });
      }
    }
  } else {
    const capabilityId = targetCapability(request);
    for (const value of dashboard.capabilities) {
      const capability = record(value);
      if (capability?.capabilityId !== capabilityId || !Array.isArray(capability.groups)) continue;
      for (const groupValue of capability.groups) {
        const group = record(groupValue);
        if (group?.origin !== 'github-actions' || !Array.isArray(group.executions)) continue;
        for (const row of group.executions) {
          const execution = record(row);
          if (!execution || !matchesProvenance(execution.provenance, request, run)) continue;
          const coverage = record(execution.executionCoverage)?.completeness;
          const capabilityCoverage = record(record(execution.result)?.coverage)?.completeness;
          if (execution.regressionId !== undefined || !recordedId(execution.executionId) ||
              !completeness(coverage) || !completeness(capabilityCoverage) ||
              !matchesScope(group.scope, execution.result, request)) return { kind: 'unavailable' };
          const effectiveCoverage = coverage === 'missing' || capabilityCoverage === 'missing' ? 'missing' :
            coverage === 'partial' || capabilityCoverage === 'partial' ? 'partial' : 'complete';
          const summary = headline(execution.result, record(record(execution.result)?.coverage)?.expected);
          matches.push({ kind: 'published', completeness: effectiveCoverage,
            ...recordedFinish(execution.finishedAt, execution.executionStatus === 'completed' && effectiveCoverage === 'complete'),
            ...(summary && summary.selected > summary.notRecorded ? { headlines: [summary] } : {}),
            evidenceUrl: `${PORTFOLIO_URL}capabilities/${capabilityId}.html?record=${execution.executionId}#evidence-heading` });
        }
      }
    }
  }
  return matches.length === 1 ? matches[0] : matches.length === 0 ? { kind: 'pending' } : { kind: 'unavailable' };
}

export function createPublishedEvidenceReader(fetcher: ServerFetch = fetch, clock: () => number = Date.now) {
  // Keep a bounded cache of small, exact correlation results, not dashboards.
  const cache = new Map<string, { until: number; observation: PublicationObservation }>();
  let reading: Promise<unknown> | undefined;

  async function readProjection(): Promise<unknown> {
    try {
      const response = await fetcher(PUBLISHED_DASHBOARD_URL, {
        method: 'GET', redirect: 'error', headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      return response.ok ? await readBoundedJson(response, MAX_PROJECTION_BYTES) : undefined;
    } catch {
      return undefined;
    }
  }

  return async (request: SelfServiceRequest, run: WorkflowRun): Promise<PublicationObservation> => {
    if (run.status !== 'completed') return { kind: 'not-completed' };
    const key = JSON.stringify([request, run.runId, run.attempt, run.headSha]);
    const cached = cache.get(key);
    if (cached && clock() < cached.until) return cached.observation;

    // A return to the console (or another tab) may overlap a check already
    // in progress. Share the bounded read, but correlate each run independently.
    // Being busy is not evidence that publication is pending.
    reading ??= readProjection().finally(() => { reading = undefined; });
    let observation: PublicationObservation;
    try {
      observation = matchPublishedEvidence(await reading, request, run);
    } catch {
      observation = { kind: 'unavailable' };
    }
    cache.delete(key);
    cache.set(key, { until: clock() + 30_000, observation });
    if (cache.size > 10) cache.delete(cache.keys().next().value!);
    return observation;
  };
}
