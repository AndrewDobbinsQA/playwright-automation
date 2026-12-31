import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { expect, test } from '@playwright/test';

import type { ExecutionScope } from '../../../evidence/types/scope';

const script = readFileSync(resolve('docs/assets/js/execution-trends.js'), 'utf8');
const html = readFileSync(resolve('docs/execution-trends.html'), 'utf8');
const css = readFileSync(resolve('docs/assets/css/execution-trends.css'), 'utf8');
const ids = ['standalone-ui', 'standalone-api', 'standalone-database', 'combined-ui-api',
  'combined-ui-api-database', 'api-performance'];
const date = (day: number) => `2026-12-${day}T10:00:00.000Z`;
const uuid = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
const outcomes = { passed: 3, failed: 0, flaky: 0, 'expected-failure': 0,
  'unexpected-pass': 0, skipped: 0, 'timed-out': 0, interrupted: 0 };
const coverage = { expected: 3, complete: 3, partial: 0, missing: 0, completeness: 'complete' };

function provenance(origin = 'github-actions') {
  return {
    origin,
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' },
  };
}

function observation(index: number, origin = 'github-actions', gap = false) {
  return {
    executionId: uuid(index), startedAt: date(23 + index), finishedAt: date(23 + index), provenance: provenance(origin),
    executionStatus: gap ? 'interrupted' : 'completed', executionCoverage: gap ? { ...coverage, completeness: 'partial' } : coverage,
    capabilityCoverage: gap ? { ...coverage, completeness: 'partial' } : coverage, eligibleForTrend: !gap,
    recordedResults: 3, recordedOutcomes: { ...outcomes, passed: 2, 'expected-failure': 1 },
    trendOutcomes: gap ? null : { ...outcomes, passed: 2, 'expected-failure': 1 },
  };
}

function functional(origin = 'github-actions', groupId = 'a'.repeat(64)) {
  return {
    groupId, comparisonId: 'b'.repeat(64), capabilityId: 'standalone-ui', origin, scope: { source: 'playwright', mode: 'full' } as ExecutionScope,
    selectedExecutions: 3, completeObservations: 2,
    observations: [observation(1, origin), observation(2, origin, true), observation(3, origin)],
  };
}

const threshold = { metric: 'http_req_duration{phase:workload}', expression: 'p(95)<100', unit: 'milliseconds' };
function performance() {
  const metrics = { responseTime: { averageMs: 10, medianMs: 9, p95Ms: 15, p99Ms: 23, maximumMs: 30 },
    requests: { count: 600, failedCount: 0, ratePerSecond: 9.89 },
    requestFailureRatio: 0, responseChecks: { passedCount: 3000, failedCount: 0, passRatio: 1 } };
  return {
    groupId: 'c'.repeat(64), comparisonId: 'd'.repeat(64), capabilityId: 'api-performance',
    origin: 'github-actions', scope: { source: 'k6', mode: 'full' }, selectedExecutions: 2, completeObservations: 2,
    performanceSelection: ['catalogue-browsing', 'product-details'].map(scenario => ({
      scenario, workload: { virtualUsers: 10, durationMs: 60000, thinkTimeMs: 1000 }, thresholds: [threshold],
    })),
    observations: [1, 2, 3].map(index => ({
      ...observation(index, 'github-actions', index === 2),
      workloads: ['catalogue-browsing', 'product-details'].map((scenario, offset) => ({
        scenario, recordedMetrics: { ...metrics, responseTime: { ...metrics.responseTime, p95Ms: 15 + offset * 20 } },
        trendMetrics: index === 2 ? null : { ...metrics, responseTime: { ...metrics.responseTime, p95Ms: 15 + offset * 20 } },
        trendOutcome: index === 2 ? null : 'passed',
        thresholdAssessments: [{ ...threshold, outcome: index === 2 ? 'not-assessed' : 'passed',
          actualValue: index === 2 ? null : 15 + offset * 20 }],
      })),
    })),
  };
}

function regression() {
  return {
    groupId: 'e'.repeat(64), comparisonId: 'f'.repeat(64), origin: 'local',
    selectedFunctionalExecutions: 3, selectedPerformanceWorkloads: 2, completeObservations: 1,
    observations: [{
      regressionId: uuid(10), provenance: provenance('local'), startedAt: date(24), finishedAt: date(24),
      executionStatus: 'completed', completeness: 'complete', eligibleForTrend: true,
      functional: { executionId: uuid(11), recordedOutcomes: outcomes, trendOutcomes: outcomes },
      performance: { executionId: uuid(12), recordedOutcomes: { passed: 2, failed: 0, 'not-assessed': 0 },
        trendOutcomes: { passed: 2, failed: 0, 'not-assessed': 0 } },
    }],
  };
}

function snapshot() {
  return {
    dashboardVersion: 1, mode: 'local-preview', generatedAt: date(28),
    trends: { trendProjectionVersion: 1, functional: [functional(), functional('local', '1'.repeat(64))],
      performance: [performance()], fullRegressions: [regression()] },
  };
}

// Model the production page's native DOM and listeners without browser or
// application dependencies. Browser geometry is separately reviewed.
class Element {
  className = '';
  text = '';
  children: (Element | string)[] = [];
  hidden = false;
  disabled = false;
  focused = false;
  value = '';
  href = '';
  attributes = new Map<string, string>();
  listeners = new Map<string, () => void>();
  style = { setProperty: (_name: string, _value: string) => {} };
  constructor(readonly tag = '') {}
  set textContent(value: string) { this.text = value; this.children = []; }
  get textContent(): string {
    return [this.text, ...this.children.map(child => typeof child === 'string' ? child : child.textContent)].join(' ');
  }
  append(...children: (Element | string)[]) { this.children.push(...children); }
  replaceChildren(...children: (Element | string)[]) { this.text = ''; this.children = children; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  addEventListener(event: string, callback: () => void) { this.listeners.set(event, callback); }
  removeEventListener(event: string, callback: () => void) { if (this.listeners.get(event) === callback) this.listeners.delete(event); }
  emit(event: string) { this.listeners.get(event)?.(); }
  focus() { this.focused = true; }
  click() { if (!this.disabled) this.listeners.get('click')?.(); }
  change(value: string) { this.value = value; this.listeners.get('change')?.(); }
  all(test: (element: Element) => boolean): Element[] {
    return [...(test(this) ? [this] : []), ...this.children.flatMap(child => typeof child === 'string' ? [] : child.all(test))];
  }
}

async function render(projection: unknown, search = '', hostname = 'localhost', responseStatus = 200, browser: Record<string, unknown> = {}) {
  const elements = Object.fromEntries(['.trend-status', '.trend-filters', '.trend-content', '#trend-capability',
    '#trend-environment', '#trend-scope', '#trend-workload', '#trend-workload-label'].map(selector => [selector, new Element()]));
  elements['.trend-filters'].hidden = true;
  const requests: string[] = [];
  runInNewContext(script, {
    ...browser, URLSearchParams, location: { search, hostname },
    document: { querySelector: () => ({ querySelector: (selector: string) => elements[selector] }),
      createElement: (tag: string) => new Element(tag),
      createElementNS: (_namespace: string, tag: string) => new Element(tag),
      createTextNode: (value: string) => value },
    fetch: async (path: string) => {
      requests.push(path);
      return { status: responseStatus, ok: responseStatus === 200, json: async () => projection };
    },
  });
  await new Promise<void>(done => setImmediate(done));
  return { status: elements['.trend-status'], filters: elements['.trend-filters'], content: elements['.trend-content'],
    capability: elements['#trend-capability'], environment: elements['#trend-environment'], scope: elements['#trend-scope'],
    workload: elements['#trend-workload'], workloadLabel: elements['#trend-workload-label'], requests };
}

test('provides matching overview feature cards and six contextual capability links plus coordinated regression navigation', () => {
  const overview = readFileSync(resolve('docs/index.html'), 'utf8');
  expect(overview).toMatch(/<article class="trends-feature accent-ui-api-db">[\s\S]*?<h2>Execution trends<\/h2>[\s\S]*?<a class="button-primary" href="execution-trends.html">View execution trends<\/a>[\s\S]*?<\/article>/);
  const portfolioCss = readFileSync(resolve('docs/assets/css/portfolio.css'), 'utf8');
  expect(portfolioCss).toMatch(/\.regression-feature::before,\s*\.trends-feature::before\s*\{[^}]*background: var\(--card-accent\)/);
  expect(portfolioCss).toMatch(/\.regression-feature \.button-primary,\s*\.trends-feature \.button-primary/);
  expect(overview.indexOf('class="regression-feature')).toBeLessThan(overview.indexOf('class="trends-feature accent-ui-api-db"'));
  expect(overview.indexOf('class="trends-feature accent-ui-api-db"')).toBeLessThan(overview.indexOf('Framework capabilities</h2>'));
  expect(overview.match(/<article class="regression-feature[^"]*">[\s\S]*?<\/article>/)?.[0]).not.toContain('execution-trends.html');
  for (const id of ids) expect(readFileSync(resolve('docs/capabilities', id + '.html'), 'utf8'))
    .toContain(`href="../execution-trends.html?capability=${id}"`);
  expect(readFileSync(resolve('docs/full-regression.html'), 'utf8')).toContain('href="execution-trends.html?capability=full-regression"');
});

test('uses native labelled filters and retains the shared keyboard, touch and responsive navigation', () => {
  expect(html).toContain('assets/css/portfolio.css');
  expect(html).toContain('assets/js/site-navigation.js');
  for (const label of ['Capability', 'Execution environment', 'Comparable scope', 'Workload']) {
    expect(html).toMatch(new RegExp(`<label[^>]*>${label}\\s*<span class="trend-select-field"><select`));
  }
  expect(css).toContain('.trend-filters select:focus-visible');
  expect(css).toContain('.trend-filters select:enabled:hover');
  expect(css).toMatch(/\.trend-select-field::after\s*\{[^}]*right: 16px/);
  expect(css).toContain('@media (forced-colors: active)');
  expect(css).toContain('@media (max-width: 768px)');
  expect(css).toContain('grid-template-columns: minmax(0, 1fr)');
});

test('renders the default comparable CI group from the dashboard only', async () => {
  const view = await render(snapshot());
  expect(view.status.textContent).toContain('Local preview — not published');
  expect(view.requests).toEqual(['execution-evidence/dashboard.json']);
  expect(view.environment.value).toBe('ci');
  expect(view.content.textContent).toContain('2/3');
  expect(view.content.textContent).toContain('verified expected failures');
  expect(view.content.all(element => element.className === 'trend-bar-segment')).toHaveLength(4);
  expect(view.content.all(element => element.tag === 'a').map(element => element.href)).toEqual([3, 2, 1]
    .map(id => `capabilities/standalone-ui.html?record=${uuid(id)}#evidence-heading`));
});

test('does not fill gaps with zero outcomes or attach neighbouring complete outcomes to a gap', async () => {
  const view = await render(snapshot());
  expect(view.content.all(element => element.attributes.get('class') === 'trend-gap')).toHaveLength(1);
  expect(view.content.textContent).toContain('Gap · Interrupted · Partial evidence');
  expect(view.content.all(element => element.tag === 'tr')).toHaveLength(4);
});

test('keeps local and CI series independent and never changes the selection into a pooled history', async () => {
  const data = snapshot();
  data.trends.functional[1].observations = [observation(1, 'local')];
  data.trends.functional[1].completeObservations = 1;
  const view = await render(data);
  view.environment.change('local');
  expect(view.content.textContent).toContain('Only one complete observation');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(view.content.all(element => element.tag === 'a')).toHaveLength(1);
  view.environment.change('ci');
  expect(view.content.all(element => element.tag === 'a')).toHaveLength(3);
});

test('offers separate comparison sets for identical display scopes', async () => {
  const data = snapshot();
  data.trends.functional.push({ ...functional('github-actions', '2'.repeat(64)), comparisonId: '3'.repeat(64) });
  const view = await render(data);
  expect(view.scope.children).toHaveLength(2);
  expect(view.scope.textContent).toContain('Set bbbbbbbb');
  expect(view.scope.textContent).toContain('Set 33333333');
  view.scope.change('2'.repeat(64));
  expect(view.content.all(element => element.tag === 'a')).toHaveLength(3);
});

test('renders distinct performance workloads with latency, throughput, reliability and threshold evidence', async () => {
  const view = await render(snapshot(), '?capability=api-performance');
  expect(view.workloadLabel.hidden).toBe(false);
  expect(view.content.textContent).toContain('Response latency (ms)');
  expect(view.content.textContent).toContain('Throughput (req/s)');
  expect(view.content.textContent).toContain('Latest request failure rate');
  expect(view.content.textContent).toContain('Latest response check pass rate');
  expect(view.content.textContent).toContain('Latest thresholds passed');
  expect(view.content.textContent.replace(/\s+/g, ' ')).toContain('Average 10 ms · p95 15 ms · p99 23 ms · 9.89 req/s');
  const table = view.content.all(element => element.tag === 'table')[0];
  expect(table.textContent).not.toContain('Thresholds:');
  expect(table.textContent).not.toContain('Failed requests:');
  expect(table.textContent).not.toContain('response check pass rate:');
  expect(table.all(element => element.tag === 'details')).toHaveLength(0);
  // Each line has isolated singleton points on either side of the gap.
  expect(view.content.all(element => element.tag === 'polyline')).toHaveLength(0);
  view.workload.change('product-details');
  expect(view.content.textContent).toContain('Product details');
  expect(view.content.textContent).toContain('p95 35 ms');
});

test('does not join functional executions and performance workloads into a combined outcome count', async () => {
  const view = await render(snapshot(), '?capability=full-regression');
  expect(view.environment.value).toBe('local');
  expect(view.content.textContent).toContain('Functional: 3 passed');
  expect(view.content.textContent).toContain('Performance: 2 passed');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(view.content.textContent).toContain('Only one complete observation');
  expect(view.content.all(element => element.tag === 'a')[0].href).toBe(`full-regression.html?record=${uuid(10)}#evidence-heading`);
  expect(view.workloadLabel.hidden).toBe(true);
});

test('accepts unknown revisions without duplicating provenance and never substitutes evidence for absent cohorts', async () => {
  const data = snapshot();
  Object.assign(data.trends.functional[0].observations[0].provenance.application, { commitSha: null, workingTreeState: 'unknown' });
  const view = await render(data);
  expect(view.status.textContent).toContain('Local preview — not published');
  expect(view.content.textContent).not.toContain('Not recorded · unknown');
  expect(view.content.all(element => element.tag === 'a').at(-1)?.href).toContain(uuid(1));
  view.capability.change('standalone-api');
  expect(view.content.textContent).toContain('No comparable execution evidence');
  expect(view.scope.disabled).toBe(true);
});

test('retains cloud source and scenario scope and links the exact targeted execution', async () => {
  const data = snapshot();
  const cloud = functional('github-actions', '4'.repeat(64));
  cloud.scope = { source: 'browserstack', mode: 'targeted', project: 'browserstack-chrome-windows', scenario: 'homepage' };
  cloud.completeObservations = 1;
  cloud.observations = [observation(1)];
  data.trends.functional.push(cloud);
  const view = await render(data, '?capability=standalone-ui&environment=cloud-ci');
  expect(view.environment.value).toBe('cloud-ci');
  expect(view.content.textContent).toContain('Homepage · Chrome / Windows 11');
  expect(view.content.all(element => element.tag === 'a')).toHaveLength(1);
});

test('fails closed on malformed projections, while older snapshots and missing evidence have distinct messages', async () => {
  const data = snapshot();
  data.trends.functional[0].completeObservations = 3;
  expect((await render(data)).status.textContent).toContain('could not be loaded');
  const { trends: _, ...old } = snapshot();
  expect((await render(old)).status.textContent).toContain('does not contain execution trends');
  expect((await render(null, '', 'localhost', 404)).status.textContent).toContain('No standardised execution trend evidence');
  expect((await render(snapshot(), '', 'example.com')).status.textContent).toContain('could not be loaded');
  expect((await render({ ...snapshot(), mode: 'published' }, '', 'example.com')).status.textContent).toContain('Published evidence');
});

test('refuses a malformed execution identifier and unsupported projection version before showing links', async () => {
  const data = snapshot();
  data.trends.functional[0].observations[0].executionId = '../../unsafe';
  const view = await render(data);
  expect(view.filters.hidden).toBe(true);
  expect(view.content.children).toHaveLength(0);
  const unsupported = snapshot();
  unsupported.trends.trendProjectionVersion = 2;
  expect((await render(unsupported)).status.textContent).toContain('could not be loaded');
});

test('draws contiguous performance trend segments only for complete observations', async () => {
  const data = snapshot();
  const group = data.trends.performance[0];
  group.observations.splice(1, 1);
  const view = await render(data, '?capability=api-performance');
  expect(view.content.all(element => element.tag === 'polyline')).toHaveLength(4);
  expect(view.content.all(element => element.attributes.get('class') === 'trend-gap')).toHaveLength(0);
});

test('retains complete failures, flaky results and distinct verified expected failures', async () => {
  const data = snapshot();
  const result = { ...outcomes, passed: 0, failed: 1, flaky: 1, 'expected-failure': 1 };
  data.trends.functional[0].observations[2].recordedOutcomes = result;
  data.trends.functional[0].observations[2].trendOutcomes = result;
  const view = await render(data);
  expect(view.content.textContent).toContain('0/3');
  expect(view.content.textContent).toContain('1 failed');
  expect(view.content.textContent).toContain('1 flaky');
  expect(view.content.textContent).toContain('1 verified expected failures');
  expect(view.content.textContent).toContain('2/3');
});

test('suppresses performance charts with one or zero complete observations while retaining recorded values', async () => {
  const data = snapshot();
  const group = data.trends.performance[0];
  group.observations.pop();
  group.completeObservations = 1;
  let view = await render(data, '?capability=api-performance');
  expect(view.content.textContent).toContain('Only one complete observation');
  expect(view.content.textContent).toContain('Latest thresholds passed');
  expect(view.content.textContent).toContain('p95 15 ms');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(view.content.textContent).not.toContain('Dashed vertical markers');
  group.observations.shift();
  group.completeObservations = 0;
  view = await render(data, '?capability=api-performance');
  expect(view.content.textContent).toContain('No complete observations');
  expect(view.content.textContent).toContain('p95 15 ms');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
});

test('suppresses functional charts with no complete evidence or a single complete observation amongst gaps', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations.pop();
  group.completeObservations = 1;
  let view = await render(data);
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(view.content.textContent).toContain('Gap · Interrupted · Partial evidence');
  expect(view.content.textContent).not.toContain('Dashed vertical markers');
  group.observations.shift();
  group.completeObservations = 0;
  view = await render(data);
  expect(view.content.textContent).toContain('No complete observations');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
});

test('renders separate coordinated outcome charts only with multiple complete regressions', async () => {
  const data = snapshot();
  const group = data.trends.fullRegressions[0];
  const first = group.observations[0];
  group.observations.push({ ...first, regressionId: uuid(20), startedAt: date(25), finishedAt: date(25),
    functional: { ...first.functional, executionId: uuid(21) }, performance: { ...first.performance, executionId: uuid(22) } });
  group.completeObservations = 2;
  const view = await render(data, '?capability=full-regression');
  expect(view.content.textContent).toContain('Functional outcomes');
  expect(view.content.textContent).toContain('Performance workload outcomes');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(2);
});

test('paginates observations latest first without reducing complete-history chart data', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations = Array.from({ length: 7 }, (_, index) => observation(index + 1));
  group.completeObservations = 7;
  const view = await render(data);
  const buttons = view.content.all(element => element.tag === 'button');
  const links = () => view.content.all(element => element.tag === 'a').map(element => element.href);
  expect(view.content.textContent).toContain('Showing 1–5 of 7 observations');
  expect(links()).toEqual([7, 6, 5, 4, 3].map(id => `capabilities/standalone-ui.html?record=${uuid(id)}#evidence-heading`));
  expect(view.content.all(element => element.className === 'trend-bar-segment')).toHaveLength(14);
  expect(buttons[0].disabled).toBe(true);
  buttons[1].click();
  expect(view.content.textContent).toContain('Showing 6–7 of 7 observations');
  expect(links()).toEqual([2, 1].map(id => `capabilities/standalone-ui.html?record=${uuid(id)}#evidence-heading`));
  expect(buttons[1].disabled).toBe(true);
  expect(buttons[0].focused).toBe(true);
  expect(view.content.all(element => element.className === 'trend-bar-segment')).toHaveLength(14);
  buttons[0].click();
  expect(view.content.textContent).toContain('Showing 1–5 of 7 observations');
  expect(buttons[1].focused).toBe(true);
  view.environment.change('local');
  expect(view.content.all(element => element.tag === 'button')).toHaveLength(0);
  view.environment.change('ci');
  expect(view.content.textContent).toContain('Showing 1–5 of 7 observations');
});

test('keeps observation rows compact with exact independent and coordinated links in their own action column', async () => {
  const data = snapshot();
  Object.assign(data.trends.functional[0].observations[2], { regressionId: uuid(20) });
  const view = await render(data);
  const table = view.content.all(element => element.tag === 'table')[0];
  expect(table.all(element => element.tag === 'details' || element.tag === 'dl')).toHaveLength(0);
  expect(table.textContent).not.toContain('Framework revision');
  expect(table.textContent).not.toContain('Application revision');
  expect(table.textContent).not.toContain('Regression ID');
  expect(table.textContent).not.toContain('Execution ID');
  const links = table.all(element => element.className === 'trend-observation-action');
  expect(links).toHaveLength(3);
  expect(links[0].all(element => element.tag === 'a')[0].href)
    .toBe(`capabilities/standalone-ui.html?regression=${uuid(20)}&execution=${uuid(3)}#evidence-heading`);
  expect(links[1].all(element => element.tag === 'a')[0].href)
    .toBe(`capabilities/standalone-ui.html?record=${uuid(2)}#evidence-heading`);
  expect(links[0].all(element => element.tag === 'a')[0].attributes.get('aria-label')).toContain('View execution recorded');
  expect(table.all(element => element.className === 'trend-observation-date')[1].textContent).toContain('Gap · Interrupted · Partial evidence');
  view.capability.change('full-regression');
  view.environment.change('local');
  const regressionTable = view.content.all(element => element.tag === 'table')[0];
  expect(regressionTable.all(element => element.tag === 'details' || element.tag === 'dl')).toHaveLength(0);
  expect(regressionTable.textContent).not.toContain('Regression ID');
  expect(regressionTable.all(element => element.className === 'trend-observation-action')[0]
    .all(element => element.tag === 'a')[0].href).toBe(`full-regression.html?record=${uuid(10)}#evidence-heading`);
});

test('preserves complete failed performance outcomes and unavailable measurements in concise rows', async () => {
  const data = snapshot();
  const group = data.trends.performance[0];
  Object.assign(group.observations[2].workloads[0], { trendOutcome: 'failed' });
  Object.assign(group.observations[1].workloads[0], { recordedMetrics: null });
  const view = await render(data, '?capability=api-performance');
  const table = view.content.all(element => element.tag === 'table')[0];
  expect(table.all(element => element.className === 'trend-observation-date')[0].textContent).toContain('Complete · Failed');
  expect(table.all(element => element.className === 'trend-observation-date')[1].textContent).toContain('Gap · Interrupted · Partial evidence');
  expect(table.textContent).toContain('Measurements unavailable');
  expect(table.all(element => element.className === 'trend-observation-action')).toHaveLength(3);
  expect(table.all(element => element.tag === 'details' || element.tag === 'dl')).toHaveLength(0);
});

test('styles the internal architecture link consistently and keeps observation actions responsive', () => {
  expect(html).toContain('class="architecture-decision-link" href="architecture/adr-013-historical-execution-trend-analysis.html"');
  const regression = readFileSync(resolve('docs/full-regression.html'), 'utf8');
  expect(regression).toContain('class="architecture-decision-link" href="architecture/adr-012-coordinated-full-regression.html"');
  const portfolio = readFileSync(resolve('docs/assets/css/portfolio.css'), 'utf8');
  expect(portfolio).toMatch(/\.architecture-decision-link\s*\{[^}]*display: inline-block;[^}]*margin-top: 8px;[^}]*font-weight: 600;/);
  expect(portfolio).toMatch(/\na \{[^}]*text-decoration: none;/);
  expect(css).toMatch(/\.trend-record-link\s*\{[^}]*font-weight: 600/);
  expect(css).not.toContain('architecture-decision-link');
  expect(css).toMatch(/\.trend-table th:last-child,\s*\.trend-table td:last-child\s*\{[^}]*text-align: right/);
  expect(css).toMatch(/@media \(max-width: 600px\)[\s\S]*?\.trend-table td:last-child\s*\{[^}]*text-align: left/);
});

test('uses solid stone for verified expected failures and the same charcoal hatch on bars and legend', async () => {
  const data = snapshot();
  const result = { ...outcomes, passed: 1, failed: 1, 'expected-failure': 1 };
  data.trends.functional[0].observations[2].recordedOutcomes = result;
  data.trends.functional[0].observations[2].trendOutcomes = result;
  const view = await render(data);
  const bars = view.content.all(element => element.className === 'trend-bar-segment');
  expect(bars.map(element => element.attributes.get('data-trend-outcome')))
    .toEqual(['passed', 'expected-failure', 'passed', 'expected-failure', 'failed']);
  const legend = view.content.all(element => element.className === 'trend-key-swatch');
  expect(legend.map(element => element.attributes.get('data-trend-outcome')))
    .toEqual(['passed', 'expected-failure', 'failed']);
  expect(css).toMatch(/\[data-trend-outcome="passed"\]\s*\{[^}]*background: var\(--colour-charcoal\)/);
  expect(css).toMatch(/\[data-trend-outcome="expected-failure"\],\s*\[data-trend-outcome="not-assessed"\]\s*\{[^}]*background: var\(--colour-stone\)/);
  expect(css).toMatch(/\[data-trend-outcome="failed"\]\s*\{[^}]*repeating-linear-gradient\(45deg, var\(--colour-charcoal\) 0 8px, var\(--colour-white\) 8px 9\.5px\)/);
  expect(css).toMatch(/\[data-trend-outcome="skipped"\]\s*\{[^}]*repeating-linear-gradient/);
  // Exact percentages stack from the bottom; hatching is not stretched by an
  // SVG viewBox. Both markers consume the same stylesheet rule at every width.
  const latest = bars.slice(-3);
  for (const [index, bar] of latest.entries()) {
    const dimensions = Object.fromEntries(bar.attributes.get('style')!.split('; ').map(pair => pair.split(': ')));
    expect(parseFloat(dimensions.bottom)).toBeCloseTo(100 * index / 3);
    expect(parseFloat(dimensions.height)).toBeCloseTo(100 / 3);
    expect(dimensions.width).toBe('10%');
  }
  expect(view.content.all(element => element.tag === 'pattern')).toHaveLength(0);
});

test('keeps coordinated performance failures under the shared count chart outcome styling', async () => {
  const data = snapshot();
  const group = data.trends.fullRegressions[0];
  const first = group.observations[0];
  const performance = { passed: 1, failed: 1, 'not-assessed': 0 };
  group.observations.push({ ...first, regressionId: uuid(20), startedAt: date(25), finishedAt: date(25),
    functional: { ...first.functional, executionId: uuid(21) },
    performance: { ...first.performance, executionId: uuid(22), recordedOutcomes: performance, trendOutcomes: performance } });
  group.completeObservations = 2;
  const view = await render(data, '?capability=full-regression');
  const performanceChart = view.content.all(element => element.className === 'trend-chart')[1];
  expect(performanceChart.all(element => element.className === 'trend-bar-segment')
    .map(element => element.attributes.get('data-trend-outcome'))).toEqual(['passed', 'passed', 'failed']);
  expect(performanceChart.all(element => element.className === 'trend-key-swatch')
    .map(element => element.attributes.get('data-trend-outcome'))).toEqual(['passed', 'failed']);
});

test('uses a compact native full regression scope option without hiding the panel scope', async () => {
  const data = snapshot();
  const group = data.trends.fullRegressions[0];
  group.selectedFunctionalExecutions = 131;
  group.observations[0].functional.recordedOutcomes = { ...outcomes, passed: 110, 'expected-failure': 7, failed: 14 };
  group.observations[0].functional.trendOutcomes = group.observations[0].functional.recordedOutcomes;
  const view = await render(data, '?capability=full-regression');
  expect(view.scope.children).toHaveLength(1);
  expect((view.scope.children[0] as Element).textContent).toBe('131 executions + 2 workloads');
  expect(view.content.textContent).toContain('Full regression · 131 executions + 2 workloads');
});

test('keeps three tablet metric columns and switches to compact label/value rows on phones', () => {
  expect(css).toMatch(/\.trend-metrics\s*\{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  expect(css).not.toMatch(/\.trend-metrics\s*\{[^}]*grid-template-columns: repeat\(2,/);
  const phone = css.slice(css.indexOf('@media (max-width: 680px)'));
  expect(phone).toMatch(/\.trend-metrics\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  expect(phone).toMatch(/\.trend-metric\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) auto/);
  expect(phone).toMatch(/\.trend-metric-label\s*\{[^}]*grid-column: 1/);
  expect(phone).toMatch(/\.trend-metric strong\s*\{[^}]*grid-column: 2/);
  expect(css.slice(css.indexOf('@media (max-width: 340px)'))).toMatch(/\.trend-metric\s*\{[^}]*display: flex/);
});

test('keeps the observation caption full width and wraps exact result phrases rather than splitting values', async () => {
  const data = snapshot();
  const group = data.trends.fullRegressions[0];
  group.selectedFunctionalExecutions = 131;
  group.observations[0].functional.recordedOutcomes = { ...outcomes, passed: 110, 'expected-failure': 7, failed: 14 };
  group.observations[0].functional.trendOutcomes = group.observations[0].functional.recordedOutcomes;
  const view = await render(data, '?capability=full-regression');
  const table = view.content.all(element => element.tag === 'table')[0];
  expect(table.all(element => element.tag === 'caption')[0].textContent).toBe('Recorded observations · latest first');
  expect(table.all(element => element.className === 'trend-result-part').map(element => element.textContent.replace(/\s+/g, ' ').trim()))
    .toEqual(['Functional: 110 passed', '· 7 verified expected failures', '· 14 failed', 'Performance: 2 passed']);
  expect(css).toMatch(/\.trend-table caption\s*\{[^}]*display: block;[^}]*width: 100%/);
  expect(css).toMatch(/\.trend-result-part\s*\{[^}]*position: relative;[^}]*max-width: 100%/);
  expect(css).toMatch(/\.trend-result-line\s*\{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*overflow: hidden/);
  expect(css).toMatch(/\.trend-result-separator\s*\{[^}]*position: absolute;[^}]*inset-inline-end: 100%/);
  expect(table.all(element => element.className === 'trend-result-separator').map(element => element.attributes.get('aria-hidden'))).toEqual(['true', 'true']);
});

test('keeps performance result phrases together with decorative wrap-safe separators', async () => {
  const view = await render(snapshot(), '?capability=api-performance');
  const first = view.content.all(element => element.className === 'trend-result-line')[0];
  const parts = first.all(element => element.className === 'trend-result-part');
  expect(parts.map(part => part.textContent.replace(/\s+/g, ' ').trim())).toEqual([
    'Average 10 ms', '· p95 15 ms', '· p99 23 ms', '· 9.89 req/s',
  ]);
  const separators = first.all(element => element.className === 'trend-result-separator');
  expect(separators).toHaveLength(3);
  expect(separators.every(separator => separator.attributes.get('aria-hidden') === 'true')).toBe(true);
  expect(parts[0].all(element => element.className === 'trend-result-separator')).toHaveLength(0);
});

test('distinguishes latency series by dash patterns rather than failure colours', async () => {
  const data = snapshot();
  data.trends.performance[0].observations.splice(1, 1);
  const view = await render(data, '?capability=api-performance');
  const lines = view.content.all(element => element.tag === 'polyline');
  expect(lines.map(item => item.attributes.get('stroke-dasharray'))).toEqual(['none', '7 4', '2 4', 'none']);
  const legendLines = view.content.all(element => element.attributes.get('class') === 'trend-key-swatch')
    .flatMap(element => element.all(child => child.tag === 'line'));
  expect(legendLines.map(item => item.attributes.get('stroke-dasharray'))).toEqual(['none', '6 3', '2 4', 'none']);
  // Three complete 6px dashes and two 3px gaps fill the 24px swatch exactly,
  // while the plotted p95 series retains its original 7px / 4px rhythm.
  expect(css).toMatch(/\.trend-key-swatch\s*\{[^}]*width: 24px/);
  expect(legendLines[1].attributes.get('x1')).toBe('0');
  expect(legendLines[1].attributes.get('x2')).toBe('48');
  expect(lines.map(item => item.attributes.get('stroke'))).toEqual(['var(--colour-charcoal)', 'var(--colour-muted)', 'var(--colour-charcoal)', 'var(--colour-charcoal)']);
});

test('omits redundant trailing observation dividers across desktop and mobile layouts', () => {
  expect(css).toMatch(/\.trend-table tbody tr:last-child td\s*\{[^}]*border-bottom: 0/);
  expect(css).toMatch(/\.trend-table tbody tr:last-child\s*\{[^}]*border-bottom: 0/);
});

// Deterministic viewport, animation-frame and reduced-motion controls. The
// presentation harness does not require installed browser binaries.
function motionHarness(reduced = false, failObserve = false) {
  const frames = new Map<number, (timestamp: number) => void>();
  const listeners = new Set<(event: { matches: boolean }) => void>();
  let nextFrame = 0;
  const preference = {
    matches: reduced,
    addEventListener: (_event: string, callback: (event: { matches: boolean }) => void) => listeners.add(callback),
    removeEventListener: (_event: string, callback: (event: { matches: boolean }) => void) => listeners.delete(callback),
  };
  type Entry = { target: Element; isIntersecting: boolean };
  class Observer {
    observed = new Set<Element>();
    disconnected = false;
    constructor(readonly callback: (entries: Entry[]) => void) { observers.push(this); }
    observe(target: Element) {
      this.observed.add(target);
      if (failObserve) throw new Error('Observer unavailable');
    }
    unobserve(target: Element) { this.observed.delete(target); }
    disconnect() { this.disconnected = true; this.observed.clear(); }
    intersect(target: Element, isIntersecting = true) {
      this.callback([{ target, isIntersecting }]);
    }
  }
  const observers: Observer[] = [];
  return {
    browser: {
      matchMedia: () => preference,
      IntersectionObserver: Observer,
      requestAnimationFrame: (callback: (timestamp: number) => void) => {
        frames.set(++nextFrame, callback);
        return nextFrame;
      },
      cancelAnimationFrame: (id: number) => frames.delete(id),
    },
    observers, frames, listeners,
    tick(timestamp: number) {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback(timestamp);
    },
    reduce() {
      preference.matches = true;
      for (const listener of [...listeners]) listener({ matches: true });
    },
  };
}

const metric = (view: Awaited<ReturnType<typeof render>>, label: string) => view.content.all(element =>
  element.className === 'trend-metric' && element.textContent.includes(label))[0];
const counter = (tile: Element) => tile.all(element => element.tag === 'strong')[0];
const drawing = (stage: Element) => stage.all(element =>
  element.className.startsWith('trend-chart-series '))[0];

test('animates only visible numeric metrics over 2.5 seconds, keeping accessible recorded values and fixed denominators', async () => {
  const motion = motionHarness();
  const view = await render(snapshot(), '', 'localhost', 200, motion.browser);
  const tile = metric(view, 'Complete observations');
  const count = counter(tile);
  expect(count.textContent).toBe('2/3');
  expect(count.attributes.get('aria-hidden')).toBe('true');
  const accessible = tile.all(element => element.className === 'visually-hidden')[0];
  expect(accessible.textContent).toBe('2/3');
  const observer = motion.observers[0];
  observer.intersect(tile, false);
  expect(count.textContent).toBe('2/3');
  observer.intersect(tile);
  expect(count.textContent).toBe('0/3');
  expect(accessible.textContent).toBe('2/3');
  motion.tick(100);
  motion.tick(1350);
  expect(count.textContent).toBe('1/3');
  motion.tick(2600);
  expect(count.textContent).toBe('2/3');
  expect(motion.frames.size).toBe(0);
  expect(observer.observed.has(tile)).toBe(false);
  observer.intersect(tile);
  expect(count.textContent).toBe('2/3');
});

test('raises entire stacked bars from the bottom without animating gridlines or evidence gaps', async () => {
  const motion = motionHarness();
  const view = await render(snapshot(), '', 'localhost', 200, motion.browser);
  const stage = view.content.all(element => element.className === 'trend-chart-stage')[0];
  const series = drawing(stage);
  const grid = stage.all(element => element.attributes.get('class') === 'trend-chart-gridlines')[0];
  expect(series.className).toContain('trend-chart-series-bars');
  expect(series.all(element => element.className === 'trend-bar-segment')).toHaveLength(4);
  expect(grid.all(element => element.attributes.get('class') === 'trend-gap')).toHaveLength(1);
  expect(series.attributes.get('data-trend-motion')).toBeUndefined();
  const observer = motion.observers[0];
  expect(observer.observed.has(stage)).toBe(true);
  expect(observer.observed.has(series)).toBe(false);
  observer.intersect(stage);
  expect(series.attributes.get('data-trend-motion')).toBe('playing');
  expect(grid.attributes.get('data-trend-motion')).toBeUndefined();
  series.emit('animationend');
  expect(series.attributes.get('data-trend-motion')).toBe('complete');
  expect(css).toMatch(/@keyframes trend-bars-rise\s*\{[\s\S]*?height: 0[\s\S]*?height: 100%/);
  expect(css).toMatch(/\.trend-chart-series-bars\[data-trend-motion="playing"\]\s*\{[^}]*2\.5s/);
});

test('reveals only performance series left to right and restores final state on reduced motion changes', async () => {
  const motion = motionHarness();
  const view = await render(snapshot(), '?capability=api-performance', 'localhost', 200, motion.browser);
  const stages = view.content.all(element => element.className === 'trend-chart-stage');
  expect(stages).toHaveLength(2);
  const observer = motion.observers[0];
  for (const stage of stages) {
    const series = drawing(stage);
    expect(series.className).toContain('trend-chart-series-lines');
    expect(series.all(element => element.tag === 'polyline')).toHaveLength(0);
    expect(series.attributes.get('data-trend-motion')).toBeUndefined();
    observer.intersect(stage);
    expect(series.attributes.get('data-trend-motion')).toBe('playing');
  }
  const tile = metric(view, 'Latest response check pass rate');
  observer.intersect(tile);
  expect(counter(tile).textContent).toBe('0%');
  motion.reduce();
  expect(counter(tile).textContent).toBe('100%');
  for (const stage of stages) expect(drawing(stage).attributes.get('data-trend-motion')).toBe('complete');
  expect(observer.disconnected).toBe(true);
  expect(motion.frames.size).toBe(0);
  expect(motion.listeners.size).toBe(0);
  expect(css).toContain('animation: trend-lines-reveal 2.5s');
  expect(css).toContain('clip-path: inset(-4px 100% -4px -4px)');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
});

test('cancels old animations on selection changes and never animates dates or restarts completed charts on pagination', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations = Array.from({ length: 7 }, (_, index) => observation(index + 1));
  group.completeObservations = 7;
  const motion = motionHarness();
  const view = await render(data, '', 'localhost', 200, motion.browser);
  const observer = motion.observers[0];
  const stage = view.content.all(element => element.className === 'trend-chart-stage')[0];
  observer.intersect(stage);
  drawing(stage).emit('animationcancel');
  expect(drawing(stage).attributes.get('data-trend-motion')).toBe('complete');
  view.content.all(element => element.tag === 'button')[1].click();
  expect(view.content.all(element => element.className === 'trend-chart-stage')[0]).toBe(stage);
  expect(drawing(stage).attributes.get('data-trend-motion')).toBe('complete');
  expect(motion.observers).toHaveLength(1);
  const tile = metric(view, 'Complete observations');
  observer.intersect(tile);
  expect(counter(tile).textContent).toBe('0/7');
  view.capability.change('api-performance');
  expect(counter(tile).textContent).toBe('7/7');
  expect(observer.disconnected).toBe(true);
  expect(motion.frames.size).toBe(0);
  expect(motion.observers).toHaveLength(2);
  const date = metric(view, 'Latest complete observation');
  expect(motion.observers[1].observed.has(date)).toBe(false);
});

test('keeps final metrics and graph geometry visible with reduced motion or unsuccessful viewport observation', async () => {
  for (const motion of [motionHarness(true), motionHarness(false, true)]) {
    const view = await render(snapshot(), '', 'localhost', 200, motion.browser);
    expect(view.status.textContent).toContain('Local preview — not published');
    expect(counter(metric(view, 'Complete observations')).textContent).toBe('2/3');
    const stage = view.content.all(element => element.className === 'trend-chart-stage')[0];
    expect(drawing(stage).attributes.get('data-trend-motion')).not.toBe('playing');
    expect(drawing(stage).all(element => element.className === 'trend-bar-segment')).toHaveLength(4);
    expect(motion.frames.size).toBe(0);
    expect(motion.listeners.size).toBe(0);
  }
});

test('keeps sparse functional summary metrics static with one or no comparable complete observations', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations.pop();
  group.completeObservations = 1;
  for (const complete of [1, 0]) {
    const motion = motionHarness();
    const view = await render(data, '', 'localhost', 200, motion.browser);
    expect(counter(metric(view, 'Complete observations')).textContent).toBe(complete === 1 ? '1/2' : '0/1');
    expect(counter(metric(view, 'Evidence gaps')).textContent).toBe('1');
    expect(counter(metric(view, 'Passed / selected')).textContent).toBe(complete === 1 ? '2/3' : 'Not recorded');
    expect(view.content.textContent).toContain(complete === 1 ? 'Only one complete observation' : 'No complete observations');
    expect(view.content.textContent).toContain('Recorded observations');
    expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
    expect(motion.observers).toHaveLength(0);
    expect(motion.frames.size).toBe(0);
    expect(motion.listeners.size).toBe(0);
    group.observations = group.observations.filter(entry => !entry.eligibleForTrend);
    group.completeObservations = 0;
  }
});

test('keeps single-observation performance reliability and threshold metrics static', async () => {
  const data = snapshot();
  const group = data.trends.performance[0];
  group.observations.pop();
  group.completeObservations = 1;
  const motion = motionHarness();
  const view = await render(data, '?capability=api-performance', 'localhost', 200, motion.browser);
  expect(counter(metric(view, 'Complete observations')).textContent).toBe('1/2');
  expect(counter(metric(view, 'Evidence gaps')).textContent).toBe('1');
  expect(counter(metric(view, 'Latest request failure rate')).textContent).toBe('0%');
  expect(counter(metric(view, 'Latest response check pass rate')).textContent).toBe('100%');
  expect(counter(metric(view, 'Latest thresholds passed')).textContent).toBe('1/1');
  expect(view.content.textContent).toContain('Only one complete observation');
  expect(view.content.textContent).toContain('p95 15 ms');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(motion.observers).toHaveLength(0);
  expect(motion.frames.size).toBe(0);
  expect(motion.listeners.size).toBe(0);
  view.workload.change('product-details');
  expect(counter(metric(view, 'Latest response check pass rate')).textContent).toBe('100%');
  expect(view.content.textContent).toContain('p95 35 ms');
  expect(motion.observers).toHaveLength(0);
});

test('stops active animations when switching to sparse full regression and preserves multi-observation animation on return', async () => {
  const motion = motionHarness();
  const view = await render(snapshot(), '', 'localhost', 200, motion.browser);
  const tile = metric(view, 'Complete observations');
  const observer = motion.observers[0];
  observer.intersect(tile);
  expect(counter(tile).textContent).toBe('0/3');
  view.capability.change('full-regression');
  view.environment.change('local');
  expect(observer.disconnected).toBe(true);
  expect(counter(tile).textContent).toBe('2/3');
  expect(counter(metric(view, 'Complete observations')).textContent).toBe('1/1');
  expect(counter(metric(view, 'Evidence gaps')).textContent).toBe('0');
  expect(view.content.textContent).toContain('Only one complete observation');
  expect(view.content.textContent).toContain('View regression');
  expect(view.content.all(element => element.className === 'trend-chart')).toHaveLength(0);
  expect(motion.observers).toHaveLength(1);
  expect(motion.frames.size).toBe(0);
  view.capability.change('standalone-ui');
  expect(motion.observers).toHaveLength(2);
  const restored = metric(view, 'Complete observations');
  motion.observers[1].intersect(restored);
  expect(counter(restored).textContent).toBe('0/3');
  motion.tick(100);
  motion.tick(2600);
  expect(counter(restored).textContent).toBe('2/3');
});


function windowObservation(index: number, gap = false) {
  const timestamp = new Date(Date.UTC(2026, 11, index, 10)).toISOString();
  return { ...observation(1, 'github-actions', gap), executionId: uuid(index),
    startedAt: timestamp, finishedAt: timestamp };
}

test('windows the latest ten chart observations independently of the five-row table', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations = Array.from({ length: 23 }, (_, i) => windowObservation(i + 1, i === 3 || i === 14));
  group.completeObservations = 21;
  const view = await render(data);
  const buttons = () => view.content.all(element => element.tag === 'button');
  const chartButtons = () => buttons().filter(button => button.attributes.get('aria-label')?.includes('chart observations'));
  const axis = () => view.content.all(element => element.className === 'trend-x-axis')[0].textContent;
  const bars = () => view.content.all(element => element.className === 'trend-bar-segment');
  const gaps = () => view.content.all(element => element.attributes.get('class') === 'trend-gap');
  const links = () => view.content.all(element => element.tag === 'a').map(element => element.href);
  const [older, newer] = chartButtons();
  expect(view.content.textContent).toContain('Chart observations 14–23 of 23');
  expect(axis()).toMatch(/14 Dec.*23 Dec/);
  expect(bars()).toHaveLength(18);
  expect(gaps()).toHaveLength(1);
  expect(newer.disabled).toBe(true);
  expect(view.content.textContent).toContain('21/23');
  const firstLinks = links();
  older.click();
  expect(view.content.textContent).toContain('Chart observations 4–13 of 23');
  expect(axis()).toMatch(/4 Dec.*13 Dec/);
  expect(bars()).toHaveLength(18);
  expect(gaps()).toHaveLength(1);
  older.click();
  expect(axis()).toMatch(/1 Dec.*3 Dec/);
  expect(bars()).toHaveLength(6);
  expect(older.disabled).toBe(true);
  expect(newer.focused).toBe(true);
  expect(links()).toEqual(firstLinks);
  buttons().find(button => button.attributes.get('aria-label') === 'Next observations')!.click();
  expect(links()).not.toEqual(firstLinks);
  expect(view.content.textContent).toContain('Chart observations 1–3 of 23');
  newer.click();
  newer.click();
  expect(view.content.textContent).toContain('Chart observations 14–23 of 23');
  expect(newer.disabled).toBe(true);
  expect(older.focused).toBe(true);
  view.environment.change('local');
  view.environment.change('ci');
  expect(view.content.textContent).toContain('Chart observations 14–23 of 23');
});

test('shows actual gaps even when the latest chart window contains no complete observations', async () => {
  const data = snapshot();
  const group = data.trends.functional[0];
  group.observations = Array.from({ length: 12 }, (_, i) => windowObservation(i + 1, i >= 2));
  group.completeObservations = 2;
  const view = await render(data);
  expect(view.content.textContent).toContain('No complete observations in this chart window.');
  expect(view.content.all(element => element.attributes.get('class') === 'trend-gap')).toHaveLength(10);
  expect(view.content.all(element => element.className === 'trend-bar-segment')).toHaveLength(0);
  view.content.all(element => element.attributes.get('aria-label') === 'Older chart observations')[0].click();
  expect(view.content.all(element => element.className === 'trend-bar-segment')).toHaveLength(4);
  expect(view.content.textContent).not.toContain('No complete observations in this chart window.');
});

test('keeps regression component charts in the same observation window', async () => {
  const data = snapshot();
  const group = data.trends.fullRegressions[0];
  const first = group.observations[0];
  group.observations = Array.from({ length: 11 }, (_, i) => {
    const timestamp = windowObservation(i + 1).finishedAt;
    return { ...first, regressionId: uuid(100 + i), startedAt: timestamp, finishedAt: timestamp };
  });
  group.completeObservations = 11;
  const view = await render(data, '?capability=full-regression');
  const axes = () => view.content.all(element => element.className === 'trend-x-axis').map(axis => axis.textContent);
  expect(axes()).toHaveLength(2);
  expect(axes()[0]).toMatch(/2 Dec.*11 Dec/);
  expect(axes()[1]).toBe(axes()[0]);
  view.content.all(element => element.attributes.get('aria-label') === 'Older chart observations')[0].click();
  expect(axes()[0]).toContain('1 Dec');
  expect(axes()[1]).toBe(axes()[0]);
  expect(view.content.textContent).toContain('Only one complete observation in this chart window.');
});

test('keeps performance chart scales and summary stable across windows and resets on workload change', async () => {
  const data = snapshot();
  const group = data.trends.performance[0];
  const first = group.observations[0];
  group.observations = Array.from({ length: 12 }, (_, i) => {
    const observation = windowObservation(i + 1);
    return { ...observation, workloads: first.workloads.map(item => ({
      ...item, trendMetrics: { ...item.trendMetrics!, responseTime: {
        ...item.trendMetrics!.responseTime, p99Ms: i === 0 ? 100 : 23,
      } },
    })) };
  });
  group.completeObservations = 12;
  const view = await render(data, '?capability=api-performance');
  const axes = () => view.content.all(element => element.className === 'trend-y-axis').map(axis => axis.textContent);
  const original = axes();
  expect(original[0]).toContain('100');
  expect(view.content.textContent).toContain('Chart observations 3–12 of 12');
  view.content.all(element => element.attributes.get('aria-label') === 'Older chart observations')[0].click();
  expect(view.content.textContent).toContain('Chart observations 1–2 of 12');
  expect(axes()).toEqual(original);
  view.workload.change('product-details');
  expect(view.content.textContent).toContain('Chart observations 3–12 of 12');
});
