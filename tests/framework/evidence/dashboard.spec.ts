import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

import { expect, test } from '@playwright/test';

import type { FullRegressionDashboardGroup, FullRegressionSummary, RegressionCapabilitySummary } from '../../../evidence/dashboard/build-regression-dashboard';
import { buildDashboard } from '../../../evidence/dashboard/build-dashboard';
import type {
  AggregatedExecutionEvidence,
  BrowserStackExecutionSummary,
  ExecutionSummary,
  FunctionalCapabilitySummary,
  SelectedFunctionalExecution,
  PerformanceExecutionSummary,
  PlaywrightExecutionSummary,
} from '../../../evidence/aggregation/types';
import type { PerformanceResponseTimeSeries, PerformanceResult, ResponseTimeInterval } from '../../../evidence/types/performance-result';
import type { CoverageCounts } from '../../../evidence/validation/inventory-coverage';
import { createBrowserStackEvidence } from './fixtures/browserstack-evidence';
import { createPerformanceEvidence } from './fixtures/performance-evidence';
import { createPlaywrightEvidence } from './fixtures/playwright-evidence';

const timestamp = '2026-12-23T12:00:00Z';
const complete: CoverageCounts = { expected: 1, complete: 1, partial: 0, missing: 0, completeness: 'complete' };
const missing: CoverageCounts = { expected: 1, complete: 0, partial: 0, missing: 1, completeness: 'missing' };

function functional(): FunctionalCapabilitySummary {
  const fixture = createPlaywrightEvidence().capabilities[0].results[0];
  return {
    kind: 'functional', capabilityId: 'standalone-ui', coverage: { ...complete },
    selection: {
      projects: ['chromium'],
      logicalTests: [{
        testId: fixture.testId,
        file: fixture.file,
        titlePath: [...fixture.titlePath],
      }],
    },
    recordedResults: 1, attempts: 1, retries: 0,
    outcomes: { passed: 1, failed: 0, flaky: 0, 'expected-failure': 0,
      'unexpected-pass': 0, skipped: 0, 'timed-out': 0, interrupted: 0 },
  };
}

function playwright(id: string): PlaywrightExecutionSummary {
  const fixture = createPlaywrightEvidence();
  return {
    evidenceSchemaVersion: 1, executionId: id, source: 'playwright',
    executionStatus: 'completed', scope: fixture.scope,
    provenance: fixture.provenance, startedAt: fixture.startedAt,
    finishedAt: fixture.finishedAt, coverage: { ...complete }, capabilities: [functional()],
  };
}

function browserstack(id: string): BrowserStackExecutionSummary {
  const fixture = createBrowserStackEvidence();
  return {
    ...playwright(id), source: 'browserstack', scope: fixture.scope,
    provenance: fixture.provenance,
    capabilities: [{ ...functional(), selection: {
      ...functional().selection,
      projects: [fixture.scope.project],
    } }],
  };
}

function performance(id: string): PerformanceExecutionSummary {
  const fixture = createPerformanceEvidence();
  return {
    evidenceSchemaVersion: 1, executionId: id, source: 'k6',
    executionStatus: 'completed', scope: fixture.scope, provenance: fixture.provenance,
    startedAt: fixture.startedAt, finishedAt: fixture.finishedAt, coverage: { ...complete },
    capabilities: [{
      kind: 'performance', capabilityId: 'api-performance', coverage: { ...complete },
      outcomes: { passed: 1, failed: 0, 'not-assessed': 0 }, recordedResults: 1,
      scenarios: [{ scenario: 'catalogue-browsing', result: fixture.capabilities[0].results[0] }],
    }],
  };
}

function absent(id: string): PlaywrightExecutionSummary {
  const execution = playwright(id);
  execution.executionStatus = 'failed-to-start';
  execution.coverage = { ...missing };
  execution.capabilities[0] = {
    ...functional(), coverage: { ...missing }, recordedResults: 0, attempts: 0,
    outcomes: { ...functional().outcomes, passed: 0 },
  };
  return execution;
}

function dashboard(...executions: ExecutionSummary[]) {
  // Production inputs are already sorted by aggregateExecutionEvidence.
  const aggregation: AggregatedExecutionEvidence = { executions, capabilities: [] };
  return buildDashboard(aggregation, timestamp);
}

function groups(...executions: ExecutionSummary[]) {
  return dashboard(...executions).capabilities.find(entry => entry.capabilityId === 'standalone-ui')!.groups;
}

test.describe('Capability dashboard projection', () => {
  test('retains all six capability pages with empty histories', () => {
    const result = dashboard();
    expect(result.capabilities).toHaveLength(6);
    expect(result.capabilities.every(entry => entry.groups.length === 0)).toBe(true);
  });

  test('labels the default output as a versioned local preview', () => {
    expect(dashboard()).toMatchObject({ dashboardVersion: 1, mode: 'local-preview', generatedAt: timestamp });
  });

  test('selects a complete execution as both latest attempt and last complete', () => {
    expect(groups(playwright('one'))[0]).toMatchObject({
      latestAttemptId: 'one', lastCompleteId: 'one',
    });
  });

  test('preserves an older complete result alongside a newer incomplete attempt', () => {
    const [group] = groups(absent('latest'), playwright('baseline'));
    expect(group.latestAttemptId).toBe('latest');
    expect(group.lastCompleteId).toBe('baseline');
    expect(group.executions.map(entry => entry.executionId)).toEqual(['latest', 'baseline']);
  });

  test('does not invent a complete result where none exists', () => {
    expect(groups(absent('missing'))[0].lastCompleteId).toBeNull();
  });

  test('retains a complete failed assessment as the current complete evidence', () => {
    const failed = playwright('failed');
    failed.capabilities[0].outcomes.passed = 0;
    failed.capabilities[0].outcomes.failed = 1;
    expect(groups(failed, playwright('passed'))[0].lastCompleteId).toBe('failed');
  });

  test('requires completed execution status for a complete baseline', () => {
    const interrupted = playwright('interrupted');
    interrupted.executionStatus = 'interrupted';
    expect(groups(interrupted)[0].lastCompleteId).toBeNull();
  });

  test('requires complete overall scope, even when this capability is complete', () => {
    const partial = playwright('partial');
    partial.coverage = { expected: 2, complete: 1, partial: 0, missing: 1, completeness: 'partial' };
    expect(groups(partial)[0].lastCompleteId).toBeNull();
  });

  test('separates full and targeted executions and shows the full suite first', () => {
    const full = playwright('full');
    full.scope = { source: 'playwright', mode: 'full' };
    const result = groups(playwright('targeted'), full);
    expect(result.map(group => group.latestAttemptId)).toEqual(['full', 'targeted']);
  });

  test('groups equivalent targeted project and test selection order', () => {
    const one = playwright('one');
    one.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium', 'firefox'], testIds: ['a', 'b'] };
    const two = playwright('two');
    two.scope = { source: 'playwright', mode: 'targeted', projects: ['firefox', 'chromium'], testIds: ['b', 'a'] };
    expect(groups(one, two)).toHaveLength(1);
    expect(groups(one, two)[0].executions).toHaveLength(2);
  });

  test('does not merge distinct targeted test selections', () => {
    const one = playwright('one');
    const two = playwright('two');
    two.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'], testIds: ['another'] };
    expect(groups(one, two)).toHaveLength(2);
  });

  test('does not merge project-wide targets with a specified test selection', () => {
    const project = playwright('project');
    project.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'] };
    expect(groups(project, playwright('test'))).toHaveLength(2);
  });

  test('separates local and CI execution origins for identical scopes', () => {
    const ci = playwright('ci');
    ci.provenance = createBrowserStackEvidence().provenance;
    expect(groups(ci, playwright('local')).map(group => group.origin)).toEqual(['github-actions', 'local']);
  });

  test('separates standard and cloud browser execution sources', () => {
    expect(groups(browserstack('cloud'), playwright('local')).map(group => group.scope.source))
      .toEqual(['browserstack', 'playwright']);
  });

  test('separates different cloud browser selections', () => {
    const edge = browserstack('edge');
    edge.scope = { ...edge.scope, project: 'browserstack-edge-windows' };
    expect(groups(edge, browserstack('chrome'))).toHaveLength(2);
  });

  test('retains individual performance observations and thresholds', () => {
    const run = performance('performance');
    const group = dashboard(run).capabilities.find(entry => entry.capabilityId === 'api-performance')!.groups[0];
    expect(group.executions[0].result).toEqual(run.capabilities[0]);
    expect(group.scope.source).toBe('k6');
  });

  test('does not attribute an execution to unrelated capability pages', () => {
    const result = dashboard(playwright('ui'), performance('performance'));
    expect(result.capabilities.filter(entry => entry.groups.length).map(entry => entry.capabilityId))
      .toEqual(['standalone-ui', 'api-performance']);
  });

  test('preserves full provenance and returns independent copies', () => {
    const run = playwright('one');
    const group = groups(run)[0];
    expect(group.executions[0].provenance).toEqual(run.provenance);
    group.executions[0].result.coverage.complete = 0;
    expect(run.capabilities[0].coverage.complete).toBe(1);
  });

  test('uses the same freshness identity for subsequent runs in the same scope', () => {
    expect(groups(playwright('new'))[0].groupId).toBe(groups(playwright('old'))[0].groupId);
  });
});

// Exercise the actual shared browser script without requiring a browser or
// application services in the independent framework regression suite.
class ViewNode {
  className = '';
  text = '';
  children: (ViewNode | string)[] = [];
  dataset: Record<string, string> = {};
  open = false;
  hidden = false;
  disabled = false;
  value = '';
  id = '';
  href = '';
  focused = false;

  focus(): void { this.focused = true; }
  private attributes = new Map<string, string>();
  private listeners = new Map<string, (() => void | Promise<void>)[]>();
  private styleProperties = new Map<string, string>();
  style = {
    transform: '',
    setProperty: (name: string, value: string) => { this.styleProperties.set(name, value); },
    getPropertyValue: (name: string) => this.styleProperties.get(name) ?? '',
  };

  get textContent(): string {
    return this.text + this.children.map(child => typeof child === 'string' ? child : child.textContent).join(' ');
  }

  set textContent(value: string) {
    this.text = value;
    this.children = [];
  }

  append(...children: (ViewNode | string)[]): void { this.children.push(...children); }
  prepend(child: ViewNode): void { this.children.unshift(child); }
  replaceChildren(...children: (ViewNode | string)[]): void { this.text = ''; this.children = children; }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === 'class') this.className = value;
  }
  getAttribute(name: string): string | null { return this.attributes.get(name) ?? null; }

  addEventListener(event: string, listener: () => void | Promise<void>): void {
    const listeners = this.listeners.get(event) ?? [];
    listeners.push(listener);
    this.listeners.set(event, listeners);
  }

  async dispatch(event: string): Promise<void> {
    for (const listener of this.listeners.get(event) ?? []) await listener();
  }

  querySelectorAll(selector: string): ViewNode[] {
    return this.findClass(selector.slice(1));
  }

  querySelector(selector: string): ViewNode | undefined {
    if (selector === '[data-passed][data-total]') {
      if (this.dataset.passed !== undefined && this.dataset.total !== undefined) return this;
      for (const child of this.children) {
        if (typeof child !== 'string') {
          const match = child.querySelector(selector);
          if (match) return match;
        }
      }
      return undefined;
    }
    if (selector === '.result-bar span') {
      return this.findClass('result-bar')[0]?.children[0] as ViewNode | undefined;
    }
    return this.findClass(selector.slice(1))[0];
  }

  findClass(name: string): ViewNode[] {
    return [
      ...(this.className.split(' ').includes(name) ? [this] : []),
      ...this.children.flatMap(child => typeof child === 'string' ? [] : child.findClass(name)),
    ];
  }
}

async function renderView(
  projection: unknown,
  options: {
    capabilityId?: string;
    fullRegression?: boolean;
    search?: string;
    responseStatus?: number;
    hostname?: string;
    storage?: Map<string, string>;
    clipboardDenied?: boolean;
    reducedMotion?: boolean;
    observerUnavailable?: boolean;
    observerFails?: boolean;
    historicalResult?: { passed: number; total: number };
  } = {},
) {
  const root = new ViewNode();
  root.dataset.evidenceCapability = options.capabilityId ?? 'standalone-ui';
  const statusNode = new ViewNode();
  const content = new ViewNode();
  const recordedCards = new ViewNode();
  if (options.historicalResult) {
    const { passed, total } = options.historicalResult;
    const card = new ViewNode();
    card.className = 'result-card';
    const counter = new ViewNode();
    counter.dataset.passed = String(passed);
    counter.dataset.total = String(total);
    counter.textContent = `${passed}/${total}`;
    const track = new ViewNode();
    track.className = 'result-bar';
    const fill = new ViewNode();
    fill.style.setProperty('--result-width', `${passed / total * 100}%`);
    track.append(fill);
    card.append(counter, track);
    recordedCards.append(card);
  }
  const storage = options.storage ?? new Map<string, string>();
  Object.assign(root, {
    querySelector: (selector: string) => selector === '.evidence-status' ? statusNode : content,
  });
  const animationScript = readFileSync(resolve('docs/assets/js/portfolio.js'), 'utf8');
  const script = readFileSync(resolve('docs/assets/js/execution-evidence.js'), 'utf8');
  const responseStatus = options.responseStatus ?? 200;
  const clipboardWrites: string[] = [];
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let nextTimer = 0;
  function runTimers(): void {
    for (const [id, timer] of timers) {
      timers.delete(id);
      timer.callback();
    }
  }

  type ObservedEntry = { target: ViewNode; isIntersecting: boolean };
  const observed = new Set<ViewNode>();
  const intersectionCallbacks = new Map<ViewNode, (entries: ObservedEntry[]) => void>();
  class Observer {
    private targets = new Set<ViewNode>();
    constructor(private callback: (entries: ObservedEntry[]) => void) {}
    observe(target: ViewNode): void {
      if (options.observerFails) throw new Error('Observation failed');
      this.targets.add(target);
      observed.add(target);
      intersectionCallbacks.set(target, this.callback);
    }
    unobserve(target: ViewNode): void {
      this.targets.delete(target);
      observed.delete(target);
    }
    disconnect(): void {
      for (const target of this.targets) observed.delete(target);
      this.targets.clear();
    }
  }
  function intersect(target: ViewNode, isIntersecting: boolean): void {
    // Deliver even a stale entry to exercise the once-only state guard.
    intersectionCallbacks.get(target)?.([{ target, isIntersecting }]);
  }

  const frames: ((timestamp: number) => void)[] = [];
  function advanceFrame(timestamp: number): void {
    for (const callback of frames.splice(0)) callback(timestamp);
  }
  // Other presentation tests inspect the final values, not transitional
  // counter values. Animation-specific tests opt into normal motion.
  const motionListeners = new Set<(event: { matches: boolean }) => void>();
  const motionPreference = {
    matches: options.reducedMotion ?? true,
    addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => motionListeners.add(listener),
    removeEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => motionListeners.delete(listener),
  };
  function setReducedMotion(matches: boolean): void {
    motionPreference.matches = matches;
    for (const listener of [...motionListeners]) listener({ matches });
  }
  runInNewContext(`${animationScript}\n${script}`, {
    URL,
    URLSearchParams,
    matchMedia: () => motionPreference,
    IntersectionObserver: options.observerUnavailable ? undefined : Observer,
    requestAnimationFrame: (callback: (timestamp: number) => void) => frames.push(callback),
    document: {
      querySelector: (selector: string) => {
        if (selector === '[data-evidence-capability]') return options.fullRegression ? null : root;
        if (selector === '[data-full-regression]') return options.fullRegression ? root : null;
        return null;
      },
      querySelectorAll: (selector: string) => recordedCards.findClass(selector.slice(1)),
      createElement: () => new ViewNode(),
      createElementNS: () => new ViewNode(),
      createDocumentFragment: () => new ViewNode(),
      createTextNode: (text: string) => text,
    },
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    location: { hostname: options.hostname ?? '127.0.0.1', search: options.search ?? '' },
    navigator: { clipboard: {
      writeText: async (text: string) => {
        if (options.clipboardDenied) throw new Error('Clipboard access denied');
        clipboardWrites.push(text);
      },
    } },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    fetch: async () => ({
      status: responseStatus,
      ok: responseStatus === 200,
      json: async () => projection,
    }),
  });

  // Allow the fetch and JSON promises, rendering and fallback to settle.
  await new Promise<void>(done => setImmediate(done));
  return { statusNode, content, recordedCards, storage, clipboardWrites, timers, runTimers, observed, intersect, advanceFrame, frames, motionPreference, setReducedMotion };
}

function expectExecutionLink(details: ViewNode, runId: string, functional: boolean): void {
  const list = details.findClass('evidence-revisions')[0];
  const links = details.findClass('evidence-execution-link');
  expect(links).toHaveLength(1);
  const [link] = links;
  expect(link.textContent).toBe('View GitHub Actions execution');
  expect(link.href).toBe(`https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/${runId}`);
  expect((list.children.at(-1) as ViewNode).textContent).toBe('Git ref refs/heads/main');
  expect(details.children[1]).toBe(list);
  expect(details.children[2]).toBe(link);
  expect(details.open).toBe(false);
  if (functional) {
    const tests = details.findClass('evidence-test-identities');
    expect(tests).toHaveLength(1);
    expect(details.children[3]).toBe(tests[0]);
    expect(tests[0].open).toBe(false);
  } else {
    expect(details.findClass('evidence-test-identities')).toHaveLength(0);
    expect(details.children).toHaveLength(3);
  }
}

function inventorySelection(size: number): PlaywrightExecutionSummary {
  const run = playwright('selection');
  const result = run.capabilities[0];
  for (let i = 1; i < size; i++) {
    result.selection.logicalTests.push({
      testId: `fixture-test-${i}`,
      titlePath: [`Scenario ${i}`],
      file: i === 3 ? 'tests/ui/auth.spec.ts' : 'tests/ui/products.spec.ts',
    });
  }
  run.scope = {
    source: 'playwright', mode: 'targeted', projects: ['chromium'],
    testIds: result.selection.logicalTests.map(test => test.testId),
  };
  result.coverage = { expected: size, complete: size, partial: 0, missing: 0, completeness: 'complete' };
  run.coverage = { ...result.coverage };
  result.outcomes.passed = size;
  result.recordedResults = size;
  result.attempts = size;
  return run;
}

const defectUrl = 'https://github.com/AndrewDobbinsQA/playwright-automation/issues/24';

function projectResult(
  project: SelectedFunctionalExecution['project'],
  outcome: SelectedFunctionalExecution['outcome'],
  verifiedIssueUrls: string[] = [],
): SelectedFunctionalExecution {
  return { project, outcome, verifiedIssueUrls };
}

function projectedSelection(selections: SelectedFunctionalExecution[][]): PlaywrightExecutionSummary {
  const run = inventorySelection(selections.length);
  run.scope = { source: 'playwright', mode: 'full' };
  const result = run.capabilities[0];
  result.selection.logicalTests.forEach((test, index) => {
    test.executions = selections[index];
  });
  const executions = selections.flat();
  result.selection.projects = [...new Set(executions.map(entry => entry.project))];
  for (const key of Object.keys(result.outcomes) as (keyof typeof result.outcomes)[]) {
    result.outcomes[key] = executions.filter(entry => entry.outcome === key).length;
  }
  const missingCount = executions.filter(entry => entry.outcome === null).length;
  const partial = result.outcomes.skipped + result.outcomes.interrupted;
  const assessed = executions.length - missingCount - partial;
  result.coverage = {
    expected: executions.length, complete: assessed, partial, missing: missingCount,
    completeness: assessed === executions.length ? 'complete' :
      assessed + partial > 0 ? 'partial' : 'missing',
  };
  run.coverage = { ...result.coverage };
  result.recordedResults = executions.length - missingCount;
  result.attempts = result.recordedResults;
  return run;
}

test.describe('Capability dashboard presentation behaviour', () => {
  test('renders a private preview without depending on a historical disclosure', async () => {
    const view = await renderView(dashboard(playwright('one')));
    expect(view.statusNode.textContent).toContain('Local preview — not published');
    expect(view.content.textContent).toContain('Passed / selected executions');
    expect(view.content.textContent).toContain('1/1');
  });

  test('animates each dynamically inserted result bar once when it enters the viewport', async () => {
    const full = playwright('full');
    full.scope = { source: 'playwright', mode: 'full' };
    const view = await renderView(dashboard(playwright('targeted'), full), { reducedMotion: false });
    const first = view.content.findClass('result-bar')[0];
    expect(view.content.findClass('result-bar')).toHaveLength(1);
    expect(view.observed).toEqual(new Set([first]));
    expect(first.dataset.animationState).toBe('pending');
    view.intersect(first, false);
    expect(first.dataset.animationState).toBe('pending');
    view.intersect(first, true);
    expect(first.dataset.animationState).toBe('playing');
    expect(view.observed.has(first)).toBe(false);
    view.advanceFrame(0);
    view.advanceFrame(2500);
    expect(first.dataset.animationState).toBe('complete');
    const targeted = view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'targeted')!;
    await targeted.dispatch('click');
    const second = view.content.findClass('result-bar')[0];
    expect(second).not.toBe(first);
    expect(second.dataset.animationState).toBe('pending');
    view.intersect(second, true);
    expect(second.dataset.animationState).toBe('playing');
    view.advanceFrame(3000);
    view.advanceFrame(5500);
    expect(second.dataset.animationState).toBe('complete');
    const fullChoice = view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'full')!;
    await fullChoice.dispatch('click');
    expect(view.content.findClass('result-bar')[0]).toBe(first);
    view.intersect(first, true);
    expect(view.frames).toHaveLength(0);
    expect(view.observed.size).toBe(0);
  });

  test('animates the visible count and correct fill together over 2.5 seconds', async () => {
    const run = inventorySelection(4);
    run.capabilities[0].outcomes.passed = 3;
    run.capabilities[0].outcomes.failed = 1;
    const view = await renderView(dashboard(run), { reducedMotion: false });
    const bar = view.content.findClass('result-bar')[0];
    const fill = bar.children[0] as ViewNode;
    const counter = view.content.findClass('evidence-result-count')[0];
    const accessibleCount = view.content.findClass('visually-hidden')[0];
    expect(fill.style.getPropertyValue('--result-width')).toBe('75%');
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(counter.getAttribute('aria-hidden')).toBe('true');
    expect(counter.textContent).toBe('0/4');
    expect(accessibleCount.textContent).toBe('3 out of 4');
    view.intersect(bar, true);
    view.advanceFrame(10);
    expect(fill.style.transform).toBe('scaleX(0)');
    view.advanceFrame(1260);
    expect(counter.textContent).toBe('2/4');
    expect(fill.style.transform).toBe('scaleX(0.875)');
    expect(accessibleCount.textContent).toBe('3 out of 4');
    expect(fill.style.getPropertyValue('--result-width')).toBe('75%');
    view.advanceFrame(2510);
    expect(counter.textContent).toBe('3/4');
    expect(fill.style.transform).toBe('scaleX(1)');
    expect(view.frames).toHaveLength(0);
    expect(bar.dataset.animationState).toBe('complete');
  });

  test('shares the same animation timing for historical and dynamic results', async () => {
    const view = await renderView(dashboard(playwright('one')), {
      reducedMotion: false, historicalResult: { passed: 8, total: 10 },
    });
    const historicalBar = view.recordedCards.findClass('result-bar')[0];
    const dynamicBar = view.content.findClass('result-bar')[0];
    const historicalCount = view.recordedCards.querySelector('[data-passed][data-total]')!;
    const dynamicCount = view.content.findClass('evidence-result-count')[0];
    expect(historicalCount.textContent).toBe('0/10');
    expect(dynamicCount.textContent).toBe('0/1');
    view.intersect(historicalBar, true);
    view.intersect(dynamicBar, true);
    view.advanceFrame(0);
    view.advanceFrame(1250);
    expect(historicalCount.textContent).toBe('7/10');
    expect((historicalBar.children[0] as ViewNode).style.transform)
      .toBe((dynamicBar.children[0] as ViewNode).style.transform);
    view.advanceFrame(2500);
    expect(dynamicCount.textContent).toBe('1/1');
    expect(historicalCount.textContent).toBe('8/10');
    expect(view.frames).toHaveLength(0);
  });

  test('finishes an active animation immediately when reduced motion is enabled', async () => {
    const view = await renderView(dashboard(playwright('one')), { reducedMotion: false });
    const bar = view.content.findClass('result-bar')[0];
    view.intersect(bar, true);
    view.advanceFrame(0);
    view.motionPreference.matches = true;
    view.advanceFrame(50);
    expect(view.content.findClass('evidence-result-count')[0].textContent).toBe('1/1');
    expect((bar.children[0] as ViewNode).style.transform).toBe('scaleX(1)');
    expect(view.frames).toHaveLength(0);
  });

  test('keeps a zero-pass result at zero width', async () => {
    const view = await renderView(dashboard(absent('zero')), { reducedMotion: false });
    const bar = view.content.findClass('result-bar')[0];
    view.intersect(bar, true);
    expect((bar.children[0] as ViewNode).style.getPropertyValue('--result-width')).toBe('0%');
    expect(view.content.findClass('result-total')[0].textContent).toContain('0/1');
  });

  for (const options of [
    { reducedMotion: true },
    { observerUnavailable: true },
    { observerFails: true },
  ]) {
    test(`preserves the final result without animation when ${Object.keys(options)[0]}`, async () => {
      const view = await renderView(dashboard(playwright('one')), { reducedMotion: false, ...options });
      const bar = view.content.findClass('result-bar')[0];
      expect(view.observed.size).toBe(0);
      expect(bar.dataset.animationState).not.toBe('pending');
      expect(bar.dataset.animationState).not.toBe('playing');
      expect((bar.children[0] as ViewNode).style.getPropertyValue('--result-width')).toBe('100%');
      expect(view.content.findClass('result-total')[0].textContent).toContain('1/1');
    });
  }

  test('labels full suite and targeted histories separately', async () => {
    const full = playwright('full');
    full.scope = { source: 'playwright', mode: 'full' };
    const view = await renderView(dashboard(playwright('targeted'), full));
    expect(view.content.textContent).toContain('Full suite evidence');
    expect(view.content.textContent).toContain('Targeted execution evidence');
    expect(view.content.findClass('evidence-card')).toHaveLength(1);
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('Full configured suite');
    const targeted = view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'targeted')!;
    await targeted.dispatch('click');
    expect(targeted.getAttribute('aria-pressed')).toBe('true');
    expect(view.content.findClass('evidence-card')).toHaveLength(1);
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('Targeted execution');
    expect(view.content.findClass('evidence-card')[0].textContent).not.toContain('Full configured suite');
  });

  for (const capabilityId of [
    'standalone-ui', 'standalone-api', 'standalone-database',
    'combined-ui-api', 'combined-ui-api-database', 'api-performance',
  ]) {
    test(`provides only the applicable overview cards for ${capabilityId}`, async () => {
      const view = await renderView(dashboard(), { capabilityId });
      const cloud = ['standalone-ui', 'combined-ui-api-database'].includes(capabilityId);
      const cards = view.content.findClass('evidence-source-card');
      expect(cards.map(card => card.dataset.lane)).toEqual(cloud ? ['local', 'ci', 'cloud'] : ['local', 'ci']);
      expect(view.content.findClass(cloud ? 'evidence-overview-3' : 'evidence-overview-2')).toHaveLength(1);
      expect(view.content.findClass('evidence-card')).toHaveLength(0);
    });
  }

  test('uses identical empty overview states and only applicable scope navigation', async () => {
    const view = await renderView(dashboard());
    const cards = view.content.findClass('evidence-source-card');
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.findClass('evidence-source-availability')[0].textContent).toBe('Awaiting evidence');
      expect(card.findClass('evidence-source-date')[0].textContent).toBe('Not recorded');
      expect(card.findClass('result-bar')).toHaveLength(0);
    }
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(2);
    await cards[1].dispatch('click');
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(2);
    await cards[2].dispatch('click');
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(0);
    expect(view.content.findClass('evidence-cloud-scope')[0].textContent).toBe('Targeted execution evidence');
  });

  test('does not promote a targeted pass into a full regression overview', async () => {
    const view = await renderView(dashboard(playwright('targeted')));
    const local = view.content.findClass('evidence-source-card')[0];
    expect(local.textContent).toContain('Evidence available');
    expect(local.textContent).toContain('Latest recorded execution');
    expect(local.textContent).toContain('Finished at');
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('Execution completed at');
    expect(view.content.textContent).not.toContain(' UTC');
    expect(local.textContent).not.toContain('1/1');
    expect(local.textContent).not.toContain('targeted scope');
    expect(local.findClass('result-bar')).toHaveLength(0);
    expect(local.getAttribute('aria-pressed')).toBe('true');
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('1/1');
    const full = view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'full')!;
    await full.dispatch('click');
    expect(view.content.findClass('evidence-source-panel')[0].textContent).toContain('No full regression evidence recorded');
    await view.content.findClass('evidence-source-card')[1].dispatch('click');
    expect(local.getAttribute('aria-pressed')).toBe('false');
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(2);
    expect(view.content.findClass('evidence-source-panel')[0].textContent)
      .toContain('No full regression evidence recorded');
    const targeted = view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'targeted')!;
    await targeted.dispatch('click');
    expect(view.content.findClass('evidence-source-panel')[0].textContent)
      .toContain('No targeted execution evidence recorded');
  });

  test('prefers the complete CI regression and preserves separate local evidence', async () => {
    const local = inventorySelection(2);
    local.scope = { source: 'playwright', mode: 'full' };
    const ci = inventorySelection(4);
    ci.executionId = 'ci';
    ci.scope = { source: 'playwright', mode: 'full' };
    ci.provenance = {
      ...ci.provenance, origin: 'github-actions', workflow: 'Regression',
      runId: '1234', runAttempt: 1, ref: 'refs/heads/main', eventName: 'workflow_dispatch',
    };
    const view = await renderView(dashboard(ci, local));
    const [localCard, ciCard] = view.content.findClass('evidence-source-card');
    expect(localCard.textContent).toContain('Evidence available');
    expect(ciCard.textContent).toContain('Evidence available');
    expect(localCard.textContent).not.toContain('2/2');
    expect(ciCard.textContent).not.toContain('4/4');
    expect(ciCard.getAttribute('aria-pressed')).toBe('true');
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('Playwright · CI');
    expect(view.content.findClass('evidence-result-count')[0].textContent).toBe('4/4');
    await localCard.dispatch('click');
    expect(localCard.getAttribute('aria-pressed')).toBe('true');
    expect(ciCard.getAttribute('aria-pressed')).toBe('false');
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('Playwright · Local');
    expect(view.content.findClass('evidence-result-count')[0].textContent).toBe('2/2');
    expect(view.content.findClass('evidence-card')).toHaveLength(1);
  });

  test('shows the newest attempt in the overview without replacing the complete full regression', async () => {
    const full = inventorySelection(3);
    full.scope = { source: 'playwright', mode: 'full' };
    const incomplete = absent('interrupted');
    incomplete.scope = { source: 'playwright', mode: 'full' };
    incomplete.finishedAt = '2026-12-23T13:00:00Z';
    const targeted = playwright('new-target');
    targeted.finishedAt = '2026-12-23T14:00:00Z';
    const view = await renderView(dashboard(targeted, incomplete, full));
    const local = view.content.findClass('evidence-source-card')[0];
    expect(local.textContent).toContain('Evidence available');
    expect(local.findClass('evidence-source-metadata')[0].children[1])
      .toMatchObject({ dateTime: targeted.finishedAt });
    expect(local.textContent).not.toContain('3/3');
    expect(view.content.findClass('evidence-result-count')[0].textContent).toBe('3/3');
    expect(view.content.findClass('evidence-notice')).toHaveLength(1);
  });

  test('does not show a full regression pass fraction for an incomplete baseline', async () => {
    const full = absent('full-incomplete');
    full.scope = { source: 'playwright', mode: 'full' };
    const view = await renderView(dashboard(full));
    const local = view.content.findClass('evidence-source-card')[0];
    expect(local.textContent).toContain('Evidence available');
    expect(local.textContent).not.toContain('0/1');
    expect(local.findClass('result-bar')).toHaveLength(0);
    expect(view.content.findClass('evidence-card')[0].textContent)
      .toContain('Latest attempt · no complete execution');
  });

  test('groups cloud evidence by browser source without merging local and CI scope histories', async () => {
    const local = browserstack('cloud-local');
    local.provenance = {
      origin: 'local',
      framework: local.provenance.framework,
      application: local.provenance.application,
    };
    const ci = browserstack('cloud-ci');
    ci.provenance = {
      ...ci.provenance, origin: 'github-actions', workflow: 'Cloud execution',
      runId: '1234', runAttempt: 1, ref: 'refs/heads/main', eventName: 'workflow_dispatch',
    };
    const view = await renderView(dashboard(ci, local));
    const cloud = view.content.findClass('evidence-source-card')[2];
    expect(cloud.getAttribute('aria-pressed')).toBe('true');
    expect(cloud.textContent).toContain('Evidence available');
    expect(cloud.textContent).not.toContain('targeted scopes');
    expect(view.content.findClass('evidence-cloud-scope')[0].textContent).toBe('Targeted execution evidence');
    expect(cloud.findClass('result-bar')).toHaveLength(0);
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(0);
    const rows = view.content.findClass('evidence-group-toggle');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('CI');
    expect(rows[1].textContent).toContain('Local');
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
    await rows[0].dispatch('click');
    expect(rows[0].getAttribute('aria-expanded')).toBe('true');
    expect(view.content.findClass('evidence-card')[0].textContent).toContain('BrowserStack · CI');
    await rows[1].dispatch('click');
    expect(rows[0].getAttribute('aria-expanded')).toBe('false');
    expect(rows[1].getAttribute('aria-expanded')).toBe('true');
    expect(view.content.findClass('evidence-card')).toHaveLength(1);
    await rows[1].dispatch('click');
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
  });

  test('limits the initial targeted list and searches all scopes, including undisplayed groups', async () => {
    const runs = Array.from({ length: 12 }, (_, index) => {
      const run = playwright(`scope-${index}`);
      const test = run.capabilities[0].selection.logicalTests[0];
      test.testId = `fixture-scope-${index}`;
      test.titlePath = [`Scope ${index}`];
      test.file = index === 11 ? 'tests/ui/unique.spec.ts' : 'tests/ui/homepage.spec.ts';
      run.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'], testIds: [test.testId] };
      return run;
    });
    const view = await renderView(dashboard(...runs));
    expect(view.content.findClass('evidence-source-card')).toHaveLength(3);
    const rows = view.content.findClass('evidence-group-row');
    const search = view.content.findClass('evidence-group-search')[0];
    const more = view.content.findClass('evidence-show-more')[0];
    expect(rows.filter(row => !row.hidden)).toHaveLength(10);
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
    expect(more.hidden).toBe(false);
    await more.dispatch('click');
    expect(rows.filter(row => !row.hidden)).toHaveLength(12);
    expect(more.hidden).toBe(true);
    search.value = '  UNIQUE.SPEC.TS  ';
    await search.dispatch('input');
    expect(rows.filter(row => !row.hidden)).toHaveLength(1);
    expect(rows[11].hidden).toBe(false);
    await rows[11].findClass('evidence-group-toggle')[0].dispatch('click');
    expect(view.content.findClass('evidence-card')).toHaveLength(1);
    search.value = 'no match';
    await search.dispatch('input');
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
    expect(view.content.findClass('evidence-group-count')[0].textContent).toBe('No matching targeted scopes');
    const clear = view.content.findClass('evidence-search-clear')[0];
    expect(clear.hidden).toBe(false);
    await clear.dispatch('click');
    expect(search.value).toBe('');
    expect(search.focused).toBe(true);
    expect(clear.hidden).toBe(true);
    expect(rows.filter(row => !row.hidden)).toHaveLength(10);
    expect(view.content.findClass('evidence-group-count')[0].textContent).toBe('Showing 10 of 12 targeted scopes');
  });

  test('displays a newer incomplete attempt without replacing the complete result', async () => {
    const view = await renderView(dashboard(absent('latest'), playwright('baseline')));
    expect(view.content.findClass('evidence-notice')[0].textContent).toContain('Newer attempt');
    expect(view.content.findClass('result-total')[0].textContent).toContain('1/1');
    expect(view.content.findClass('evidence-history')[0].findClass('evidence-disclosure-count')[0].textContent).toBe('2 executions');
  });

  test('keeps three dated history rows compact with independent collapsed disclosures', async () => {
    const newest = playwright('newest');
    newest.finishedAt = '2026-12-24T07:27:18Z';
    const middle = playwright('middle');
    middle.finishedAt = '2026-12-23T16:50:20Z';
    const oldest = playwright('oldest');
    oldest.finishedAt = '2026-12-23T07:58:11Z';
    const view = await renderView(dashboard(newest, middle, oldest));
    const history = view.content.findClass('evidence-history')[0];
    expect(history.open).toBe(false);
    expect(history.findClass('evidence-disclosure-label')[0].textContent).toBe('Execution history');
    expect(history.findClass('evidence-disclosure-count')[0].textContent).toBe('3 executions');
    expect(history.textContent).not.toContain('All history times in UTC');
    const rows = history.findClass('evidence-history-entry');
    expect(rows).toHaveLength(3);
    expect(rows.every(item => !item.open && item.getAttribute('name') === null)).toBe(true);
    const summaries = rows.map(item => item.findClass('evidence-history-summary')[0]);
    expect(summaries.map(summary => (summary.children[0] as ViewNode & { dateTime: string }).dateTime))
      .toEqual([newest.finishedAt, middle.finishedAt, oldest.finishedAt]);
    expect(summaries.map(summary => summary.findClass('evidence-history-outcome')[0].textContent))
      .toEqual(['1/1 passed · 0 failed', '1/1 passed · 0 failed', '1/1 passed · 0 failed']);
    for (const [index, summary] of summaries.entries()) {
      expect(summary.textContent).not.toContain('UTC');
      expect(summary.textContent).not.toContain('Execution details');
      expect(summary.textContent).not.toContain('Complete evidence');
      expect(summary.findClass('evidence-history-exception')).toHaveLength(0);
      const expanded = rows[index].findClass('evidence-history-details')[0];
      expect(expanded.textContent).toContain('Completed · Complete evidence · all selected executions assessed');
      expect(expanded.findClass('evidence-provenance')[0].open).toBe(false);
    }
  });

  test('identifies missing evidence on a collapsed failed-to-start history row', async () => {
    const view = await renderView(dashboard(absent('missing'), playwright('baseline')));
    const row = view.content.findClass('evidence-history-entry')[0];
    const summary = row.findClass('evidence-history-summary')[0];
    expect(summary.textContent).toContain('0/1 passed · 0 failed');
    expect(summary.findClass('evidence-history-exception')[0].textContent)
      .toBe('Failed to start · Missing evidence');
    expect(row.findClass('evidence-history-details')[0].textContent).toContain('0/1 assessed');
  });

  test('distinguishes incomplete overall execution from complete capability evidence in history', async () => {
    const run = playwright('partial-overall');
    run.coverage = { expected: 2, complete: 1, partial: 0, missing: 1, completeness: 'partial' };
    const view = await renderView(dashboard(run));
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-exception')[0].textContent).toBe('Incomplete overall execution');
    expect(row.findClass('evidence-history-details')[0].textContent).toContain('Overall execution: Partial evidence');
  });

  test('retains a concise unexpected-pass indicator even with complete history evidence', async () => {
    const run = playwright('unexpected');
    run.capabilities[0].outcomes.passed = 0;
    run.capabilities[0].outcomes['unexpected-pass'] = 1;
    const view = await renderView(dashboard(run));
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-outcome')[0].textContent).toBe('0/1 passed · 0 failed');
    expect(row.findClass('evidence-history-exception')[0].textContent).toBe('1 unexpected pass');
    expect(row.findClass('evidence-history-details')[0].textContent).toContain('1 unexpected pass');
  });

  test('summarises multiple other outcomes without repeating verified expected failure counts', async () => {
    const run = inventorySelection(3);
    run.capabilities[0].outcomes.passed = 0;
    run.capabilities[0].outcomes['expected-failure'] = 1;
    run.capabilities[0].outcomes.flaky = 1;
    run.capabilities[0].outcomes['unexpected-pass'] = 1;
    const view = await renderView(dashboard(run));
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-outcome')[0].textContent)
      .toBe('0/3 passed · 0 failed · 1 verified expected failure');
    expect(row.findClass('evidence-history-exception')[0].textContent).toBe('2 other outcomes');
    const details = row.findClass('evidence-history-details')[0].textContent;
    expect(details).not.toContain('1 verified expected failure');
    expect(details).toContain('1 flaky');
    expect(details).toContain('1 unexpected pass');
  });

  test('retains all historical performance measurements and recorded requirements inside the expanded row', async () => {
    const run = performance('measured');
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-summary')[0].textContent).not.toContain('37.56 ms');
    const panel = row.findClass('evidence-history-workload')[0];
    const rows = panel.findClass('evidence-history-measurement');
    expect(rows.map(item => item.findClass('evidence-history-measurement-name')[0].textContent)).toEqual([
      '95th percentile response time', '99th percentile response time', 'Request failure rate',
      'Response check pass rate', 'Workload request volume', 'Throughput',
    ]);
    expect(rows.map(item => item.findClass('evidence-history-measurement-value')[0].textContent))
      .toEqual(['37.56 ms', '70.84 ms', '0%', '100%', '590', '9.83 req/s']);
    expect(rows.map(item => (item.findClass('evidence-history-measurement-requirement')[0].children[1] as ViewNode).textContent))
      .toEqual(['Below 100 ms', 'Below 200 ms', 'Exactly 0%', 'Exactly 100%', 'At least 500 requests', '—']);
    expect(panel.findClass('evidence-history-threshold-summary')[0].textContent)
      .toBe('Thresholds: 5 passed · 0 failed · 0 not assessed');
    expect(panel.findClass('evidence-raw-thresholds')[0].open).toBe(false);
    expect(row.findClass('evidence-provenance')).toHaveLength(1);
  });

  test('identifies unassessed performance history without fabricating metrics', async () => {
    const run = performance('unassessed');
    const { metrics: _metrics, ...unmeasured } = run.capabilities[0].scenarios[0].result!;
    run.capabilities[0].scenarios[0].result = {
      ...unmeasured, outcome: 'not-assessed',
      thresholds: unmeasured.thresholds.map(({ actualValue: _actual, ...threshold }) => ({
        ...threshold, outcome: 'not-assessed' as const,
      })),
    };
    run.capabilities[0].outcomes = { passed: 0, failed: 0, 'not-assessed': 1 };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-exception')[0].textContent).toBe('1 not assessed');
    const measurements = row.findClass('evidence-history-measurement');
    expect(measurements.every(item => item.findClass('evidence-history-measurement-value')[0].textContent === 'Not recorded'))
      .toBe(true);
    expect(row.findClass('evidence-history-threshold-summary')[0].textContent)
      .toBe('Thresholds: 0 passed · 0 failed · 5 not assessed');
    expect(row.findClass('evidence-history-response')).toHaveLength(0);
  });

  test('uses readable execution details in the current and historical disclosures', async () => {
    const view = await renderView(dashboard(playwright('one')));
    const details = view.content.findClass('evidence-provenance');
    expect(details).toHaveLength(2);
    expect(details.every(item => (item.children[0] as ViewNode).textContent === 'Execution details')).toBe(true);
    expect(view.content.findClass('evidence-history')[0].findClass('evidence-disclosure-count')[0].textContent)
      .toBe('1 execution');
    expect(view.content.textContent).not.toContain('Execution provenance');
  });

  for (const mode of ['full', 'targeted'] as const) {
    test(`places the ${mode} Playwright CI execution link before current and historical test details`, async () => {
      const latest = playwright('latest');
      const older = playwright('older');
      for (const [run, runId] of [[latest, '123456'], [older, '123455']] as const) {
        if (mode === 'full') run.scope = { source: 'playwright', mode: 'full' };
        run.provenance = {
          ...run.provenance, origin: 'github-actions', workflow: 'Playwright Tests',
          runId, runAttempt: 1, ref: 'refs/heads/main', eventName: 'push',
        };
      }
      latest.finishedAt = '2026-12-24T13:00:00Z';
      const view = await renderView(dashboard(latest, older));
      const [current, historyLatest, historyOlder] = view.content.findClass('evidence-provenance');
      expect(view.content.findClass('evidence-provenance')).toHaveLength(3);
      expectExecutionLink(current, '123456', true);
      expectExecutionLink(historyLatest, '123456', true);
      expectExecutionLink(historyOlder, '123455', true);
    });
  }

  test('places the BrowserStack CI execution link before current and historical test details', async () => {
    const view = await renderView(dashboard(browserstack('cloud')));
    const toggle = view.content.findClass('evidence-group-toggle')[0];
    if (toggle && toggle.getAttribute('aria-expanded') !== 'true') await toggle.dispatch('click');
    const details = view.content.findClass('evidence-provenance');
    expect(details).toHaveLength(2);
    details.forEach(item => expectExecutionLink(item, '123456789', true));
  });

  test('retains the k6 CI execution link directly below the Git ref without introducing test details', async () => {
    const view = await renderView(dashboard(performance('k6')), { capabilityId: 'api-performance' });
    const details = view.content.findClass('evidence-provenance')
      .filter(item => (item.children[0] as ViewNode).textContent === 'Execution details');
    expect(details).toHaveLength(2);
    details.forEach(item => expectExecutionLink(item, '123456790', false));
  });

  test('does not display a GitHub Actions execution link for local evidence', async () => {
    const run = playwright('local');
    const view = await renderView(dashboard(run));
    const details = view.content.findClass('evidence-provenance');
    expect(details).toHaveLength(2);
    for (const item of details) {
      expect(item.findClass('evidence-execution-link')).toHaveLength(0);
      expect(item.textContent).not.toContain('View GitHub Actions execution');
      expect(item.textContent).not.toContain('Git ref');
      expect(item.children[2]).toBe(item.findClass('evidence-test-identities')[0]);
    }
  });

  for (const runId of ['0', '../issues/1', 'javascript:alert(1)']) {
    test(`does not render a GitHub Actions execution link for invalid run ID ${runId}`, async () => {
      const run = playwright('invalid');
      run.provenance = {
        ...run.provenance, origin: 'github-actions', workflow: 'Playwright Tests',
        runId, runAttempt: 1, ref: 'refs/heads/main', eventName: 'push',
      };
      const view = await renderView(dashboard(run));
      const details = view.content.findClass('evidence-provenance');
      expect(details).toHaveLength(2);
      for (const item of details) {
        expect(item.findClass('evidence-execution-link')).toHaveLength(0);
        expect(item.textContent).not.toContain('View GitHub Actions execution');
        expect(item.textContent).toContain('Git ref refs/heads/main');
        expect(item.children[2]).toBe(item.findClass('evidence-test-identities')[0]);
      }
    });
  }

  test('uses each historical workload’s own recorded limits and preserves failed and near-perfect assessments', async () => {
    const older = performance('older');
    const latest = performance('latest');
    latest.finishedAt = '2026-12-24T08:00:00Z';
    const oldResult = older.capabilities[0].scenarios[0].result!;
    oldResult.thresholds[0] = { ...oldResult.thresholds[0], expression: 'p(95)<30', outcome: 'failed', actualValue: 37.56 };
    oldResult.thresholds[2] = { ...oldResult.thresholds[2], outcome: 'failed', actualValue: 0.00001 };
    oldResult.thresholds[3] = { ...oldResult.thresholds[3], outcome: 'failed', actualValue: 0.99999 };
    oldResult.thresholds[4] = { ...oldResult.thresholds[4], expression: 'count>=600', outcome: 'failed', actualValue: 590 };
    oldResult.outcome = 'failed';
    older.capabilities[0].outcomes = { passed: 0, failed: 1, 'not-assessed': 0 };
    const view = await renderView(dashboard(latest, older), { capabilityId: 'api-performance' });
    const history = view.content.findClass('evidence-history')[0];
    const [current, previous] = history.findClass('evidence-history-workload');
    expect(current.textContent).toContain('Below 100 ms');
    expect(previous.textContent).toContain('Below 30 ms');
    expect(previous.textContent).toContain('At least 600 requests');
    expect(previous.textContent).toContain('<0.01%');
    expect(previous.textContent).toContain('>99.99%');
    expect(previous.findClass('evidence-history-threshold-state').map(item => item.textContent))
      .toEqual(['Failed', 'Failed', 'Failed', 'Failed']);
    expect(previous.findClass('evidence-history-threshold-summary')[0].textContent)
      .toBe('Thresholds: 1 passed · 4 failed · 0 not assessed');
  });

  test('keeps historical measurements and threshold requirements separate for two workloads', async () => {
    const run = performance('two-workloads');
    run.scope = { source: 'k6', mode: 'full' };
    const result = run.capabilities[0].scenarios[0].result!;
    const other = structuredClone(result);
    other.scenario = 'product-details';
    other.thresholds[1].expression = 'p(99)<150';
    other.metrics!.requests.ratePerSecond = 12.25;
    run.capabilities[0].scenarios.push({ scenario: 'product-details', result: other });
    run.capabilities[0].outcomes.passed = 2;
    run.capabilities[0].coverage = { expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete' };
    run.coverage = { ...run.capabilities[0].coverage };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const panels = view.content.findClass('evidence-history-workload');
    expect(panels).toHaveLength(2);
    expect(panels[0].textContent).toContain('Catalogue browsing');
    expect(panels[0].textContent).toContain('Below 200 ms');
    expect(panels[0].textContent).toContain('9.83 req/s');
    expect(panels[1].textContent).toContain('Product details');
    expect(panels[1].textContent).toContain('Below 150 ms');
    expect(panels[1].textContent).toContain('12.25 req/s');
  });

  test('does not invent measurements or requirements for a missing historical workload', async () => {
    const run = performance('missing-workload');
    run.capabilities[0].scenarios[0].result = null;
    run.capabilities[0].coverage = { ...missing };
    run.coverage = { ...missing };
    run.capabilities[0].outcomes = { passed: 0, failed: 0, 'not-assessed': 0 };
    run.capabilities[0].recordedResults = 0;
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const panel = view.content.findClass('evidence-history-workload')[0];
    expect(panel.textContent).toContain('No workload result recorded.');
    expect(panel.findClass('evidence-history-measurement')).toHaveLength(0);
    expect(panel.findClass('evidence-history-threshold-summary')).toHaveLength(0);
    expect(panel.findClass('evidence-history-response')).toHaveLength(0);
  });

  test('reports unavailable selected execution evidence without substituting historical observations', async () => {
    const view = await renderView(dashboard());
    expect(view.content.textContent).toContain('No selected execution evidence');
  });

  test('reports absence of the dashboard without substituting historical observations', async () => {
    const view = await renderView(null, { responseStatus: 404 });
    expect(view.statusNode.textContent).toBe('No standardised execution evidence available.');
    expect(view.content.children).toHaveLength(0);
  });

  test('reports a load failure for unsupported dashboard versions without substituting historical observations', async () => {
    const view = await renderView({ ...dashboard(), dashboardVersion: 99 });
    expect(view.statusNode.textContent).toBe('Standardised execution evidence could not be loaded.');
    expect(view.content.children).toHaveLength(0);
  });

  test('does not render private preview data on a non-loopback host', async () => {
    const view = await renderView(dashboard(playwright('one')), { hostname: 'example.test' });
    expect(view.content.findClass('evidence-card')).toHaveLength(0);
  });

  test('does not mark the first visit or a repeat visit as new evidence', async () => {
    const storage = new Map<string, string>();
    const model = dashboard(playwright('one'));
    expect((await renderView(model, { storage })).content.findClass('evidence-fresh')).toHaveLength(0);
    expect((await renderView(model, { storage })).content.findClass('evidence-fresh')).toHaveLength(0);
  });

  test('marks a newer attempt once and does not rewind freshness for an older snapshot', async () => {
    const storage = new Map<string, string>();
    const old = playwright('old');
    const next = playwright('new');
    next.finishedAt = '2026-12-23T13:00:00Z';
    await renderView(dashboard(old), { storage });
    expect((await renderView(dashboard(next, old), { storage })).content.findClass('evidence-fresh')).toHaveLength(1);
    await renderView(dashboard(old), { storage });
    expect((await renderView(dashboard(next, old), { storage })).content.findClass('evidence-fresh')).toHaveLength(0);
  });

  for (const lane of ['local', 'ci'] as const) {
    for (const [freshFull, freshTargeted, label] of [
      [false, false, null],
      [true, false, 'New full suite evidence'],
      [false, true, 'New targeted evidence'],
      [true, true, 'New full suite and targeted evidence'],
    ] as const) {
      test(`identifies fresh ${lane} scopes: ${label ?? 'no new evidence'}`, async () => {
        const storage = new Map<string, string>();
        const oldFull = playwright('old-full');
        oldFull.scope = { source: 'playwright', mode: 'full' };
        const oldTarget = playwright('old-target');
        if (lane === 'ci') {
          for (const run of [oldFull, oldTarget]) {
            run.provenance = {
              ...run.provenance, origin: 'github-actions', workflow: 'Regression',
              runId: '1234', runAttempt: 1, ref: 'refs/heads/main', eventName: 'push',
            };
          }
        }
        const newFull = { ...oldFull, executionId: 'new-full', finishedAt: '2026-12-23T14:00:00Z' };
        const newTarget = { ...oldTarget, executionId: 'new-target', finishedAt: '2026-12-23T13:00:00Z' };
        const oldModel = dashboard(oldFull, oldTarget);
        await renderView(oldModel, { storage });
        const model = dashboard(
          ...(freshFull ? [newFull] : []),
          ...(freshTargeted ? [newTarget] : []),
          oldFull, oldTarget,
        );
        const view = await renderView(model, { storage });
        const cards = view.content.findClass('evidence-source-card');
        const card = cards.find(item => item.dataset.lane === lane)!;
        const indicators = card.findClass('evidence-overview-new');
        expect(indicators.map(item => item.textContent)).toEqual(label ? [label] : []);
        expect(cards.filter(item => item !== card).every(item =>
          item.findClass('evidence-overview-new').length === 0)).toBe(true);

        const choices = view.content.findClass('evidence-scope-choice');
        const [full, targeted] = choices;
        expect(choices.map(item => item.textContent)).toEqual([
          'Full suite evidence', 'Targeted execution evidence',
        ]);
        expect(full.getAttribute('aria-pressed')).toBe('true');
        expect(view.content.findClass('evidence-fresh')).toHaveLength(freshFull ? 1 : 0);
        await targeted.dispatch('click');
        const row = view.content.findClass('evidence-group-toggle')[0];
        expect(row.findClass('evidence-overview-new').map(item => item.textContent))
          .toEqual(freshTargeted ? ['New evidence'] : []);
        expect(view.content.findClass('evidence-fresh')).toHaveLength(freshTargeted ? 1 : 0);
        expect(card.findClass('evidence-overview-new').map(item => item.textContent))
          .toEqual(label ? [label] : []);
        await full.dispatch('click');
        expect(view.content.findClass('evidence-fresh')).toHaveLength(freshFull ? 1 : 0);

        const revisit = await renderView(model, { storage });
        expect(revisit.content.findClass('evidence-overview-new')).toHaveLength(0);
        expect(revisit.content.findClass('evidence-fresh')).toHaveLength(0);
      });
    }
  }

  test('uses a short freshness label for cloud evidence without adding scope navigation', async () => {
    const storage = new Map<string, string>();
    const old = browserstack('old-cloud');
    const next = { ...old, executionId: 'new-cloud', finishedAt: '2026-12-23T13:00:00Z' };
    await renderView(dashboard(old), { storage });
    const view = await renderView(dashboard(next, old), { storage });
    const cloud = view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'cloud')!;
    expect(cloud.findClass('evidence-overview-new').map(item => item.textContent)).toEqual(['New evidence']);
    expect(view.content.findClass('evidence-scope-choice')).toHaveLength(0);
    expect(view.content.findClass('evidence-group-toggle')[0].findClass('evidence-overview-new')[0].textContent)
      .toBe('New evidence');
  });

  test('uses scope-aware freshness wording for performance evidence', async () => {
    const storage = new Map<string, string>();
    const old = performance('old-performance');
    const next = { ...old, executionId: 'new-performance', finishedAt: '2026-12-23T13:00:00Z' };
    const options = { storage, capabilityId: 'api-performance' };
    await renderView(dashboard(old), options);
    const view = await renderView(dashboard(next, old), options);
    const ci = view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'ci')!;
    expect(ci.findClass('evidence-overview-new').map(item => item.textContent)).toEqual(['New targeted evidence']);
    expect(view.content.findClass('evidence-scope-choice').map(item => item.textContent))
      .toEqual(['Full suite evidence', 'Targeted execution evidence']);
  });

  test('shows a single readable targeted test and keeps its technical identity collapsed', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run));
    expect(view.content.findClass('evidence-test-title')[0].textContent).toBe('homepage loads successfully');
    const technical = view.content.findClass('evidence-test-identities');
    expect(technical.length).toBeGreaterThan(0);
    expect(technical.every(node => !node.open)).toBe(true);
    expect(technical[0].textContent).toContain(run.capabilities[0].selection.logicalTests[0].testId);
    expect(view.content.findClass('evidence-test-title')[0].textContent).not.toContain(run.capabilities[0].selection.logicalTests[0].testId);
  });

  test('lists multiple readable test titles in a collapsed selection disclosure', async () => {
    const run = playwright('multiple');
    const first = run.capabilities[0].selection.logicalTests[0];
    run.scope = {
      source: 'playwright', mode: 'targeted', projects: ['chromium'],
      testIds: [first.testId, 'another-test-id'],
    };
    run.capabilities[0].selection.logicalTests.push({
      testId: 'another-test-id', file: 'tests/ui/auth.spec.ts', titlePath: ['Authentication', 'login succeeds'],
    });
    const view = await renderView(dashboard(run));
    const selection = view.content.findClass('evidence-selection')[0];
    expect(selection.textContent).toContain('Selected tests (2)');
    expect(selection.textContent).toContain('homepage loads successfully');
    expect(selection.textContent).toContain('Authentication › login succeeds');
    expect(selection.textContent).not.toContain('another-test-id');
    expect(selection.open).toBe(false);
  });

  test('summarises full regression coverage without displaying a test list by default', async () => {
    const run = playwright('full');
    run.scope = { source: 'playwright', mode: 'full' };
    run.capabilities[0].selection.projects = ['chromium', 'firefox'];
    run.capabilities[0].coverage = { expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete' };
    const view = await renderView(dashboard(run));
    expect(view.content.textContent).toContain('Chromium, Firefox · Full configured suite');
    expect(view.content.textContent).toContain('1 selected logical test · 2 selected executions');
    expect(view.content.findClass('evidence-selection')).toHaveLength(0);
    expect(view.content.findClass('evidence-test-title')).toHaveLength(0);
  });

  test('uses summary coverage for project-wide targeted runs', async () => {
    const run = playwright('project');
    run.scope = { source: 'playwright', mode: 'targeted', projects: ['chromium'] };
    const view = await renderView(dashboard(run));
    expect(view.content.textContent).toContain('Chromium · Targeted execution');
    expect(view.content.textContent).toContain('1 selected logical test · 1 selected execution');
    expect(view.content.findClass('evidence-test-title')).toHaveLength(0);
  });

  test('presents cloud browsers and scenarios by their readable names', async () => {
    const view = await renderView(dashboard(browserstack('cloud')));
    expect(view.content.textContent).toContain('Chrome / Windows 11 · Targeted execution');
    expect(view.content.findClass('evidence-test-title')[0].textContent).toBe('homepage loads successfully');
    expect(view.content.findClass('evidence-selection')).toHaveLength(0);
  });

  test('omits search controls when there are nine logical tests', async () => {
    const view = await renderView(dashboard(inventorySelection(9)));
    expect(view.content.findClass('evidence-test-search')).toHaveLength(0);
  });

  test('shows search controls at exactly ten logical tests', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    expect(identities.findClass('evidence-test-search')).toHaveLength(1);
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 10 of 10 tests');
    expect(identities.open).toBe(false);
  });

  test('filters logical test titles case-insensitively', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const search = identities.findClass('evidence-test-search')[0];
    search.value = '  SCENARIO 3  ';
    await search.dispatch('input');
    const visible = identities.findClass('evidence-identity-item').filter(item => !item.hidden);
    expect(visible).toHaveLength(1);
    expect(visible[0].textContent).toContain('Scenario 3');
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 1 of 10 tests');
  });

  test('filters by specification path and restores the list when cleared', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const search = identities.findClass('evidence-test-search')[0];
    search.value = 'AUTH.SPEC.TS';
    await search.dispatch('input');
    expect(identities.findClass('evidence-identity-item').filter(item => !item.hidden)).toHaveLength(1);
    search.value = 'nonexistent';
    await search.dispatch('input');
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('No matching tests');
    search.value = '';
    await search.dispatch('input');
    expect(identities.findClass('evidence-identity-item').filter(item => !item.hidden)).toHaveLength(10);
  });

  test('clears test details search accessibly without changing other search fields', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const search = identities.findClass('evidence-test-search')[0];
    const clear = identities.findClass('evidence-search-clear')[0];
    const label = identities.findClass('evidence-search-label')[0];
    expect(label.getAttribute('for')).toBe(search.id);
    expect(clear.getAttribute('aria-label')).toBe('Clear search');
    expect(clear.hidden).toBe(true);
    const selected = view.content.findClass('evidence-selection')[0];
    const separate = selected.findClass('evidence-test-search')[0];
    expect(separate.id).not.toBe(search.id);
    separate.value = 'Scenario 2';
    await separate.dispatch('input');
    search.value = 'Scenario 3';
    await search.dispatch('input');
    expect(clear.hidden).toBe(false);
    expect(identities.findClass('evidence-identity-item').filter(item => !item.hidden)).toHaveLength(1);
    await clear.dispatch('click');
    expect(search.value).toBe('');
    expect(search.focused).toBe(true);
    expect(clear.hidden).toBe(true);
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 10 of 10 tests');
    expect(identities.findClass('evidence-identity-item').every(item => !item.hidden)).toBe(true);
    expect(separate.value).toBe('Scenario 2');
  });

  test('provides search for larger readable selected test lists too', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const selection = view.content.findClass('evidence-selection')[0];
    expect(selection.findClass('evidence-test-search')).toHaveLength(1);
    expect(selection.textContent).not.toContain('fixture-test-1');
  });

  test('keeps each identity collapsed for multiple selected tests', async () => {
    const view = await renderView(dashboard(inventorySelection(3)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const disclosures = identities.findClass('evidence-identity-disclosure');
    expect(disclosures).toHaveLength(3);
    expect(disclosures.every(item => !item.open)).toBe(true);
    expect(disclosures[1].children[0]).toMatchObject({ text: 'Scenario 1', className: 'evidence-identity-summary' });
    expect(identities.findClass('evidence-disclosure-label')[0].textContent).toBe('Test details');
    expect(identities.findClass('evidence-disclosure-count')[0].textContent).toBe('3 tests');
    expect(identities.findClass('evidence-identity-list')[0].getAttribute('role')).toBe('list');
  });

  test('shows mixed browser outcomes alongside one logical test and preserves browser details', async () => {
    const run = projectedSelection([
      [projectResult('chromium', 'passed'), projectResult('firefox', 'failed'),
        projectResult('webkit', 'passed')],
      [projectResult('chromium', 'passed')],
    ]);
    const view = await renderView(dashboard(run));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const items = identities.findClass('evidence-identity-item');
    expect(items).toHaveLength(2);
    expect(items[0].findClass('evidence-individual-title')[0].textContent)
      .toBe('homepage loads successfully');
    expect(items[0].findClass('evidence-individual-outcome')[0].textContent).toBe('2 passed · 1 failed');
    expect(items[0].findClass('evidence-project-name').map(node => node.textContent))
      .toEqual(['Chromium', 'Firefox', 'WebKit']);
    expect(items[0].findClass('evidence-project-outcome').map(node => node.textContent))
      .toEqual(['Passed', 'Failed', 'Passed']);
    expect(items[1].findClass('evidence-individual-outcome')[0].textContent).toBe('Passed');
    expect(items[1].findClass('evidence-project-name').map(node => node.textContent))
      .toEqual(['Chromium']);
    expect(items[0].findClass('evidence-identity-disclosure')[0].open).toBe(false);
    expect(identities.findClass('evidence-canonical-id')).toHaveLength(2);
    expect(view.content.textContent).toContain('Complete evidence · all selected executions assessed');
  });

  for (const [capabilityId, project] of [
    ['standalone-api', 'api'],
    ['standalone-database', 'database'],
    ['standalone-ui', 'chromium'],
  ] as const) {
    test(`omits the redundant project breakdown for a single-project ${capabilityId} selection`, async () => {
      const run = projectedSelection([
        [projectResult(project, 'expected-failure', [defectUrl])],
        [projectResult(project, 'passed')],
      ]);
      run.capabilities[0].capabilityId = capabilityId;
      run.scope = { source: 'playwright', mode: 'targeted', projects: [project] };
      const view = await renderView(dashboard(run), { capabilityId });
      const identities = view.content.findClass('evidence-test-identities');
      expect(identities).toHaveLength(2);
      for (const disclosure of identities) {
        expect(disclosure.findClass('evidence-project-results')).toHaveLength(0);
        expect(disclosure.findClass('evidence-individual-outcome').map(node => node.textContent))
          .toEqual(['Verified expected failure', 'Passed']);
        expect(disclosure.findClass('evidence-issue-link')[0].textContent).toBe('View GitHub issue #24');
        expect(disclosure.findClass('evidence-canonical-id')).toHaveLength(2);
        const filter = disclosure.findClass('evidence-outcome-filter')[0];
        filter.value = 'expected-failure';
        await filter.dispatch('change');
        expect(disclosure.findClass('evidence-identity-item').filter(item => !item.hidden))
          .toHaveLength(1);
      }
    });
  }

  test('filters small multi-test selections by outcome without hiding other browser results', async () => {
    const view = await renderView(dashboard(projectedSelection([
      [projectResult('chromium', 'passed'), projectResult('firefox', 'failed')],
      [projectResult('chromium', 'passed')],
    ])));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const filter = identities.findClass('evidence-outcome-filter')[0];
    expect(identities.findClass('evidence-test-search')).toHaveLength(0);
    expect(filter.value).toBe('all');
    expect(identities.findClass('evidence-search-label')[0].getAttribute('for')).toBe(filter.id);
    expect(identities.findClass('evidence-outcome-field')[0].children).toEqual([filter]);
    filter.value = 'failed';
    await filter.dispatch('change');
    const visible = identities.findClass('evidence-identity-item').filter(item => !item.hidden);
    expect(visible).toHaveLength(1);
    expect(visible[0].findClass('evidence-project-outcome').map(node => node.textContent))
      .toEqual(['Passed', 'Failed']);
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 1 of 2 tests');
    filter.value = 'all';
    await filter.dispatch('change');
    expect(identities.findClass('evidence-identity-item').every(item => !item.hidden)).toBe(true);
  });

  test('combines search and outcome filters, and clearing search preserves the outcome selection', async () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      [projectResult('chromium', i === 3 || i === 4 ? 'failed' : 'passed')]);
    const view = await renderView(dashboard(projectedSelection(rows)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const filter = identities.findClass('evidence-outcome-filter')[0];
    const search = identities.findClass('evidence-test-search')[0];
    filter.value = 'failed';
    await filter.dispatch('change');
    search.value = 'AUTH.SPEC.TS';
    await search.dispatch('input');
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 1 of 10 tests');
    search.value = 'homepage';
    await search.dispatch('input');
    expect(identities.findClass('evidence-search-count')[0].textContent)
      .toBe('Showing 0 of 10 tests · No matching tests');
    await identities.findClass('evidence-search-clear')[0].dispatch('click');
    expect(filter.value).toBe('failed');
    expect(identities.findClass('evidence-search-count')[0].textContent).toBe('Showing 2 of 10 tests');
    expect(search.focused).toBe(true);
  });

  for (const outcome of ['passed', 'failed', 'flaky', 'expected-failure', 'unexpected-pass',
    'skipped', 'timed-out', 'interrupted', null] as const) {
    test(`renders and filters an independently recorded ${outcome ?? 'not-recorded'} outcome`, async () => {
      const label = {
        passed: 'Passed', failed: 'Failed', flaky: 'Flaky', 'expected-failure': 'Verified expected failure',
        'unexpected-pass': 'Unexpected pass', skipped: 'Skipped', 'timed-out': 'Timed out',
        interrupted: 'Interrupted', 'not-recorded': 'Not recorded',
      }[outcome ?? 'not-recorded'];
      const run = projectedSelection([
        [projectResult('firefox', outcome, outcome === 'expected-failure' ? [defectUrl] : [])],
        [projectResult('chromium', 'passed')],
      ]);
      const view = await renderView(dashboard(run));
      const identities = view.content.findClass('evidence-test-identities')[0];
      const row = identities.findClass('evidence-identity-item')[0];
      expect(row.findClass('evidence-individual-outcome')[0].textContent).toBe(label);
      expect(row.findClass('evidence-project-outcome')[0].textContent).toBe(label);
      const filter = identities.findClass('evidence-outcome-filter')[0];
      filter.value = outcome ?? 'not-recorded';
      await filter.dispatch('change');
      expect(row.hidden).toBe(false);
      expect(identities.findClass('evidence-identity-item')[1].hidden).toBe(outcome !== 'passed');
      expect(row.findClass('evidence-issue-link')).toHaveLength(outcome === 'expected-failure' ? 1 : 0);
    });
  }

  test('deduplicates shared verified defect links while preserving project-specific references', async () => {
    const second = 'https://github.com/AndrewDobbinsQA/playwright-automation/issues/25';
    const run = projectedSelection([[
      projectResult('chromium', 'expected-failure', [defectUrl]),
      projectResult('firefox', 'expected-failure', [defectUrl, second]),
      projectResult('webkit', 'expected-failure', [defectUrl]),
    ]]);
    const view = await renderView(dashboard(run));
    const identities = view.content.findClass('evidence-test-identities')[0];
    expect(identities.findClass('evidence-individual-outcome')[0].textContent)
      .toBe('3 verified expected failures');
    const refs = identities.findClass('evidence-issue-reference');
    expect(refs).toHaveLength(2);
    expect(refs[0].findClass('evidence-issue-projects')).toHaveLength(0);
    expect(refs[1].findClass('evidence-issue-projects')[0].textContent).toBe('Firefox');
    expect(identities.findClass('evidence-issue-link').map(link =>
      [link.textContent, (link as ViewNode & { href: string }).href]))
      .toEqual([['View GitHub issue #24', defectUrl], ['View GitHub issue #25', second]]);
    expect(identities.findClass('evidence-outcome-filter')).toHaveLength(0);
  });

  test('never creates active links from unsafe issue references', async () => {
    const view = await renderView(dashboard(projectedSelection([[
      projectResult('chromium', 'expected-failure', [
        'javascript:alert(1)', 'https://user:secret@example.test/issues/24', 'https://',
      ]),
    ]])));
    const identities = view.content.findClass('evidence-test-identities')[0];
    expect(identities.findClass('evidence-issue-link')).toHaveLength(0);
    expect(identities.textContent).toContain('Issue link unavailable');
    expect(identities.textContent).not.toContain('secret');
  });

  test('labels older identity-only snapshots without inventing individual outcomes', async () => {
    const view = await renderView(dashboard(inventorySelection(10)));
    const identities = view.content.findClass('evidence-test-identities')[0];
    expect(identities.findClass('evidence-outcomes-unavailable')[0].textContent)
      .toBe('Individual outcomes unavailable in this snapshot.');
    expect(identities.findClass('evidence-outcome-filter')).toHaveLength(0);
    expect(identities.findClass('evidence-individual-outcome')).toHaveLength(0);
    expect(identities.findClass('evidence-test-search')).toHaveLength(1);
    expect(identities.findClass('evidence-canonical-id')).toHaveLength(10);
  });

  test('keeps historical filters and outcomes independent of the current result', async () => {
    const newer = projectedSelection([[projectResult('chromium', 'passed')],
      [projectResult('chromium', 'passed')]]);
    const older = projectedSelection([[projectResult('chromium', 'failed')],
      [projectResult('chromium', 'passed')]]);
    newer.executionId = 'newer';
    older.executionId = 'older';
    const view = await renderView(dashboard(newer, older));
    const main = view.content.findClass('evidence-test-identities')[0];
    const recorded = view.content.findClass('evidence-history-entry')[1].findClass('evidence-test-identities')[0];
    const currentFilter = main.findClass('evidence-outcome-filter')[0];
    const pastFilter = recorded.findClass('evidence-outcome-filter')[0];
    expect(currentFilter.id).not.toBe(pastFilter.id);
    pastFilter.value = 'failed';
    await pastFilter.dispatch('change');
    expect(recorded.findClass('evidence-search-count')[0].textContent).toBe('Showing 1 of 2 tests');
    expect(main.findClass('evidence-search-count')[0].textContent).toBe('Showing 2 of 2 tests');
    expect(recorded.findClass('evidence-individual-outcome')[0].textContent).toBe('Failed');
    expect(main.findClass('evidence-individual-outcome')[0].textContent).toBe('Passed');
  });

  test('shows verified expected failures in collapsed cloud groups and compact history', async () => {
    const run = browserstack('cloud-defect');
    const result = run.capabilities[0];
    result.selection.logicalTests[0].executions = [
      projectResult('browserstack-chrome-windows', 'expected-failure', [defectUrl]),
    ];
    result.outcomes.passed = 0;
    result.outcomes['expected-failure'] = 1;
    const view = await renderView(dashboard(run));
    const group = view.content.findClass('evidence-group-toggle')[0];
    const text = '0/1 passed · 0 failed · 1 verified expected failure';
    expect(group.findClass('evidence-group-outcome')[0].textContent).toContain(text);
    if (group.getAttribute('aria-expanded') !== 'true') await group.dispatch('click');
    const history = view.content.findClass('evidence-history-summary')[0];
    expect(history.findClass('evidence-history-outcome')[0].textContent).toBe(text);
    expect(history.findClass('evidence-history-exception')).toHaveLength(0);
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-history-status').map(node => node.textContent))
      .toEqual(['Completed · Complete evidence · all selected executions assessed']);
    for (const disclosure of view.content.findClass('evidence-test-identities')) {
      expect(disclosure.findClass('evidence-project-results')).toHaveLength(0);
      expect(disclosure.findClass('evidence-issue-link')[0].textContent).toBe('View GitHub issue #24');
      expect(disclosure.findClass('evidence-individual-outcome')[0].textContent)
        .toBe('Verified expected failure');
      expect(disclosure.findClass('evidence-canonical-id')).toHaveLength(1);
    }
  });

  for (const invalid of ['duplicate project', 'unselected project', 'partial projection',
    'inconsistent counts', 'unknown outcome'] as const) {
    test(`rejects contradictory individual outcome data: ${invalid}`, async () => {
      const run = projectedSelection([[projectResult('chromium', 'passed')],
        [projectResult('chromium', 'passed')]]);
      const result = run.capabilities[0];
      const first = result.selection.logicalTests[0];
      if (invalid === 'duplicate project') first.executions!.push(projectResult('chromium', 'passed'));
      if (invalid === 'unselected project') first.executions![0].project = 'firefox';
      if (invalid === 'partial projection') delete result.selection.logicalTests[1].executions;
      if (invalid === 'inconsistent counts') result.outcomes.passed = 1;
      if (invalid === 'unknown outcome') Object.assign(first.executions![0], { outcome: 'unknown' });
      const view = await renderView(dashboard(run));
      expect(view.statusNode.textContent).toContain('could not be loaded');
      expect(view.content.findClass('evidence-individual-outcome')).toHaveLength(0);
    });
  }

  test('provides the single identity directly within its technical disclosure', async () => {
    const view = await renderView(dashboard(playwright('one')));
    const identities = view.content.findClass('evidence-test-identities')[0];
    expect(identities.findClass('evidence-single-identity')).toHaveLength(1);
    expect(identities.findClass('evidence-disclosure-label')[0].textContent).toBe('Test details');
    expect(identities.findClass('evidence-disclosure-count')).toHaveLength(0);
    expect(identities.findClass('evidence-technical-label').map(label => label.textContent))
      .toEqual(['Test ID', 'Test file']);
    expect(identities.findClass('evidence-identity-disclosure')).toHaveLength(0);
    expect(identities.findClass('evidence-canonical-id')).toHaveLength(1);
  });

  test('shows only a twelve-character SHA in collapsed revision summaries', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run));
    const framework = view.content.findClass('evidence-revision')[0];
    const toggle = framework.findClass('evidence-revision-toggle')[0];
    const full = framework.findClass('evidence-full-revision')[0];
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(full.id);
    expect(full.hidden).toBe(true);
    expect(toggle.textContent).toBe(`${run.provenance.framework.commitSha!.slice(0, 12)} · clean`);
    expect(full.findClass('evidence-full-sha')[0].textContent).toBe(run.provenance.framework.commitSha);
  });

  test('keeps both revision copy controls in their header rows when expanded', async () => {
    const view = await renderView(dashboard(playwright('one')));
    const revisions = view.content.findClass('evidence-revision');
    const panels = revisions.map(revision => revision.findClass('evidence-full-revision')[0]);
    expect(new Set(panels.map(panel => panel.id)).size).toBe(panels.length);
    for (const revision of revisions) {
      const header = revision.findClass('evidence-revision-controls')[0];
      const toggle = revision.findClass('evidence-revision-toggle')[0];
      const copy = revision.findClass('evidence-copy-button')[0];
      const full = revision.findClass('evidence-full-revision')[0];
      expect(header.children).toEqual([toggle, copy]);
      expect(revision.children.slice(0, 2)).toEqual([header, full]);
      await toggle.dispatch('click');
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(full.hidden).toBe(false);
      expect(header.children).toEqual([toggle, copy]);
      await toggle.dispatch('click');
      expect(full.hidden).toBe(true);
    }
  });

  test('copies the full framework SHA without requiring the disclosure to open', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run));
    const revision = view.content.findClass('evidence-revision')[0];
    const copy = revision.findClass('evidence-copy-button')[0];
    const feedback = revision.findClass('evidence-copy-feedback')[0];
    expect(copy.getAttribute('aria-label')).toBe('Copy full framework commit SHA');
    expect(copy.dataset.copyState).toBe('idle');
    await copy.dispatch('click');
    expect(view.clipboardWrites).toEqual([run.provenance.framework.commitSha]);
    expect(revision.findClass('evidence-full-revision')[0].hidden).toBe(true);
    expect(copy.dataset.copyState).toBe('copied');
    expect(feedback.getAttribute('role')).toBe('status');
    expect(feedback.dataset.state).not.toBe('error');
    expect(feedback.textContent).toContain('Copied full');
    expect([...view.timers.values()].map(timer => timer.delay)).toEqual([2500]);
    view.runTimers();
    expect(copy.dataset.copyState).toBe('idle');
    expect(feedback.textContent).toBe('');
  });

  test('restarts the confirmation timeout on repeated copies', async () => {
    const view = await renderView(dashboard(playwright('one')));
    const copy = view.content.findClass('evidence-copy-button')[0];
    await copy.dispatch('click');
    const firstTimer = [...view.timers.keys()][0];
    await copy.dispatch('click');
    expect(view.clipboardWrites).toHaveLength(2);
    expect(view.timers.has(firstTimer)).toBe(false);
    expect(view.timers.size).toBe(1);
    expect(copy.dataset.copyState).toBe('copied');
    view.runTimers();
    expect(copy.dataset.copyState).toBe('idle');
  });

  test('reveals the full SHA for manual selection if clipboard access fails', async () => {
    const view = await renderView(dashboard(playwright('one')), { clipboardDenied: true });
    const revision = view.content.findClass('evidence-revision')[0];
    const copy = revision.findClass('evidence-copy-button')[0];
    await copy.dispatch('click');
    expect(view.clipboardWrites).toHaveLength(0);
    expect(revision.findClass('evidence-full-revision')[0].hidden).toBe(false);
    expect(revision.findClass('evidence-revision-toggle')[0].getAttribute('aria-expanded')).toBe('true');
    expect(copy.dataset.copyState).toBe('idle');
    const feedback = revision.findClass('evidence-copy-feedback')[0];
    expect(feedback.dataset.state).toBe('error');
    expect(feedback.textContent).toContain('Unable to copy');
    expect(view.timers.size).toBe(0);
  });

  test('does not offer a copy action for unavailable repository revisions', async () => {
    const run = playwright('unknown');
    run.provenance.application = { commitSha: null, workingTreeState: 'unknown' };
    const view = await renderView(dashboard(run));
    const revision = view.content.findClass('evidence-revision')[1];
    expect(revision.textContent).toBe('Unavailable · unknown');
    expect(revision.findClass('evidence-copy-button')).toHaveLength(0);
  });

  test('copies the selected full canonical test identity from beside its value', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run));
    const identities = view.content.findClass('evidence-test-identities')[0];
    const controls = identities.findClass('evidence-identity-controls')[0];
    const copy = controls.findClass('evidence-copy-button')[0];
    const feedback = identities.findClass('evidence-copy-feedback')[0];
    expect(controls.children).toEqual([controls.findClass('evidence-canonical-id')[0], copy]);
    expect(copy.getAttribute('aria-label')).toBe('Copy full test ID');
    await copy.dispatch('click');
    expect(view.clipboardWrites).toEqual([run.capabilities[0].selection.logicalTests[0].testId]);
    expect(copy.dataset.copyState).toBe('copied');
    expect(feedback.textContent).toContain('Copied full');
    view.runTimers();
    expect(copy.dataset.copyState).toBe('idle');
    expect(feedback.textContent).toBe('');
  });

  test('keeps failed identity copies selectable without displaying a success tick', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run), { clipboardDenied: true });
    const identity = view.content.findClass('evidence-identity-detail')[0];
    const copy = identity.findClass('evidence-copy-button')[0];
    await copy.dispatch('click');
    expect(view.clipboardWrites).toHaveLength(0);
    expect(copy.dataset.copyState).toBe('idle');
    expect(identity.findClass('evidence-copy-feedback')[0].dataset.state).toBe('error');
    expect(identity.findClass('evidence-canonical-id')[0].textContent)
      .toBe(run.capabilities[0].selection.logicalTests[0].testId);
  });

  test('uses the same independent copy controls in historical execution provenance', async () => {
    const run = playwright('one');
    const view = await renderView(dashboard(run));
    const history = view.content.findClass('evidence-history')[0];
    const historicalRevision = history.findClass('evidence-revision')[1];
    const historicalCopy = historicalRevision.findClass('evidence-copy-button')[0];
    const currentCopy = view.content.findClass('evidence-revision')[1].findClass('evidence-copy-button')[0];
    const identityCopy = history.findClass('evidence-identity-controls')[0].findClass('evidence-copy-button')[0];
    await historicalCopy.dispatch('click');
    await identityCopy.dispatch('click');
    expect(view.clipboardWrites).toEqual([
      run.provenance.application.commitSha,
      run.capabilities[0].selection.logicalTests[0].testId,
    ]);
    expect(currentCopy.dataset.copyState).toBe('idle');
    expect(historicalCopy.dataset.copyState).toBe('copied');
    expect(identityCopy.dataset.copyState).toBe('copied');
    view.runTimers();
    expect(historicalCopy.dataset.copyState).toBe('idle');
    expect(identityCopy.dataset.copyState).toBe('idle');
  });

  test('renders zero-based performance bars and verified threshold markers from captured observations', async () => {
    const view = await renderView(dashboard(performance('k6')), { capabilityId: 'api-performance' });
    const metrics = view.content.findClass('evidence-performance-metric');
    expect(metrics).toHaveLength(4);
    expect(metrics[0].textContent).toContain('p50');
    expect(metrics[0].findClass('evidence-metric-limit')).toHaveLength(0);
    expect(metrics[1].textContent).toContain('37.56 ms');
    expect(metrics[1].findClass('evidence-metric-limit')[0].style.getPropertyValue('--limit-position'))
      .toBe(`${100 / 250 * 100}%`);
    expect(metrics[2].findClass('evidence-metric-limit')[0].style.getPropertyValue('--limit-position'))
      .toBe(`${200 / 250 * 100}%`);
    expect(metrics[3].textContent).toContain('Minimum: 500');
    expect(view.content.findClass('evidence-metric-scale')[0].textContent).toBe('0 ms 250 ms');
    expect(view.content.findClass('evidence-metric-scale')[1].textContent).toBe('0 650');
    expect(view.content.findClass('evidence-throughput')[0].textContent).toContain('9.83');
    expect(view.content.textContent).toContain('5 passed · 0 failed · 0 not assessed');
  });

  test('uses comparable scales for both workloads within the same full execution', async () => {
    const run = performance('both-workloads');
    run.scope = { source: 'k6', mode: 'full' };
    const original = run.capabilities[0].scenarios[0].result!;
    const second = structuredClone(original);
    second.scenario = 'product-details';
    second.file = 'performance/tests/api/product-details.ts';
    second.thresholds[1].expression = 'p(99)<150';
    run.capabilities[0].scenarios.push({ scenario: 'product-details', result: second });
    run.capabilities[0].coverage = { expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete' };
    run.capabilities[0].recordedResults = 2;
    run.capabilities[0].outcomes.passed = 2;
    run.coverage = { ...run.capabilities[0].coverage };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const panels = view.content.findClass('evidence-scenario');
    expect(panels).toHaveLength(2);
    expect(panels[0].findClass('evidence-metric-scale')[0].textContent)
      .toBe(panels[1].findClass('evidence-metric-scale')[0].textContent);
    const firstLimit = panels[0].findClass('evidence-metric-limit')[0];
    const secondLimit = panels[1].findClass('evidence-metric-limit')[0];
    expect(firstLimit.style.getPropertyValue('--limit-position'))
      .toBe(secondLimit.style.getPropertyValue('--limit-position'));
    expect(panels[1].textContent).toContain('Limit < 150 ms');
  });

  test('shows failed latency beyond its threshold rather than clipping or reporting a pass', async () => {
    const run = performance('k6-failed');
    const result = run.capabilities[0].scenarios[0].result!;
    result.metrics!.responseTime.p95Ms = 150;
    result.metrics!.responseTime.p99Ms = 250;
    result.metrics!.responseTime.maximumMs = 300;
    result.thresholds[0].outcome = 'failed';
    result.thresholds[0].actualValue = 150;
    result.thresholds[1].outcome = 'failed';
    result.thresholds[1].actualValue = 250;
    result.outcome = 'failed';
    run.capabilities[0].outcomes = { passed: 0, failed: 1, 'not-assessed': 0 };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const p95 = view.content.findClass('evidence-performance-metric')[1];
    const fill = parseFloat(p95.findClass('evidence-metric-fill')[0].style.getPropertyValue('--metric-width'));
    const limit = parseFloat(p95.findClass('evidence-metric-limit')[0].style.getPropertyValue('--limit-position'));
    expect(fill).toBeGreaterThan(limit);
    expect(fill).toBeLessThanOrEqual(100);
    expect(p95.findClass('evidence-metric-status-failed')[0].textContent).toBe('Failed');
  });

  test('omits performance visualisations without measured workload evidence', async () => {
    const run = performance('no-measurements');
    const result = run.capabilities[0].scenarios[0].result!;
    const { metrics: _metrics, ...unmeasured } = result;
    run.capabilities[0].scenarios[0].result = {
      ...unmeasured, executionStatus: 'completed', outcome: 'not-assessed',
      thresholds: result.thresholds.map(({ actualValue: _value, ...threshold }) => ({
        ...threshold, outcome: 'not-assessed' as const,
      })),
    };
    run.capabilities[0].outcomes = { passed: 0, failed: 0, 'not-assessed': 1 };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    expect(view.content.findClass('evidence-metric-track')).toHaveLength(0);
    expect(view.content.textContent).toContain('No workload measurements recorded.');
    expect(view.content.textContent).toContain('0 passed · 0 failed · 5 not assessed');
  });

  test('does not invent a threshold marker for an unsupported expression', async () => {
    const run = performance('unsupported-limit');
    run.capabilities[0].scenarios[0].result!.thresholds[0].expression = 'p(95)<=100';
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const p95 = view.content.findClass('evidence-performance-metric')[1];
    expect(p95.textContent).toContain('37.56 ms');
    expect(p95.findClass('evidence-metric-limit')).toHaveLength(0);
    expect(view.content.textContent).toContain('p(95)<=100');
  });

  test('animates each metric bar independently when it enters the viewport', async () => {
    const view = await renderView(dashboard(performance('k6')), {
      capabilityId: 'api-performance', reducedMotion: false,
    });
    const tracks = view.content.findClass('evidence-metric-track');
    expect(tracks).toHaveLength(4);
    expect(tracks.every(track => track.dataset.metricMotion === 'pending')).toBe(true);
    view.intersect(tracks[0], true);
    expect(tracks[0].dataset.metricMotion).toBe('playing');
    expect(tracks[1].dataset.metricMotion).toBe('pending');
    expect(view.observed.has(tracks[0])).toBe(false);
    view.intersect(tracks[0], true);
    expect(tracks[0].dataset.metricMotion).toBe('playing');
  });

  test('preserves visible metrics when reduced motion is preferred or observation fails', async () => {
    for (const options of [{ reducedMotion: true }, { reducedMotion: false, observerFails: true }]) {
      const view = await renderView(dashboard(performance('k6')), {
        capabilityId: 'api-performance', ...options,
      });
      const tracks = view.content.findClass('evidence-metric-track');
      expect(tracks).toHaveLength(4);
      expect(tracks.every(track => track.dataset.metricMotion !== 'pending')).toBe(true);
      expect(view.content.textContent).toContain('37.56 ms');
    }
  });

  test('presents all configured performance thresholds in readable language without removing raw evidence', async () => {
    const view = await renderView(dashboard(performance('readable-thresholds')), { capabilityId: 'api-performance' });
    const rows = view.content.findClass('evidence-threshold-assessment');
    expect(rows).toHaveLength(5);
    expect(rows.map(row => row.findClass('evidence-threshold-heading')[0].textContent)).toEqual([
      '95th percentile response time Passed',
      '99th percentile response time Passed',
      'Request failure rate Passed',
      'Response check pass rate Passed',
      'Workload request volume Passed',
    ]);
    expect(rows.map(row => row.findClass('evidence-threshold-requirement')[0].textContent)).toEqual([
      'Requirement: Below 100 ms', 'Requirement: Below 200 ms',
      'Requirement: Exactly 0%', 'Requirement: Exactly 100%', 'Requirement: At least 500 requests',
    ]);
    const recorded = rows.map(row => row.findClass('evidence-threshold-recorded')[0].textContent);
    expect(recorded).toEqual([
      'Recorded: 37.56 ms', 'Recorded: 70.84 ms', 'Recorded: 0%', 'Recorded: 100%', 'Recorded: 590',
    ]);
    const raw = view.content.findClass('evidence-raw-thresholds')[0];
    expect(raw.open).toBe(false);
    expect(raw.textContent).toContain('http_req_duration{phase:workload} p(95)<100: Passed · 37.56 ms');
    expect(raw.textContent).toContain('checks{phase:workload} rate==1: Passed · 1 (ratio)');
  });

  test('uses configured operators and limits, preserves recorded failures and avoids rounding a nonzero failure rate to zero', async () => {
    const run = performance('different-thresholds');
    const result = run.capabilities[0].scenarios[0].result!;
    result.thresholds[0] = { ...result.thresholds[0], expression: 'p(95)<=35.5', outcome: 'failed', actualValue: 37.56 };
    result.thresholds[2] = { ...result.thresholds[2], expression: 'rate==0', outcome: 'failed', actualValue: 0.00001 };
    result.thresholds[3] = { ...result.thresholds[3], expression: 'rate==1', outcome: 'failed', actualValue: 0.99999 };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const rows = view.content.findClass('evidence-threshold-assessment');
    expect(rows[0].textContent).toContain('Requirement: At most 35.5 ms');
    expect(rows[0].textContent).toContain('Failed');
    expect(rows[2].textContent).toContain('Recorded: <0.01%');
    expect(rows[3].textContent).toContain('Recorded: >99.99%');
    expect(view.content.findClass('evidence-raw-thresholds')[0].textContent).toContain('0.00001 (ratio)');
  });

  test('distinguishes unassessed thresholds with recorded observations from missing measurements', async () => {
    const run = performance('unassessed-thresholds');
    const result = run.capabilities[0].scenarios[0].result!;
    result.thresholds[0] = { ...result.thresholds[0], outcome: 'not-assessed', actualValue: 37.56 };
    result.thresholds[1] = { ...result.thresholds[1], outcome: 'not-assessed', actualValue: undefined };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const rows = view.content.findClass('evidence-threshold-assessment');
    expect(rows[0].textContent).toContain('Not assessed');
    expect(rows[0].textContent).toContain('Recorded: 37.56 ms');
    expect(rows[1].textContent).toContain('Not assessed');
    expect(rows[1].textContent).toContain('Recorded: Not recorded');
  });

  test('retains unknown threshold expressions without inventing a stakeholder-facing interpretation', async () => {
    const run = performance('custom-expression');
    const result = run.capabilities[0].scenarios[0].result!;
    result.thresholds[0] = { ...result.thresholds[0], expression: 'p(95)!=100', outcome: 'not-assessed' };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance' });
    const first = view.content.findClass('evidence-threshold-assessment')[0];
    expect(first.textContent).toContain('Additional threshold');
    expect(first.textContent).toContain('Requirement: See raw k6 expression');
    expect(first.textContent).not.toContain('Below 100 ms');
    expect(view.content.findClass('evidence-raw-thresholds')[0].textContent).toContain('p(95)!=100');
  });

  test('displays performance workload observations and threshold assessments', async () => {
    const view = await renderView(dashboard(performance('k6')), { capabilityId: 'api-performance' });
    expect(view.content.textContent).toContain('Catalogue browsing');
    expect(view.content.textContent).toContain('p95');
    expect(view.content.textContent).toContain('Threshold assessments');
    expect(view.content.textContent).toContain('590');
  });
});

/** Synthetic measured intervals. The native trend is derived from the
 * declared samples, not used to fabricate the time series. */
function measuredResponseTimes(result: PerformanceResult, values: [number, number | null][]) {
  const intervals: ResponseTimeInterval[] = values.map(([sampleCount, value], index) => ({
    startMs: index * 5000, endMs: (index + 1) * 5000, sampleCount,
    statistics: value === null ? null : { averageMs: value, minimumMs: value, maximumMs: value },
  }));
  const samples = values.flatMap(([sampleCount, value]) => value === null ? [] : Array<number>(sampleCount).fill(value));
  samples.sort((a, b) => a - b);
  const percentile = (ratio: number) => {
    const index = (samples.length - 1) * ratio;
    const lower = Math.floor(index);
    return samples[lower] + (samples[Math.ceil(index)] - samples[lower]) * (index - lower);
  };
  const metrics = result.metrics!;
  metrics.responseTime = {
    count: samples.length, averageMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    minimumMs: samples[0], maximumMs: samples[samples.length - 1], medianMs: percentile(0.5),
    p90Ms: percentile(0.9), p95Ms: percentile(0.95), p99Ms: percentile(0.99),
  };
  metrics.requests.count = samples.length;
  metrics.checks = metrics.checks.map(check => ({ ...check, passedCount: samples.length, failedCount: 0 }));
  metrics.responseTimeSeries = {
    metric: 'http_req_duration{phase:workload}', unit: 'milliseconds',
    origin: 'first-workload-response', intervalMs: 5000, intervals,
  };
  result.thresholds[0].actualValue = metrics.responseTime.p95Ms;
  result.thresholds[1].actualValue = metrics.responseTime.p99Ms;
  result.thresholds[4].actualValue = samples.length;
  return metrics.responseTimeSeries;
}

function measuredPerformance(id: string, values: [number, number | null][] = [
  [50, 10], [0, null], [40, 20], [500, 30],
]) {
  const run = performance(id);
  measuredResponseTimes(run.capabilities[0].scenarios[0].result!, values);
  return run;
}

function completePerformanceScope(run: PerformanceExecutionSummary, secondValues: [number, number | null][]) {
  run.scope = { source: 'k6', mode: 'full' };
  const second = structuredClone(run.capabilities[0].scenarios[0].result!);
  second.scenario = 'product-details';
  second.file = 'performance/tests/api/product-details.ts';
  second.thresholds[1].expression = 'p(99)<150';
  measuredResponseTimes(second, secondValues);
  run.capabilities[0].scenarios.push({ scenario: 'product-details', result: second });
  run.capabilities[0].coverage = { expected: 2, complete: 2, partial: 0, missing: 0, completeness: 'complete' };
  run.capabilities[0].recordedResults = 2;
  run.capabilities[0].outcomes.passed = 2;
  run.coverage = { ...run.capabilities[0].coverage };
  return run;
}

async function openDetails(node: ViewNode) {
  node.open = true;
  await node.dispatch('toggle');
}

test.describe('Dynamic performance response-time graphs', () => {
  const options = { capabilityId: 'api-performance' };
  const graphNode = (view: Awaited<ReturnType<typeof renderView>>) => view.content.findClass('evidence-response-times')[0];

  test('reveals each current workload series once when it enters the viewport without modifying observations', async () => {
    const run = completePerformanceScope(measuredPerformance('current-motion'), [[295, 40], [295, 70]]);
    const view = await renderView(dashboard(run), { ...options, reducedMotion: false });
    const [firstPlot, secondPlot] = view.content.findClass('evidence-response-plot');
    const [first, second] = view.content.findClass('evidence-response-series');
    const recordedLine = first.findClass('evidence-response-line')[0];
    const coordinates = recordedLine.getAttribute('points');
    expect(first.dataset.responseMotion).toBe('pending');
    expect(second.dataset.responseMotion).toBe('pending');
    expect(view.observed.has(first)).toBe(false);
    expect(view.observed.has(second)).toBe(false);
    expect(view.observed.has(firstPlot)).toBe(true);
    view.intersect(firstPlot, false);
    expect(first.dataset.responseMotion).toBe('pending');
    view.intersect(firstPlot, true);
    expect(first.dataset.responseMotion).toBe('playing');
    expect(second.dataset.responseMotion).toBe('pending');
    expect(view.observed.has(firstPlot)).toBe(false);
    expect(view.observed.has(secondPlot)).toBe(true);
    await first.dispatch('animationend');
    expect(first.dataset.responseMotion).toBe('complete');
    view.intersect(firstPlot, true);
    expect(first.dataset.responseMotion).toBe('complete');
    expect(recordedLine.getAttribute('points')).toBe(coordinates);
    expect(graphNode(view).findClass('evidence-response-summary')[0].textContent).toContain('30.00 ms');
  });

  test('initialises lazily disclosed historical series independently and never replays a finished reveal', async () => {
    const run = completePerformanceScope(measuredPerformance('history-motion'), [[295, 40], [295, 70]]);
    const view = await renderView(dashboard(run), { ...options, reducedMotion: false });
    const row = view.content.findClass('evidence-history-entry')[0];
    expect(row.findClass('evidence-response-series')).toHaveLength(0);
    await openDetails(row);
    const [catalogue, product] = row.findClass('evidence-history-response');
    await openDetails(product);
    expect(catalogue.findClass('evidence-response-series')).toHaveLength(0);
    const plot = product.findClass('evidence-response-plot')[0];
    const drawing = product.findClass('evidence-response-series')[0];
    expect(view.observed.has(plot)).toBe(true);
    expect(view.observed.has(drawing)).toBe(false);
    expect(drawing.dataset.responseMotion).toBe('pending');
    view.intersect(plot, true);
    expect(drawing.dataset.responseMotion).toBe('playing');
    product.open = false;
    await product.dispatch('toggle');
    await drawing.dispatch('animationcancel');
    expect(drawing.dataset.responseMotion).toBe('complete');
    await openDetails(product);
    expect(product.findClass('evidence-response-series')).toEqual([drawing]);
    expect(drawing.dataset.responseMotion).toBe('complete');
    await openDetails(catalogue);
    expect(catalogue.findClass('evidence-response-series')[0].dataset.responseMotion).toBe('pending');
    expect(view.content.findClass('evidence-response-series')[0].dataset.responseMotion).toBe('pending');
  });

  test('initialises the selected execution series without replaying a previously revealed origin', async () => {
    const local = measuredPerformance('local-motion', [[295, 15], [295, 25]]);
    local.provenance = { origin: 'local', framework: local.provenance.framework, application: local.provenance.application };
    const ci = measuredPerformance('ci-motion');
    const view = await renderView(dashboard(ci, local), { ...options, reducedMotion: false });
    await view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'ci')!.dispatch('click');
    const current = graphNode(view).findClass('evidence-response-series')[0];
    expect(current.findClass('evidence-response-line-ci')).toHaveLength(1);
    view.intersect(graphNode(view).findClass('evidence-response-plot')[0], true);
    await current.dispatch('animationend');
    await view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'local')!.dispatch('click');
    const next = graphNode(view).findClass('evidence-response-series')[0];
    expect(next.dataset.responseMotion).toBe('pending');
    expect(next.findClass('evidence-response-line-local')).toHaveLength(1);
    await view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'ci')!.dispatch('click');
    expect(graphNode(view).findClass('evidence-response-series')[0]).toBe(current);
    expect(current.dataset.responseMotion).toBe('complete');
  });

  for (const fallback of [
    { reducedMotion: true },
    { observerUnavailable: true },
    { observerFails: true },
  ]) {
    test(`retains the full recorded series when ${Object.keys(fallback)[0]}`, async () => {
      const view = await renderView(dashboard(measuredPerformance('motion-fallback')), {
        ...options, reducedMotion: false, ...fallback,
      });
      const current = graphNode(view).findClass('evidence-response-series')[0];
      expect(current.dataset.responseMotion).not.toBe('pending');
      expect(current.dataset.responseMotion).not.toBe('playing');
      expect(view.observed.has(current)).toBe(false);
      expect(view.observed.has(graphNode(view).findClass('evidence-response-plot')[0])).toBe(false);
      expect(current.findClass('evidence-response-line')[0].getAttribute('points'))
        .toBe('20.833333,50.000000 29.166667,25.000000');
      await openDetails(view.content.findClass('evidence-history-entry')[0]);
      const response = view.content.findClass('evidence-history-response')[0];
      await openDetails(response);
      const historical = response.findClass('evidence-response-series')[0];
      expect(historical.dataset.responseMotion).not.toBe('pending');
      expect(historical.dataset.responseMotion).not.toBe('playing');
      expect(view.observed.has(historical)).toBe(false);
      expect(view.observed.has(response.findClass('evidence-response-plot')[0])).toBe(false);
    });
  }

  test('finishes both playing and pending series when reduced motion is enabled during viewing', async () => {
    const run = completePerformanceScope(measuredPerformance('motion-change'), [[295, 40], [295, 70]]);
    const view = await renderView(dashboard(run), { ...options, reducedMotion: false });
    const [firstPlot, secondPlot] = view.content.findClass('evidence-response-plot');
    const [first, second] = view.content.findClass('evidence-response-series');
    view.intersect(firstPlot, true);
    expect(first.dataset.responseMotion).toBe('playing');
    expect(second.dataset.responseMotion).toBe('pending');
    view.setReducedMotion(true);
    expect(first.dataset.responseMotion).toBe('complete');
    expect(second.dataset.responseMotion).toBe('complete');
    expect(view.observed.has(firstPlot)).toBe(false);
    expect(view.observed.has(secondPlot)).toBe(false);
    view.setReducedMotion(false);
    view.intersect(secondPlot, true);
    expect(second.dataset.responseMotion).toBe('complete');
  });

  test('uses a 2.5-second clipping reveal only on the series and disables it for reduced motion', () => {
    const css = readFileSync(resolve('docs/assets/css/execution-evidence.css'), 'utf8');
    expect(css).not.toMatch(/\.evidence-response-series\[data-response-motion="pending"\]/);
    expect(css).toMatch(/\.evidence-response-series\[data-response-motion="playing"\] \{\s*animation: evidence-response-draw 2\.5s cubic-bezier\(0\.16, 1, 0\.3, 1\);\s*\}/);
    expect(css).toMatch(/@keyframes evidence-response-draw \{\s*from \{ clip-path: inset\(-4px 100% -4px -4px\); \}\s*to \{ clip-path: inset\(-4px -4px -4px -4px\); \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.evidence-response-series\[data-response-motion\] \{\s*clip-path: none;\s*animation: none;/);
  });

  test('keeps pending current and historical drawings unmasked if the observer never delivers entries', async () => {
    const view = await renderView(dashboard(measuredPerformance('observer-silent')), {
      ...options, reducedMotion: false,
    });
    const current = graphNode(view).findClass('evidence-response-series')[0];
    await openDetails(view.content.findClass('evidence-history-entry')[0]);
    const response = view.content.findClass('evidence-history-response')[0];
    await openDetails(response);
    const historical = response.findClass('evidence-response-series')[0];

    for (const drawing of [current, historical]) {
      expect(drawing.dataset.responseMotion).toBe('pending');
      expect(view.observed.has(drawing)).toBe(false);
      expect(drawing.findClass('evidence-response-line')[0].getAttribute('points'))
        .toBe('20.833333,50.000000 29.166667,25.000000');
    }
    // Without a playing state, no clipping or animation may hide the
    // drawing. The base styles are deliberately visible (fail open).
    const css = readFileSync(resolve('docs/assets/css/execution-evidence.css'), 'utf8');
    expect(css).not.toMatch(/\.evidence-response-series\[data-response-motion="pending"\]/);
    const baseRules = [...css.matchAll(/(?:^|[\n,])\s*\.evidence-response-(?:series|plot)\s*\{([^}]*)\}/g)];
    expect(baseRules.length).toBeGreaterThanOrEqual(2);
    for (const rule of baseRules) {
      expect(rule[1]).not.toMatch(/(?:clip(?:-path)?|mask(?:-image)?|visibility|opacity|animation|display)\s*:/);
    }
  });

  test('preserves the measured series through the dashboard projection without rewriting observations', () => {
    const run = measuredPerformance('measured');
    const projection = dashboard(run);
    const entry = projection.capabilities.find(item => item.capabilityId === 'api-performance')!.groups[0].executions[0];
    if (entry.result.kind !== 'performance') throw new Error('Expected performance projection');
    expect(entry.result.scenarios[0].result?.metrics?.responseTimeSeries).toEqual(
      run.capabilities[0].scenarios[0].result?.metrics?.responseTimeSeries,
    );
  });

  test('plots actual interval means at interval midpoints on a zero-based scale', async () => {
    const view = await renderView(dashboard(measuredPerformance('measured')), options);
    const graph = graphNode(view);
    expect(graph.dataset.executionId).toBe('measured');
    expect(graph.findClass('evidence-response-y-axis')[0].textContent).toBe('40 30 20 10 0');
    expect(graph.findClass('evidence-response-x-axis')[0].textContent).toBe('0 15 30 45 60 s');
    const line = graph.findClass('evidence-response-line')[0];
    expect(line.getAttribute('points')).toBe('20.833333,50.000000 29.166667,25.000000');
    const isolated = graph.findClass('evidence-response-point')[0];
    expect(isolated.style.getPropertyValue('left')).toBe('4.166667%');
    expect(isolated.style.getPropertyValue('top')).toBe('75.000000%');
    expect(graph.findClass('evidence-response-graph')[0].getAttribute('aria-hidden')).toBe('true');
    expect(graph.textContent).toContain('recorded mean response time in milliseconds by five-second interval');
  });

  test('splits line segments at missing intervals, never joining through unobserved measurements', async () => {
    const run = measuredPerformance('gap', [[100, 10], [100, 20], [0, null], [90, 25], [300, 30]]);
    const view = await renderView(dashboard(run), options);
    const lines = graphNode(view).findClass('evidence-response-line');
    expect(lines).toHaveLength(2);
    expect(lines[0].getAttribute('points')).toBe('4.166667,75.000000 12.500000,50.000000');
    expect(lines[1].getAttribute('points')).toBe('29.166667,37.500000 37.500000,25.000000');
  });

  test('displays a recorded zero as an observed point on the baseline', async () => {
    const view = await renderView(dashboard(measuredPerformance('zero', [[590, 0]])), options);
    const graph = graphNode(view);
    expect(graph.findClass('evidence-response-line')).toHaveLength(0);
    expect(graph.findClass('evidence-response-point')[0].style.getPropertyValue('top')).toBe('100.000000%');
    expect(graph.findClass('evidence-response-summary')[0].textContent).toContain('0.00 ms');
  });

  test('displays the captured workload-wide average and peak rather than averaging interval means', async () => {
    const graph = graphNode(await renderView(dashboard(measuredPerformance('average')), options));
    expect(graph.findClass('evidence-response-summary')[0].textContent)
      .toContain('Average response time 27.63 ms');
    expect(graph.findClass('evidence-response-summary')[0].textContent)
      .toContain('Peak response time 30.00 ms');
  });

  test('reports the maximum observed request rather than the highest interval mean', async () => {
    const run = performance('peak');
    const metrics = run.capabilities[0].scenarios[0].result!.metrics!;
    metrics.responseTimeSeries = {
      metric: 'http_req_duration{phase:workload}', unit: 'milliseconds',
      origin: 'first-workload-response', intervalMs: 5000,
      intervals: [{
        startMs: 0, endMs: 5000, sampleCount: metrics.responseTime.count,
        statistics: {
          averageMs: metrics.responseTime.averageMs,
          minimumMs: metrics.responseTime.minimumMs,
          maximumMs: metrics.responseTime.maximumMs,
        },
      }],
    };
    const graph = graphNode(await renderView(dashboard(run), options));
    expect(graph.findClass('evidence-response-summary')[0].textContent).toContain('Peak response time 87.48 ms');
    expect(graph.findClass('evidence-response-y-axis')[0].textContent).toBe('40 30 20 10 0');
  });

  test('discloses each interval sample count and statistics through a native expandable table', async () => {
    const graph = graphNode(await renderView(dashboard(measuredPerformance('table')), options));
    const details = graph.findClass('evidence-response-data')[0];
    expect(details.open).toBe(false);
    expect(details.findClass('evidence-response-table')).toHaveLength(0);
    await openDetails(details);
    expect(details.findClass('evidence-response-interval').map(row => row.textContent)).toEqual([
      '0–5 s 50 10.00 10.00 10.00',
      '5–10 s 0 — — —',
      '10–15 s 40 20.00 20.00 20.00',
      '15–20 s 500 30.00 30.00 30.00',
    ]);
    const container = details.findClass('evidence-response-table-container')[0];
    expect(container.getAttribute('aria-label')).toBe('Catalogue browsing interval data table');
    await openDetails(details);
    expect(details.findClass('evidence-response-table')).toHaveLength(1);
  });

  test('distinguishes local solid and CI dashed observations without mixing execution lanes', async () => {
    const local = measuredPerformance('local', [[200, 15], [390, 25]]);
    local.provenance = { origin: 'local', framework: local.provenance.framework, application: local.provenance.application };
    const ci = measuredPerformance('ci');
    const view = await renderView(dashboard(ci, local), options);
    await view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'local')!.dispatch('click');
    let graph = graphNode(view);
    expect(graph.dataset.executionId).toBe('local');
    expect(graph.dataset.origin).toBe('local');
    expect(graph.findClass('evidence-response-key-local')).toHaveLength(1);
    expect(graph.findClass('evidence-response-line-local')).toHaveLength(1);
    expect(graph.findClass('evidence-response-line-ci')).toHaveLength(0);
    await view.content.findClass('evidence-source-card').find(card => card.dataset.lane === 'ci')!.dispatch('click');
    graph = graphNode(view);
    expect(graph.dataset.executionId).toBe('ci');
    expect(graph.dataset.origin).toBe('ci');
    expect(graph.findClass('evidence-response-key-ci')).toHaveLength(1);
    expect(graph.findClass('evidence-response-line-ci')).toHaveLength(1);
    expect(graph.findClass('evidence-response-line-local')).toHaveLength(0);
    expect(view.content.findClass('evidence-response-times')).toHaveLength(1);
  });

  test('keeps full performance and targeted workload response observations separate', async () => {
    const full = completePerformanceScope(measuredPerformance('full', [[590, 20]]), [[590, 25]]);
    const targeted = measuredPerformance('targeted', [[590, 50]]);
    const view = await renderView(dashboard(full, targeted), options);
    expect(view.content.findClass('evidence-response-times').map(graph => graph.dataset.executionId))
      .toEqual(['full', 'full']);
    await view.content.findClass('evidence-scope-choice').find(choice => choice.dataset.scope === 'targeted')!.dispatch('click');
    expect(view.content.findClass('evidence-response-times').map(graph => graph.dataset.executionId))
      .toEqual(['targeted']);
    expect(graphNode(view).findClass('evidence-response-summary')[0].textContent).toContain('50.00 ms');
  });

  test('retains comparable axes for two workloads within the same execution', async () => {
    const run = completePerformanceScope(measuredPerformance('full'), [[295, 40], [295, 70]]);
    const view = await renderView(dashboard(run), options);
    const graphs = view.content.findClass('evidence-response-times');
    expect(graphs).toHaveLength(2);
    expect(graphs.map(graph => graph.findClass('evidence-response-y-axis')[0].textContent))
      .toEqual(['80 60 40 20 0', '80 60 40 20 0']);
    expect(graphs.map(graph => graph.findClass('evidence-response-x-axis')[0].textContent))
      .toEqual(['0 15 30 45 60 s', '0 15 30 45 60 s']);
    expect(graphs[0].findClass('evidence-response-summary')[0].textContent).toContain('30.00 ms');
    expect(graphs[1].findClass('evidence-response-summary')[0].textContent).toContain('70.00 ms');
    expect(view.content.findClass('evidence-performance-metric')).toHaveLength(8);
    expect(view.content.findClass('evidence-threshold-assessment')).toHaveLength(10);
  });

  test('extends the shared time axis when a recorded observation lies in the graceful-stop window', async () => {
    const second: [number, number | null][] = [[295, 20], ...Array<[number, null]>(12).fill([0, null]), [295, 30]];
    const run = completePerformanceScope(measuredPerformance('late'), second);
    const view = await renderView(dashboard(run), options);
    const graphs = view.content.findClass('evidence-response-times');
    expect(graphs.map(graph => graph.findClass('evidence-response-x-axis')[0].textContent))
      .toEqual(['0 17.5 35 52.5 70 s', '0 17.5 35 52.5 70 s']);
    const points = graphs[1].findClass('evidence-response-point');
    expect(points).toHaveLength(2);
    expect(points[1].style.getPropertyValue('left')).toBe('96.428571%');
  });

  test('renders older recorded history only when its response times are expanded and never substitutes the current series', async () => {
    const latest = measuredPerformance('latest', [[295, 30], [295, 40]]);
    latest.finishedAt = '2026-12-24T08:00:00Z';
    const earlier = measuredPerformance('earlier', [[295, 10], [295, 20]]);
    const view = await renderView(dashboard(latest, earlier), options);
    expect(graphNode(view).dataset.executionId).toBe('latest');
    const rows = view.content.findClass('evidence-history-entry');
    expect(rows[1].findClass('evidence-response-times')).toHaveLength(0);
    await openDetails(rows[1]);
    expect(rows[1].findClass('evidence-history-measurement')).toHaveLength(6);
    const response = rows[1].findClass('evidence-history-response')[0];
    expect(response.open).toBe(false);
    expect(rows[1].findClass('evidence-response-times')).toHaveLength(0);
    await openDetails(response);
    const historical = rows[1].findClass('evidence-response-times')[0];
    expect(historical.dataset.executionId).toBe('earlier');
    expect(historical.findClass('evidence-response-summary')[0].textContent).toContain('15.00 ms');
    expect(graphNode(view).findClass('evidence-response-summary')[0].textContent).toContain('35.00 ms');
    expect(rows[1].textContent).toContain('10 VUs');
    response.open = false;
    await response.dispatch('toggle');
    await openDetails(response);
    expect(rows[1].findClass('evidence-response-times')).toHaveLength(1);
    expect(rows[0].findClass('evidence-response-times')).toHaveLength(0);
  });

  test('keeps historical workload response disclosures and interval tables independently expandable', async () => {
    const run = completePerformanceScope(measuredPerformance('historical-full', [[295, 10], [295, 20]]), [[295, 40], [295, 70]]);
    const view = await renderView(dashboard(run), options);
    const row = view.content.findClass('evidence-history-entry')[0];
    await openDetails(row);
    const panels = row.findClass('evidence-history-workload');
    const [catalogue, product] = row.findClass('evidence-history-response');
    expect(panels).toHaveLength(2);
    expect(row.findClass('evidence-history-measurement')).toHaveLength(12);
    expect(catalogue.open).toBe(false);
    expect(product.open).toBe(false);
    expect(row.findClass('evidence-response-times')).toHaveLength(0);
    expect((catalogue.children[0] as ViewNode).textContent).toBe('Response times');
    expect((catalogue.children[0] as ViewNode).getAttribute('aria-label')).toBe('Response times for Catalogue browsing');
    expect((product.children[0] as ViewNode).getAttribute('aria-label')).toBe('Response times for Product details');
    for (const panel of panels) {
      const classes = panel.children.slice(1).map(item => (item as ViewNode).className);
      expect(classes).toEqual(['evidence-history-measurements', 'evidence-history-threshold-summary',
        'evidence-raw-thresholds', 'evidence-history-response']);
    }
    // Opening one workload leaves the other graph and both tables unopened.
    await openDetails(product);
    expect(catalogue.findClass('evidence-response-times')).toHaveLength(0);
    expect(product.findClass('evidence-response-times')).toHaveLength(1);
    expect(product.findClass('evidence-response-summary')[0].textContent).toContain('55.00 ms');
    expect(product.findClass('evidence-response-table')).toHaveLength(0);
    await openDetails(product.findClass('evidence-response-data')[0]);
    expect(product.findClass('evidence-response-interval')).toHaveLength(2);
    await openDetails(catalogue);
    expect(catalogue.findClass('evidence-response-summary')[0].textContent).toContain('15.00 ms');
    expect(catalogue.findClass('evidence-response-table')).toHaveLength(0);
    expect([catalogue, product].map(node => node.findClass('evidence-response-y-axis')[0].textContent))
      .toEqual(['80 60 40 20 0', '80 60 40 20 0']);
    expect(row.findClass('evidence-history-measurement')).toHaveLength(12);
  });

  test('retains historical summary-only metrics in an optional response disclosure without synthesising a graph', async () => {
    const earlier = performance('summary-only');
    const latest = measuredPerformance('with-series');
    latest.finishedAt = '2026-12-24T08:00:00Z';
    const view = await renderView(dashboard(latest, earlier), options);
    const row = view.content.findClass('evidence-history-entry')[1];
    await openDetails(row);
    const response = row.findClass('evidence-history-response')[0];
    expect(response.open).toBe(false);
    expect(row.findClass('evidence-history-measurement')).toHaveLength(6);
    await openDetails(response);
    expect(response.findClass('evidence-response-unavailable')[0].textContent)
      .toBe('Response time intervals were not recorded for this execution.');
    expect(response.findClass('evidence-response-summary')[0].textContent).toContain('25.00 ms');
    expect(response.findClass('evidence-response-graph')).toHaveLength(0);
    expect(response.findClass('evidence-response-data')).toHaveLength(0);
    expect(graphNode(view).dataset.executionId).toBe('with-series');
    expect(graphNode(view).findClass('evidence-response-graph')).toHaveLength(1);
  });

  test('keeps the last complete series separate from a newer incomplete attempt', async () => {
    const completeRun = measuredPerformance('complete', [[295, 10], [295, 20]]);
    const latest = measuredPerformance('incomplete', [[295, 50], [295, 60]]);
    latest.finishedAt = '2026-12-24T08:00:00Z';
    latest.executionStatus = 'interrupted';
    const partial: CoverageCounts = { expected: 1, complete: 0, missing: 0, partial: 1, completeness: 'partial' };
    latest.coverage = { ...partial };
    latest.capabilities[0].coverage = { ...partial };
    latest.capabilities[0].outcomes = { passed: 0, failed: 0, 'not-assessed': 1 };
    const result = latest.capabilities[0].scenarios[0].result!;
    latest.capabilities[0].scenarios[0].result = { ...result, executionStatus: 'interrupted', outcome: 'not-assessed' };
    const view = await renderView(dashboard(latest, completeRun), options);
    expect(graphNode(view).dataset.executionId).toBe('complete');
    expect(view.content.textContent).toContain('Newer attempt did not complete');
    const row = view.content.findClass('evidence-history-entry')[0];
    await openDetails(row);
    expect(row.findClass('evidence-response-times')).toHaveLength(0);
    await openDetails(row.findClass('evidence-history-response')[0]);
    expect(row.findClass('evidence-response-times')[0].dataset.executionId).toBe('incomplete');
    expect(row.textContent).toContain('55.00 ms');
  });

  test('does not borrow a historical interval series when the current complete execution has summary-only metrics', async () => {
    const latest = performance('legacy-current');
    latest.finishedAt = '2026-12-24T08:00:00Z';
    const older = measuredPerformance('with-intervals');
    const view = await renderView(dashboard(latest, older), options);
    const graph = graphNode(view);
    expect(graph.findClass('evidence-response-unavailable')[0].textContent)
      .toBe('Response time intervals were not recorded for this execution.');
    expect(graph.findClass('evidence-response-graph')).toHaveLength(0);
    expect(graph.findClass('evidence-response-data')).toHaveLength(0);
    expect(graph.findClass('evidence-response-summary')[0].textContent).toContain('25.00 ms');
    const row = view.content.findClass('evidence-history-entry')[1];
    await openDetails(row);
    expect(view.content.findClass('evidence-response-graph')).toHaveLength(0);
    await openDetails(row.findClass('evidence-history-response')[0]);
    expect(view.content.findClass('evidence-response-graph')).toHaveLength(1);
  });

  for (const [name, mutate] of [
    ['invalid units', (series: PerformanceResponseTimeSeries) => { Reflect.set(series, 'unit', 'seconds'); }],
    ['incorrect origin', (series: PerformanceResponseTimeSeries) => { Reflect.set(series, 'origin', 'setup'); }],
    ['wrong interval width', (series: PerformanceResponseTimeSeries) => { Reflect.set(series, 'intervalMs', 6000); }],
    ['oversized interval list', (series: PerformanceResponseTimeSeries) => { series.intervals = Array(721).fill(series.intervals[0]); }],
    ['missing internal window', (series: PerformanceResponseTimeSeries) => { series.intervals.splice(1, 1); }],
    ['fabricated empty-window statistics', (series: PerformanceResponseTimeSeries) => { series.intervals[1].statistics = { averageMs: 0, minimumMs: 0, maximumMs: 0 }; }],
    ['inconsistent sample counts', (series: PerformanceResponseTimeSeries) => { series.intervals[0].sampleCount--; }],
    ['inconsistent measured mean', (series: PerformanceResponseTimeSeries) => { series.intervals[3].statistics = { averageMs: 40, minimumMs: 40, maximumMs: 40 }; }],
  ] as const) {
    test(`does not plot ${name} or remove the valid summary and thresholds`, async () => {
      const run = measuredPerformance('invalid');
      mutate(run.capabilities[0].scenarios[0].result!.metrics!.responseTimeSeries!);
      const view = await renderView(dashboard(run), options);
      const graph = graphNode(view);
      expect(graph.findClass('evidence-response-unavailable')[0].textContent).toContain('measurements are inconsistent');
      expect(graph.findClass('evidence-response-graph')).toHaveLength(0);
      expect(graph.findClass('evidence-response-data')).toHaveLength(0);
      expect(view.content.findClass('evidence-performance-metric')).toHaveLength(4);
      expect(view.content.findClass('evidence-threshold-assessment')).toHaveLength(5);
    });
  }
});

// Deliberately small, typed projection fixtures. Admission and aggregation
// are exercised independently by the coordinated publication integration suite.
function regressionIdentity(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
}

function regressionResult(index = 1, origin: FullRegressionDashboardGroup['origin'] = 'local'): FullRegressionSummary {
  const provenance = origin === 'local' ? {
    origin: 'local' as const,
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' as const },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' as const },
  } : {
    origin: 'github-actions' as const,
    framework: { commitSha: 'a'.repeat(40), workingTreeState: 'clean' as const },
    application: { commitSha: 'b'.repeat(40), workingTreeState: 'dirty' as const },
    workflow: 'Full Regression Tests', runId: '1234567', runAttempt: 1, ref: 'refs/heads/main',
    eventName: 'workflow_dispatch',
  };
  const startedAt = `2026-12-27T10:${String(index).padStart(2, '0')}:00.000Z`;
  const finishedAt = `2026-12-27T10:${String(index).padStart(2, '0')}:59.000Z`;
  const capabilities = (['standalone-ui', 'standalone-api', 'standalone-database',
    'combined-ui-api', 'combined-ui-api-database'] as const).map((capabilityId): RegressionCapabilitySummary => ({
      ...complete, capabilityId, kind: 'functional', outcomes: { ...functional().outcomes }, recordedResults: 1,
    }));
  // Preserve separate failures and expected failures in a complete assessment.
  const api = capabilities[1];
  if (api.kind !== 'functional' || !api.outcomes) throw new Error('Expected functional fixture');
  api.outcomes.passed = 0;
  api.outcomes.failed = 1;
  const combined = capabilities[4];
  if (combined.kind !== 'functional' || !combined.outcomes) throw new Error('Expected functional fixture');
  combined.outcomes.passed = 0;
  combined.outcomes['expected-failure'] = 1;
  return {
    regressionId: regressionIdentity(index * 10),
    startedAt, finishedAt, executionStatus: 'completed', completeness: 'complete', provenance,
    components: [{
      source: 'playwright', executionId: regressionIdentity(index * 10 + 1), executionStatus: 'completed',
      startedAt, finishedAt, coverage: { ...complete, expected: 5, complete: 5 }, capabilities,
    }, {
      source: 'k6', executionId: regressionIdentity(index * 10 + 2), executionStatus: 'completed',
      startedAt, finishedAt, coverage: { ...complete, expected: 2, complete: 2 },
      capabilities: [{
        kind: 'performance', capabilityId: 'api-performance', expected: 2, complete: 2, partial: 0, missing: 0,
        completeness: 'complete', recordedResults: 2, outcomes: { passed: 2, failed: 0, 'not-assessed': 0 },
      }],
    }],
  };
}

function regressionGroup(...regressions: FullRegressionSummary[]): FullRegressionDashboardGroup {
  return {
    origin: regressions[0].provenance.origin,
    latestAttemptId: regressions[0].regressionId,
    lastCompleteId: regressions.find(regression => regression.executionStatus === 'completed' &&
      regression.completeness === 'complete' &&
      regression.components.every(component => component.executionStatus === 'completed'))?.regressionId ?? null,
    regressions,
  };
}

function missingPerformance(index = 2): FullRegressionSummary {
  const regression = regressionResult(index);
  const component = regression.components[1];
  regression.executionStatus = 'interrupted';
  regression.completeness = 'partial';
  component.executionStatus = null;
  component.startedAt = component.finishedAt = null;
  component.coverage = { ...missing, expected: 2, missing: 2 };
  component.capabilities = [{
    ...component.coverage, kind: 'performance', capabilityId: 'api-performance', recordedResults: 0, outcomes: null,
  }];
  return regression;
}

function renderRegressions(...groups: FullRegressionDashboardGroup[]) {
  return renderView({ ...dashboard(), fullRegressions: groups }, { fullRegression: true });
}

test.describe('Coordinated full regression presentation', () => {
  test('places the dedicated full regression feature before the six capability cards', () => {
    const html = readFileSync(resolve('docs/index.html'), 'utf8');
    const feature = html.match(/<article class="regression-feature[^"]*">[\s\S]*?<\/article>/);
    expect(feature).not.toBeNull();
    expect(feature![0]).toContain('href="full-regression.html"');
    expect(html.indexOf(feature![0])).toBeLessThan(html.indexOf('class="capability-grid"'));
    expect(html.match(/class="capability-card accent-/g)).toHaveLength(6);
    const page = readFileSync(resolve('docs/full-regression.html'), 'utf8');
    expect(page).toContain('data-full-regression');
    expect(page).toContain('Targeted BrowserStack executions are reported separately');
  });

  test('renders independent empty states for older projections without a coordinated history', async () => {
    const view = await renderView(dashboard(), { fullRegression: true });
    expect(view.content.findClass('evidence-source-card')).toHaveLength(2);
    expect(view.content.textContent).toContain('No coordinated full regression recorded');
    expect(view.content.findClass('regression-card')).toHaveLength(0);
  });

  test('handles a missing dashboard without presenting application results', async () => {
    const view = await renderView(dashboard(), { fullRegression: true, responseStatus: 404 });
    expect(view.statusNode.textContent).toContain('No coordinated full regression evidence available');
    expect(view.content.children).toHaveLength(0);
  });

  test('does not expose a private preview through a non-local host', async () => {
    const view = await renderView({ ...dashboard(), fullRegressions: [regressionGroup(regressionResult())] },
      { fullRegression: true, hostname: 'example.org' });
    expect(view.statusNode.textContent).toContain('could not be loaded');
    expect(view.content.children).toHaveLength(0);
  });

  test('presents distinct functional and performance denominators and explicit failures', async () => {
    const view = await renderRegressions(regressionGroup(regressionResult()));
    expect(view.content.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '2/2']);
    expect(view.content.textContent).toContain('Failed 1');
    expect(view.content.textContent).toContain('Verified expected failures 1');
    expect(view.content.textContent).toContain('2/2 components complete');
    expect(view.content.findClass('regression-capability')).toHaveLength(6);
    expect(view.content.findClass('evidence-test-identities')).toHaveLength(0);
  });

  test('loads the shared result animation before dynamic regression evidence', () => {
    const page = readFileSync(resolve('docs/full-regression.html'), 'utf8');
    const shared = page.indexOf('<script src="assets/js/portfolio.js" defer></script>');
    const evidence = page.indexOf('<script src="assets/js/execution-evidence.js" defer></script>');
    expect(shared).toBeGreaterThanOrEqual(0);
    expect(evidence).toBeGreaterThan(shared);
  });

  test('animates each recorded component independently over 2.5 seconds with stable accessible totals', async () => {
    const view = await renderView({ ...dashboard(), fullRegressions: [regressionGroup(regressionResult())] },
      { fullRegression: true, reducedMotion: false });
    const [functionalBar, performanceBar] = view.content.findClass('result-bar');
    const [functionalCounter, performanceCounter] = view.content.findClass('regression-result-count');
    const [functionalAccessible, performanceAccessible] = view.content.findClass('regression-component')
      .map(component => component.findClass('visually-hidden')[0]);
    const fill = functionalBar.children[0] as ViewNode;
    expect(view.observed.size).toBe(2);
    expect(functionalCounter.textContent).toBe('0/5');
    expect(performanceCounter.textContent).toBe('0/2');
    expect(functionalCounter.getAttribute('aria-hidden')).toBe('true');
    expect(performanceCounter.getAttribute('aria-hidden')).toBe('true');
    expect(functionalAccessible.textContent).toBe('3 out of 5');
    expect(performanceAccessible.textContent).toBe('2 out of 2');
    expect(fill.style.getPropertyValue('--result-width')).toBe('60%');
    view.intersect(functionalBar, false);
    expect(view.frames).toHaveLength(0);
    view.intersect(functionalBar, true);
    view.advanceFrame(0);
    view.advanceFrame(1250);
    expect(functionalCounter.textContent).toBe('2/5');
    expect(fill.style.transform).toBe('scaleX(0.875)');
    expect(functionalAccessible.textContent).toBe('3 out of 5');
    expect(performanceCounter.textContent).toBe('0/2');
    view.advanceFrame(2499);
    expect(functionalBar.dataset.animationState).toBe('playing');
    view.advanceFrame(2500);
    expect(functionalCounter.textContent).toBe('3/5');
    expect(fill.style.transform).toBe('scaleX(1)');
    expect(functionalBar.dataset.animationState).toBe('complete');
    view.intersect(functionalBar, true);
    expect(view.frames).toHaveLength(0);
    view.intersect(performanceBar, true);
    view.advanceFrame(3000);
    view.advanceFrame(4250);
    expect(performanceCounter.textContent).toBe('1/2');
    expect((performanceBar.children[0] as ViewNode).style.transform).toBe('scaleX(0.875)');
    view.advanceFrame(5500);
    expect(performanceCounter.textContent).toBe('2/2');
    expect(performanceBar.dataset.animationState).toBe('complete');
    expect(view.frames).toHaveLength(0);
    expect(view.observed.size).toBe(0);
  });

  for (const options of [
    { reducedMotion: true },
    { observerUnavailable: true },
    { observerFails: true },
  ]) {
    test(`preserves both recorded component totals when ${Object.keys(options)[0]}`, async () => {
      const view = await renderView({ ...dashboard(), fullRegressions: [regressionGroup(regressionResult())] },
        { fullRegression: true, reducedMotion: false, ...options });
      expect(view.content.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '2/2']);
      expect(view.observed.size).toBe(0);
      expect(view.frames).toHaveLength(0);
      for (const bar of view.content.findClass('result-bar')) {
        expect(bar.dataset.animationState).not.toBe('pending');
        expect(bar.dataset.animationState).not.toBe('playing');
      }
    });
  }

  test('initialises the latest attempt only on disclosure and does not animate missing evidence', async () => {
    const view = await renderView({
      ...dashboard(), fullRegressions: [regressionGroup(missingPerformance(), regressionResult())],
    }, { fullRegression: true, reducedMotion: false });
    const details = view.content.findClass('regression-latest-details')[0];
    expect(view.observed.size).toBe(2);
    const [bar] = details.findClass('result-bar');
    const [counter] = details.findClass('regression-result-count');
    expect(details.findClass('result-bar')).toHaveLength(1);
    expect(counter.textContent).toBe('3/5');
    expect(view.observed.has(bar)).toBe(false);
    details.open = true;
    await details.dispatch('toggle');
    expect(view.observed.size).toBe(3);
    expect(counter.textContent).toBe('0/5');
    view.intersect(bar, true);
    view.advanceFrame(0);
    view.advanceFrame(2500);
    expect(counter.textContent).toBe('3/5');
    details.open = false;
    await details.dispatch('toggle');
    details.open = true;
    await details.dispatch('toggle');
    expect(counter.textContent).toBe('3/5');
    expect(view.observed.has(bar)).toBe(false);
  });

  test('animates lazily revealed historical components once without changing their recorded evidence', async () => {
    const earlier = regressionResult();
    const view = await renderView({
      ...dashboard(), fullRegressions: [regressionGroup(regressionResult(2), earlier)],
    }, { fullRegression: true, reducedMotion: false });
    const entry = view.content.findClass('regression-history')[0].findClass('evidence-history-entry')[0];
    expect(view.observed.size).toBe(2);
    entry.open = true;
    await entry.dispatch('toggle');
    const bars = entry.findClass('result-bar');
    expect(bars).toHaveLength(2);
    expect(view.observed.size).toBe(4);
    for (const bar of bars) view.intersect(bar, true);
    view.advanceFrame(0);
    view.advanceFrame(2500);
    expect(entry.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '2/2']);
    expect(entry.textContent).toContain(earlier.regressionId);
    entry.open = false;
    await entry.dispatch('toggle');
    entry.open = true;
    await entry.dispatch('toggle');
    expect(entry.findClass('regression-card')).toHaveLength(1);
    expect(view.observed.size).toBe(2);
    expect(view.frames).toHaveLength(0);
  });

  test('uses concise timestamp labels while preserving recorded UTC date and time values', async () => {
    const view = await renderRegressions(regressionGroup(regressionResult()));
    expect(view.content.findClass('regression-card-meta')[0].textContent).toContain('Regression completed at 27 Dec 2026, 10:01:59');
    expect(view.content.textContent).not.toContain(' UTC');
    const completedAt = view.content.findClass('regression-card-meta')[0].children[0] as ViewNode & { dateTime: string; title: string };
    expect(completedAt.dateTime).toBe('2026-12-27T10:01:59.000Z');
    expect(completedAt.title).toBe('27 Dec 2026, 10:01:59 UTC');
    const disclosures = view.content.findClass('evidence-provenance');
    expect(disclosures).toHaveLength(3);
    for (const details of disclosures) {
      expect(details.textContent).toContain('Started 27 Dec 2026, 10:01:00');
      expect(details.textContent).toContain('Finished 27 Dec 2026, 10:01:59');
      expect(details.textContent).not.toContain('(UTC)');
    }
  });

  test('links each capability to its own reserved component and regression identity', async () => {
    const result = regressionResult();
    const view = await renderRegressions(regressionGroup(result));
    const links = view.content.findClass('regression-capability-link');
    expect(links).toHaveLength(6);
    expect(links[0].href).toBe(`capabilities/standalone-ui.html?regression=${result.regressionId}&execution=${result.components[0].executionId}#evidence-heading`);
    expect(links[5].href).toBe(`capabilities/api-performance.html?regression=${result.regressionId}&execution=${result.components[1].executionId}#evidence-heading`);
    expect(links.every(link => link.getAttribute('aria-label')?.includes('for this regression'))).toBe(true);
  });

  test('preserves last complete assessment even if it contains failures', async () => {
    const view = await renderRegressions(regressionGroup(missingPerformance(), regressionResult()));
    expect(view.content.textContent).toContain('Last complete regression');
    expect(view.content.textContent).toContain('Newer attempt did not complete the full regression');
    expect(view.content.findClass('regression-latest-details')[0].open).toBe(false);
    expect(view.content.textContent).toContain('Latest attempt');
  });

  test('reports a missing component without inventing pass or failure counts or a detail link', async () => {
    const view = await renderRegressions(regressionGroup(missingPerformance()));
    expect(view.content.textContent).toContain('1/2 components complete · 0 incomplete · 1 missing');
    expect(view.content.textContent).toContain('Latest attempt · no complete regression');
    expect(view.content.textContent).toContain('Component evidence not recorded');
    expect(view.content.textContent).toContain('No results recorded');
    expect(view.content.findClass('regression-result-count')).toHaveLength(1);
    expect(view.content.findClass('regression-capability-link')).toHaveLength(5);
    expect(view.content.textContent).toContain('Reserved execution ID');
  });

  test('reports a recorded but incomplete performance component separately from missing evidence', async () => {
    const regression = missingPerformance();
    const recorded = regressionResult(2).components[1];
    recorded.executionStatus = 'interrupted';
    recorded.coverage = { expected: 2, complete: 1, partial: 1, missing: 0, completeness: 'partial' };
    recorded.capabilities[0] = {
      ...recorded.coverage, capabilityId: 'api-performance', kind: 'performance', recordedResults: 2,
      outcomes: { passed: 1, failed: 0, 'not-assessed': 1 },
    };
    regression.components[1] = recorded;
    const view = await renderRegressions(regressionGroup(regression));
    expect(view.content.textContent).toContain('1/2 components complete · 1 incomplete · 0 missing');
    expect(view.content.textContent).toContain('1 not assessed');
    expect(view.content.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '1/2']);
  });

  test('keeps local and CI histories separate and prefers complete CI evidence', async () => {
    const local = regressionResult(1);
    const ci = regressionResult(2, 'github-actions');
    const view = await renderRegressions(regressionGroup(local), regressionGroup(ci));
    const cards = view.content.findClass('evidence-source-card');
    expect(cards[1].getAttribute('aria-pressed')).toBe('true');
    expect(view.content.textContent).toContain(ci.regressionId);
    expect(view.content.textContent).not.toContain(local.regressionId);
    expect(view.content.findClass('evidence-execution-link')[0].href).toContain('/actions/runs/1234567');
    await cards[0].dispatch('click');
    expect(view.content.textContent).toContain(local.regressionId);
    expect(view.content.textContent).not.toContain(ci.regressionId);
    expect(view.content.findClass('evidence-execution-link')).toHaveLength(0);
  });

  test('lazily expands earlier history with its original component identity and results', async () => {
    const earlier = regressionResult();
    const view = await renderRegressions(regressionGroup(regressionResult(2), earlier));
    const history = view.content.findClass('regression-history')[0];
    expect(history.open).toBe(false);
    const entry = history.findClass('evidence-history-entry')[0];
    expect(entry.findClass('regression-card')).toHaveLength(0);
    entry.open = true;
    await entry.dispatch('toggle');
    expect(entry.textContent).toContain(earlier.regressionId);
    expect(entry.findClass('regression-capability-link')[0].href).toContain(earlier.components[0].executionId);
    await entry.dispatch('toggle');
    expect(entry.findClass('regression-card')).toHaveLength(1);
  });

  test('preserves distinct outcome counts for flaky, unexpected pass and timeout', async () => {
    const result = regressionResult();
    const [ui, api, db] = result.components[0].capabilities;
    for (const [capability, outcome] of [[ui, 'flaky'], [api, 'unexpected-pass'], [db, 'timed-out']] as const) {
      if (capability.kind !== 'functional' || !capability.outcomes) throw new Error('Expected functional fixture');
      capability.outcomes = { ...functional().outcomes, passed: 0, [outcome]: 1 };
    }
    const view = await renderRegressions(regressionGroup(result));
    expect(view.content.textContent).toContain('1 flaky');
    expect(view.content.textContent).toContain('1 unexpected pass');
    expect(view.content.textContent).toContain('1 timed out');
    expect(view.content.findClass('regression-result-count')[0].textContent).toBe('1/5');
  });

  for (const [title, mutate] of [
    ['incorrect last-complete pointer', (group: FullRegressionDashboardGroup) => { group.lastCompleteId = null; }],
    ['duplicate component identity', (group: FullRegressionDashboardGroup) => {
      group.regressions[0].components[1].executionId = group.regressions[0].components[0].executionId;
    }],
    ['invalid outcome count', (group: FullRegressionDashboardGroup) => {
      group.regressions[0].components[0].capabilities[0].outcomes!.passed = -1;
    }],
    ['inconsistent coverage', (group: FullRegressionDashboardGroup) => {
      group.regressions[0].components[0].coverage.complete = 4;
    }],
    ['unrelated capability', (group: FullRegressionDashboardGroup) => {
      group.regressions[0].components[0].capabilities[0].capabilityId = 'api-performance';
    }],
    ['inconsistent regression origin', (group: FullRegressionDashboardGroup) => { group.origin = 'github-actions'; }],
  ] as const) {
    test(`rejects ${title} rather than rendering misleading results`, async () => {
      const group = regressionGroup(regressionResult());
      mutate(group);
      const view = await renderRegressions(group);
      expect(view.statusNode.textContent).toContain('could not be loaded');
      expect(view.content.children).toHaveLength(0);
    });
  }

  test('rejects malformed historical provenance before a disclosure can be opened', async () => {
    const earlier = regressionResult();
    earlier.provenance.framework.commitSha = 'invalid';
    const view = await renderRegressions(regressionGroup(regressionResult(2), earlier));
    expect(view.statusNode.textContent).toContain('could not be loaded');
    expect(view.content.children).toHaveLength(0);
  });

  test('selects the exact historical linked capability execution, not the latest baseline', async () => {
    const regression = regressionResult();
    const old = playwright(regression.components[0].executionId);
    old.scope = { source: 'playwright', mode: 'full' };
    old.regressionId = regression.regressionId;
    const latest = playwright('latest');
    latest.scope = old.scope;
    const view = await renderView(dashboard(latest, old), {
      search: `?regression=${regression.regressionId}&execution=${old.executionId}`,
    });
    expect(view.content.textContent).toContain('Linked full regression component');
    const card = view.content.findClass('evidence-card')[0];
    expect(card.findClass('evidence-provenance')[0].textContent).toContain(old.executionId);
    expect(card.findClass('evidence-provenance')[0].textContent).toContain(regression.regressionId);
    expect(card.findClass('evidence-latest-link')[0].href).toBe('standalone-ui.html#evidence-heading');
    expect(card.findClass('evidence-latest-link')[0].textContent).toBe('View latest capability evidence');
  });

  test('refuses mismatched regression and component identities', async () => {
    const regression = regressionResult();
    const old = playwright(regression.components[0].executionId);
    old.scope = { source: 'playwright', mode: 'full' };
    old.regressionId = regression.regressionId;
    const view = await renderView(dashboard(old), {
      search: `?regression=${regressionIdentity(999)}&execution=${old.executionId}`,
    });
    expect(view.content.textContent).toContain('linked regression execution is unavailable');
    expect(view.content.textContent).not.toContain('Linked full regression component');
  });

  test('does not match a malformed or ambiguous link against independent results', async () => {
    const view = await renderView(dashboard(playwright('one')), {
      search: '?regression=invalid&execution=one&execution=two',
    });
    expect(view.content.textContent).toContain('linked regression execution is unavailable');
    expect(view.content.textContent).not.toContain('Linked full regression component');
  });

  test('selects the correct k6 component from an older CI regression', async () => {
    const result = regressionResult(1, 'github-actions');
    const run = performance(result.components[1].executionId);
    run.regressionId = result.regressionId;
    run.provenance = result.provenance;
    run.scope = { source: 'k6', mode: 'full' };
    const view = await renderView(dashboard(run), { capabilityId: 'api-performance',
      search: `?regression=${result.regressionId}&execution=${run.executionId}`,
    });
    expect(view.content.textContent).toContain('Linked full regression component');
    expect(view.content.findClass('evidence-source-card')[1].getAttribute('aria-pressed')).toBe('true');
    expect(view.content.findClass('evidence-provenance').some(node => node.textContent.includes(run.executionId))).toBe(true);
  });
});

test.describe('Historical trend observation links', () => {
  test('selects an older independent full execution by exact record identity', async () => {
    const old = playwright('record-old');
    old.scope = { source: 'playwright', mode: 'full' };
    const latest = playwright('record-latest');
    latest.scope = old.scope;
    const view = await renderView(dashboard(latest, old), { search: '?record=record-old' });
    expect(view.content.textContent).toContain('Linked historical execution');
    expect(view.content.findClass('evidence-provenance')[0].textContent).toContain('record-old');
    expect(view.content.findClass('evidence-latest-link')[0].textContent).toBe('View latest capability evidence');
  });

  test('labels an older linked targeted execution without claiming a newer complete attempt was incomplete', async () => {
    const older = playwright('record-old');
    const latest = playwright('record-latest');
    latest.finishedAt = '2026-12-23T14:00:00Z';
    const view = await renderView(dashboard(latest, older), { search: '?record=record-old' });
    const outcome = view.content.findClass('evidence-group-outcome')[0];
    expect(outcome.textContent).toContain('Selected historical execution');
    expect(outcome.textContent).not.toContain('Last complete execution');
    expect(outcome.textContent).not.toContain('Newer incomplete attempt');
    expect(outcome.children[2]).toMatchObject({ dateTime: older.finishedAt });
    expect(view.content.findClass('evidence-provenance')[0].textContent).toContain(older.executionId);
  });

  test('keeps the latest linked complete targeted execution labelled as the last complete execution', async () => {
    const older = playwright('record-old');
    const latest = playwright('record-latest');
    latest.finishedAt = '2026-12-23T14:00:00Z';
    const view = await renderView(dashboard(latest, older), { search: '?record=record-latest' });
    const outcome = view.content.findClass('evidence-group-outcome')[0];
    expect(outcome.textContent).toContain('Last complete execution');
    expect(outcome.textContent).not.toContain('Newer incomplete attempt');
    expect(outcome.children[2]).toMatchObject({ dateTime: latest.finishedAt });
    expect(view.content.findClass('evidence-latest-link')).toHaveLength(0);
  });

  test('preserves the warning in the default targeted view when a newer attempt really is incomplete', async () => {
    const latest = absent('record-incomplete');
    latest.finishedAt = '2026-12-23T14:00:00Z';
    const older = playwright('record-old');
    const view = await renderView(dashboard(latest, older));
    const outcome = view.content.findClass('evidence-group-outcome')[0];
    expect(outcome.textContent).toContain('Last complete execution');
    expect(outcome.textContent).toContain('Newer incomplete attempt');
    expect(outcome.children[2]).toMatchObject({ dateTime: older.finishedAt });
  });

  test('does not attribute complete evidence to an explicitly selected incomplete targeted record', async () => {
    const latest = absent('record-incomplete');
    latest.finishedAt = '2026-12-23T14:00:00Z';
    const older = playwright('record-old');
    const view = await renderView(dashboard(latest, older), { search: '?record=record-incomplete' });
    const outcome = view.content.findClass('evidence-group-outcome')[0];
    expect(outcome.textContent).toContain('Selected historical execution');
    expect(outcome.textContent).not.toContain('Last complete execution');
    expect(outcome.textContent).not.toContain('Newer incomplete attempt');
    expect(outcome.children[2]).toMatchObject({ dateTime: latest.finishedAt });
    expect(view.content.findClass('evidence-provenance')[0].textContent).toContain(latest.executionId);
  });

  test('selects and expands the requested targeted cloud group among multiple scopes', async () => {
    const first = browserstack('cloud-first');
    const second = browserstack('cloud-second');
    second.scope = { ...second.scope, project: 'browserstack-edge-windows' };
    const view = await renderView(dashboard(first, second), { search: '?record=cloud-second' });
    expect(view.content.findClass('evidence-source-card')[2].getAttribute('aria-pressed')).toBe('true');
    expect(view.content.findClass('evidence-group-toggle').filter(node => node.getAttribute('aria-expanded') === 'true')).toHaveLength(1);
    expect(view.content.textContent).toContain('Linked historical execution');
    expect(view.content.findClass('evidence-provenance')[0].textContent).toContain('cloud-second');
  });

  test('refuses an unavailable or ambiguous record instead of relabelling the default execution', async () => {
    for (const search of ['?record=absent', '?record=one&record=one', '?record=one&execution=one']) {
      const view = await renderView(dashboard(playwright('one')), { search });
      expect(view.content.textContent).toContain('linked historical execution is unavailable');
      expect(view.content.textContent).not.toContain('Linked historical execution');
    }
  });

  test('selects the exact older coordinated regression by its record identity', async () => {
    const earlier = regressionResult(1);
    const recent = regressionResult(2);
    const view = await renderView({ dashboardVersion: 1, mode: 'local-preview', generatedAt: timestamp,
      fullRegressions: [regressionGroup(recent, earlier)] }, {
      fullRegression: true, search: `?record=${earlier.regressionId}`,
    });
    expect(view.content.textContent).toContain('Linked historical regression');
    expect(view.content.findClass('regression-card')[0].textContent).toContain(earlier.regressionId);
    expect(view.content.findClass('regression-card')[0].textContent).not.toContain(recent.regressionId);
    expect(view.content.findClass('evidence-latest-link')[0].textContent).toBe('View latest regression evidence');
  });
});

test.describe('Latest linked evidence navigation', () => {
  test('does not offer a redundant latest link for the displayed independent record', async () => {
    const latest = playwright('record-latest');
    latest.scope = { source: 'playwright', mode: 'full' };
    const view = await renderView(dashboard(latest), { search: '?record=record-latest' });
    expect(view.content.textContent).toContain('Linked historical execution');
    expect(view.content.findClass('evidence-latest-link')).toHaveLength(0);
  });

  test('does not offer a redundant latest link for the displayed coordinated component', async () => {
    const regression = regressionResult();
    const latest = playwright(regression.components[0].executionId);
    latest.scope = { source: 'playwright', mode: 'full' };
    latest.regressionId = regression.regressionId;
    const view = await renderView(dashboard(latest), {
      search: `?regression=${regression.regressionId}&execution=${latest.executionId}`,
    });
    expect(view.content.textContent).toContain('Linked full regression component');
    expect(view.content.findClass('evidence-latest-link')).toHaveLength(0);
  });

  test('does not offer a redundant latest link for the displayed full regression', async () => {
    const recent = regressionResult(2);
    const view = await renderView({ dashboardVersion: 1, mode: 'local-preview', generatedAt: timestamp,
      fullRegressions: [regressionGroup(recent)] }, {
      fullRegression: true, search: `?record=${recent.regressionId}`,
    });
    expect(view.content.textContent).toContain('Linked historical regression');
    expect(view.content.findClass('evidence-latest-link')).toHaveLength(0);
  });
});

test('full regression renders the original readiness finding and neutral capability labels', async () => {
  const data = regressionResult();
  const issue = 'https://github.com/AndrewDobbinsQA/playwright-automation/issues/42';
  data.readiness = {
    policyVersion: 1, regressionId: data.regressionId, assessedAt: data.finishedAt,
    candidate: { framework: data.provenance.framework, application: data.provenance.application },
    freshUntil: new Date(Date.parse(data.finishedAt) + 7 * 86400000).toISOString(),
    status: 'not-ready', reasons: ['unexpected-failures', 'unverified-revision', 'expected-failures'],
    capabilities: data.components.flatMap(component => component.capabilities.map(capability => {
      const reasons = capability.capabilityId === 'standalone-api' ? ['unexpected-failures'] as const :
        capability.capabilityId === 'combined-ui-api-database' ? ['expected-failures'] as const : [];
      return { capabilityId: capability.capabilityId, executionId: component.executionId,
        status: capability.capabilityId === 'standalone-api' ? 'not-ready' :
          capability.capabilityId === 'combined-ui-api-database' ? 'review' : 'ready',
        reasons: [...reasons], verifiedIssueUrls: capability.capabilityId === 'combined-ui-api-database' ? [issue] : [] };
    })),
  };
  const view = await renderRegressions(regressionGroup(data));
  expect(view.content.findClass('readiness-headline')).toHaveLength(1);
  expect(view.content.findClass('regression-card-meta')[0].textContent).toContain('Regression completed at');
  const methodology = view.content.findClass('readiness-methodology-link')[0];
  expect(methodology.textContent).toBe('View assessment methodology');
  expect(methodology.href).toBe('architecture/adr-015-evidence-backed-release-readiness.html');
  expect(view.content.findClass('readiness-headline')[0].textContent).toContain('Not ready');
  expect(view.content.findClass('readiness-headline')[0].textContent).toContain('clean release candidate');
  expect(view.content.findClass('readiness-headline')[0].textContent).toContain('Verified expected failures require consideration before a release decision.');
  expect(view.content.textContent).toContain('This assessment informs release decisions and does not constitute release approval.');
  expect(view.content.findClass('readiness-capability-label').map(node => node.textContent)).toEqual(
    ['Ready', 'Not ready', 'Ready', 'Ready', 'Review', 'Ready']);
  expect(view.content.findClass('evidence-issue-link').some(node => node.href === issue)).toBe(true);
  expect(view.content.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '2/2']);
  data.readiness.status = 'ready';
  const invalid = await renderRegressions(regressionGroup(data));
  expect(invalid.content.findClass('readiness-headline')).toHaveLength(0);
  expect(invalid.content.findClass('readiness-capability-label')).toHaveLength(0);
  expect(invalid.content.textContent).toContain('Release readiness assessment unavailable');
  expect(invalid.content.findClass('regression-result-count').map(node => node.textContent)).toEqual(['3/5', '2/2']);
});

test('full regression distinguishes met criteria from release approval in the ready headline', async () => {
  const data = regressionResult();
  data.provenance.application.workingTreeState = 'clean';
  for (const component of data.components) {
    for (const capability of component.capabilities) {
      if (capability.kind !== 'functional' || !capability.outcomes) continue;
      capability.outcomes.passed = capability.recordedResults;
      capability.outcomes.failed = 0;
      capability.outcomes['expected-failure'] = 0;
    }
  }
  data.readiness = {
    policyVersion: 1, regressionId: data.regressionId, assessedAt: data.finishedAt,
    candidate: { framework: data.provenance.framework, application: data.provenance.application },
    freshUntil: new Date(Date.parse(data.finishedAt) + 7 * 86400000).toISOString(),
    status: 'ready', reasons: [],
    capabilities: data.components.flatMap(component => component.capabilities.map(capability => ({
      capabilityId: capability.capabilityId, executionId: component.executionId,
      status: 'ready' as const, reasons: [], verifiedIssueUrls: [],
    }))),
  };
  const view = await renderRegressions(regressionGroup(data));
  const headline = view.content.findClass('readiness-headline')[0];
  expect(headline.dataset.readiness).toBe('ready');
  const label = headline.children[0];
  if (typeof label === 'string') throw new Error('Expected readiness headline element');
  expect(label.textContent).toBe('Ready');
  expect(headline.textContent).toContain(
    'All required regression criteria have been met. No concerns identified within the assessed evidence.');
  expect(view.content.textContent).toContain('This assessment informs release decisions and does not constitute release approval.');
  expect(view.content.findClass('readiness-capability-label').map(node => node.textContent)).toEqual(Array(6).fill('Ready'));
});


test('paginates capability history five at a time without losing original disclosures or records', async () => {
  const runs = Array.from({ length: 13 }, (_, i) => {
    const run = playwright(`history-${13 - i}`);
    run.finishedAt = `2026-12-27T10:${String(13 - i).padStart(2, '0')}:00.000Z`;
    return run;
  });
  const view = await renderView(dashboard(...runs));
  const history = view.content.findClass('evidence-history')[0];
  const rows = () => history.findClass('evidence-history-entry');
  const dates = () => rows().map(row =>
    (row.findClass('evidence-history-summary')[0].children[0] as ViewNode & { dateTime: string }).dateTime);
  const [previous, next] = history.findClass('evidence-page-button');
  const controls = history.findClass('evidence-pagination')[0];
  expect(controls.hidden).toBe(false);
  expect(previous.disabled).toBe(true);
  expect(dates()).toEqual(runs.slice(0, 5).map(run => run.finishedAt));
  expect(controls.textContent).toContain('Showing 1–5 of 13 executions');
  const opened = rows()[0];
  opened.open = true;
  await next.dispatch('click');
  expect(dates()).toEqual(runs.slice(5, 10).map(run => run.finishedAt));
  await next.dispatch('click');
  expect(dates()).toEqual(runs.slice(10).map(run => run.finishedAt));
  expect(next.disabled).toBe(true);
  expect(previous.focused).toBe(true);
  await next.dispatch('click');
  expect(rows()).toHaveLength(3);
  await previous.dispatch('click');
  await previous.dispatch('click');
  expect(rows()[0]).toBe(opened);
  expect(rows()[0].open).toBe(true);
  expect(next.focused).toBe(true);
});

test('paginates regression history without duplicating the displayed regression and retains lazy details', async () => {
  const records = Array.from({ length: 12 }, (_, i) => regressionResult(12 - i));
  const view = await renderRegressions(regressionGroup(...records));
  const history = view.content.findClass('regression-history')[0];
  const rows = () => history.findClass('evidence-history-entry');
  const dates = () => rows().map(row =>
    (row.findClass('evidence-history-summary')[0].children[0] as ViewNode & { dateTime: string }).dateTime);
  const [previous, next] = history.findClass('evidence-page-button');
  expect(dates()).toEqual(records.slice(1, 6).map(record => record.finishedAt));
  await next.dispatch('click');
  expect(dates()).toEqual(records.slice(6, 11).map(record => record.finishedAt));
  await next.dispatch('click');
  expect(dates()).toEqual([records[11].finishedAt]);
  expect(rows()[0].findClass('regression-card')).toHaveLength(0);
  const original = rows()[0];
  original.open = true;
  await original.dispatch('toggle');
  expect(original.findClass('regression-capability-link')[0].href).toContain(records[11].components[0].executionId);
  await previous.dispatch('click');
  await next.dispatch('click');
  expect(rows()[0]).toBe(original);
  expect(rows()[0].findClass('regression-card')).toHaveLength(1);
});

test('paginates ten tests and applies title search and outcome filters across every page', async () => {
  const results = Array.from({ length: 23 }, (_, i) =>
    [projectResult('chromium', i >= 11 ? 'failed' : 'passed')]);
  const view = await renderView(dashboard(projectedSelection(results)));
  const identities = view.content.findClass('evidence-test-identities')[0];
  const visible = () => identities.findClass('evidence-identity-item').filter(item => !item.hidden);
  const control = identities.findClass('evidence-pagination')[0];
  const [previous, next] = control.findClass('evidence-page-button');
  const search = identities.findClass('evidence-test-search')[0];
  const filter = identities.findClass('evidence-outcome-filter')[0];
  expect(visible()).toHaveLength(10);
  expect(control.textContent).toContain('Showing 1–10 of 23 tests');
  expect(previous.disabled).toBe(true);
  await next.dispatch('click');
  expect(visible()).toHaveLength(10);
  await next.dispatch('click');
  expect(visible()).toHaveLength(3);
  expect(next.disabled).toBe(true);
  // The new filter must reset to its first page, even when currently on the last.
  filter.value = 'failed';
  await filter.dispatch('change');
  expect(visible()).toHaveLength(10);
  expect(control.textContent).toContain('Showing 1–10 of 12 tests');
  await next.dispatch('click');
  expect(visible()).toHaveLength(2);
  search.value = 'Scenario 22';
  await search.dispatch('input');
  expect(visible()).toHaveLength(1);
  expect(visible()[0].textContent).toContain('Scenario 22');
  expect(control.hidden).toBe(true);
  search.value = 'no-match';
  await search.dispatch('input');
  expect(visible()).toHaveLength(0);
  expect(control.hidden).toBe(true);
  await identities.findClass('evidence-search-clear')[0].dispatch('click');
  expect(filter.value).toBe('failed');
  expect(control.hidden).toBe(false);
  expect(control.textContent).toContain('Showing 1–10 of 12 tests');
  expect(visible()).toHaveLength(10);
});

test('paginates selected-test inventories independently from test details', async () => {
  const view = await renderView(dashboard(inventorySelection(21)));
  const selection = view.content.findClass('evidence-selection')[0];
  const details = view.content.findClass('evidence-test-identities')[0];
  const navigation = selection.findClass('evidence-pagination')[0];
  const other = details.findClass('evidence-pagination')[0];
  expect(navigation.textContent).toContain('Showing 1–10 of 21 tests');
  await navigation.findClass('evidence-page-button')[1].dispatch('click');
  expect(navigation.textContent).toContain('Showing 11–20 of 21 tests');
  expect(other.textContent).toContain('Showing 1–10 of 21 tests');
});
