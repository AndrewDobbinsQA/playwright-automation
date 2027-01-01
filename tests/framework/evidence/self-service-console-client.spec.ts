import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildConsoleCatalogue } from '../../../evidence/self-service/console-catalogue';
import type { PublicationObservation } from '../../../evidence/self-service/published-evidence';

const catalogue = buildConsoleCatalogue();
const html = readFileSync('self-service/assets/index.html', 'utf8');
const modelJs = readFileSync('self-service/assets/console-model.js', 'utf8');
const clientJs = readFileSync('self-service/assets/console.js', 'utf8');
const key = '44d27ccb-7ff8-455c-a424-c08bfef71c26';
const id = 'cf9f4758-b606-4bc7-9f07-a263eb83d728';
const savedKey = 'self-service-pending-v1';

class Element {
  textContent = '';
  value = '';
  disabled = false;
  hidden = false;
  children: Element[] = [];
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  listeners: Record<string, (event?: { target: Element }) => void> = {};
  focusCount = 0;
  scrollCount = 0;
  constructor(readonly tag: string = '') {}
  addEventListener(name: string, listener: (event?: { target: Element }) => void) { this.listeners[name] = listener; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  removeAttribute(name: string) { delete this.attributes[name]; }
  replaceChildren(...elements: Element[]) {
    this.children = elements;
    if (this.tag === 'select') this.value = elements[0]?.value ?? '';
  }
  append(...elements: Element[]) { this.children.push(...elements); }
  querySelectorAll(): Element[] { return this.children.flatMap(child => child.tag === 'button' ? [child] : child.querySelectorAll()); }
  focus() { this.focusCount++; }
  scrollIntoView() { this.scrollCount++; }
  closest(selector: string) { return selector === 'button[data-id]' && this.tag === 'button' && this.dataset.id ? this : null; }
  change(value: string) { this.value = value; this.listeners.change?.(); }
  click() { if (!this.disabled && !this.hidden) this.listeners.click?.(); }
}

interface Submission {
  key: string;
  request: unknown;
}

function browser(storage = new Map<string, string>(), initialRows: any[] = [], mode: 'preview' | 'live' = 'preview') {
  const elements = new Map<string, Element>();
  for (const match of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"/g)) elements.set(match[2], new Element(match[1]));
  const el = (name: string) => elements.get(name)!;
  const submissions: Submission[] = [];
  const calls: string[] = [];
  const rows = [...initialRows];
  const publications = new Map<string, PublicationObservation>();
  let loseResponse = false, failRead = false;
  let readHold: Promise<void> | undefined;
  let releaseRead: (() => void) | undefined;
  let hold: Promise<void> | undefined;
  let release: (() => void) | undefined;
  let interval: (() => void) | undefined;
  let intervalMs: number | undefined;
  const fetcher = async (path: string, init: { body?: string; headers: Record<string, string> }) => {
    calls.push(path);
    if (path === '/api/executions' && !init.body && readHold) await readHold;
    if (failRead && !init.body && path !== '/api/catalogue') throw Error('Simulated unavailable status');
    if (path === '/api/catalogue') return Response.json({ mode, categories: catalogue });
    if (path === '/api/executions' && !init.body) return Response.json({
      reservations: rows,
      limits: { daily: 5, browserStackDaily: 2, dispatchIntervalMs: 60_000, usedToday: rows.length,
        browserStackUsedToday: rows.filter(row => row.request.kind === 'browserstack').length,
        active: rows.some(row => row.active), nextReservationAt: null },
    });
    if (path === '/api/executions' && init.body) {
      const submission = JSON.parse(init.body);
      submissions.push(submission);
      expect(init.headers['X-Self-Service-Request']).toBe('1');
      expect(JSON.parse(storage.get(savedKey)!)).toEqual(submission);
      if (!rows.some(row => row.id === id)) rows.unshift({
        id, request: submission.request, reservedAt: '2026-12-29T12:00:00.000Z',
        active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
        run: { status: 'queued', conclusion: null, attempt: 1, runId: '1' },
      });
      if (hold) await hold;
      if (loseResponse) throw Error('Simulated disconnected browser');
      return Response.json({ kind: submissions.length > 1 ? 'existing' : 'reserved', reservation: rows.find(row => row.id === id) });
    }
    if (path.startsWith('/api/executions/')) {
      const row = rows.find(row => path === '/api/executions/' + row.id);
      if (row) return Response.json({ reservation: row, publication: publications.get(row.id) ?? { kind: 'not-completed' } });
    }
    throw Error('Unexpected fetch ' + path);
  };
  let now: number | undefined;
  class BrowserDate extends Date {
    static now() { return now ?? Date.now(); }
  }
  const pageEvents = new Map<string, (event: { persisted: boolean }) => void>();
  const context = {
    addEventListener: (name: string, callback: (event: { persisted: boolean }) => void) => { pageEvents.set(name, callback); },
    document: {
      getElementById: el, createElement: (tag: string) => new Element(tag),
      activeElement: null, hidden: false, addEventListener: () => {},
    },
    sessionStorage: {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
      removeItem: (name: string) => storage.delete(name),
    },
    crypto: { randomUUID: () => key },
    fetch: fetcher, AbortSignal, Intl, Date: BrowserDate, setInterval: (callback: () => void, delay: number) => {
      interval = callback;
      intervalMs = delay;
    },
  };
  runInNewContext(modelJs + '\n' + clientJs, context);
  const settle = async () => {
    for (let i = 0; i < 10; i++) await new Promise<void>(resolve => setImmediate(resolve));
  };
  return {
    el, settle, submissions, calls, rows, storage, publications,
    loseResponse: (value: boolean) => { loseResponse = value; },
    failRead: (value: boolean) => { failRead = value; },
    holdRead: () => { readHold = new Promise<void>(resolve => { releaseRead = resolve; }); },
    releaseRead: () => { releaseRead?.(); readHold = undefined; },
    holdSubmission: () => { hold = new Promise<void>(resolve => { release = resolve; }); },
    releaseSubmission: () => { release?.(); hold = undefined; },
    tick: () => interval?.(),
    pageShow: (persisted: boolean) => pageEvents.get('pageshow')?.({ persisted }),
    setTime: (value: number) => { now = value; },
    intervalMs: () => intervalMs,
    setHidden: (hidden: boolean) => { context.document.hidden = hidden; },
  };
}

test('console mode label stays hidden on initial load and in live mode, while preview identifies simulated execution', async () => {
  expect(html).toMatch(/<p class="console-context" id="console-mode" hidden><\/p>/);

  const live = browser(new Map(), [], 'live');
  await live.settle();
  expect(live.el('console-mode').hidden).toBe(true);
  expect(live.el('console-mode').textContent).toBe('');

  const preview = browser();
  await preview.settle();
  expect(preview.el('console-mode').hidden).toBe(false);
  expect(preview.el('console-mode').textContent).toBe('Local demonstration · simulated execution');
  expect(preview.el('console-notice').textContent).toContain('no workflows are dispatched or evidence published');
  expect(live.submissions).toHaveLength(0);
  expect(preview.submissions).toHaveLength(0);
});

test('changing cloud browser and scenario derives the exact catalogue request; cancelling never dispatches', async () => {
  const b = browser();
  await b.settle();
  expect(b.el('review-execution').disabled).toBe(false);
  b.el('execution-category').change('browserstack');
  b.el('execution-browser').change('Firefox');
  b.el('execution-option').change('firefox-customer-profile-integrity');
  expect(b.el('selection-scope').textContent).toContain('Customer profile integrity on Firefox');
  b.el('review-execution').click();
  expect(b.el('confirmation').hidden).toBe(false);
  expect(b.submissions).toHaveLength(0);
  b.el('cancel-confirmation').click();
  expect(b.el('confirmation').hidden).toBe(true);
  expect(b.submissions).toHaveLength(0);
  b.el('review-execution').click();
  b.el('confirm-execution').click();
  await b.settle();
  expect(b.submissions).toEqual([{ key, request: { requestVersion: 1, kind: 'browserstack', browser: 'firefox', scenario: 'customer-profile-integrity' } }]);
  expect(b.el('status-value').textContent).toBe('Queued');
  expect(b.el('daily-limit').textContent).toBe('1 / 5');
  expect(b.el('cloud-limit').textContent).toBe('1 / 2');
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('workflow-link').hidden).toBe(true);
  expect(b.el('evidence-link').hidden).toBe(true);
});

test('lost response reuses the original submission rather than dispatching under a new identity', async () => {
  const b = browser();
  await b.settle();
  b.el('execution-category').change('standalone-ui');
  b.el('execution-option').change('standalone-ui-chromium');
  b.loseResponse(true);
  b.el('review-execution').click();
  b.el('confirm-execution').click();
  await b.settle();
  expect(b.submissions).toHaveLength(1);
  expect(b.storage.has(savedKey)).toBe(true);
  expect(b.el('recover-submission').hidden).toBe(false);
  expect(b.el('execution-category').disabled).toBe(true);
  b.loseResponse(false);
  b.el('recover-submission').click();
  await b.settle();
  expect(b.submissions).toHaveLength(2);
  expect(b.submissions[1]).toEqual(b.submissions[0]);
  expect(b.storage.has(savedKey)).toBe(false);
  expect(b.el('recover-submission').hidden).toBe(true);
  expect(b.rows).toHaveLength(1);
});

test('reload restores pending selection without automatically submitting and permits same-key recovery', async () => {
  const request = { requestVersion: 1, kind: 'functional', selection: 'combined-ui-api-database-webkit' };
  const storage = new Map([[savedKey, JSON.stringify({ key, request })]]);
  const b = browser(storage);
  await b.settle();
  expect(b.submissions).toHaveLength(0);
  expect(b.el('execution-category').value).toBe('combined-ui-api-database');
  expect(b.el('execution-option').value).toBe('combined-ui-api-database-webkit');
  expect(b.el('recover-submission').hidden).toBe(false);
  expect(b.el('execution-category').disabled).toBe(true);
  b.el('recover-submission').click();
  await b.settle();
  expect(b.submissions).toEqual([{ key, request }]);
  expect(b.storage.has(savedKey)).toBe(false);
});

test('confirmation shows immediate activity and automatic polling follows the authoritative workflow through completion', async () => {
  const b = browser();
  await b.settle();
  expect(b.el('execution-category').value).toBe('full-regression');
  expect(b.intervalMs()).toBe(15_000);
  expect(b.el('status-activity').hidden).toBe(true);
  b.holdSubmission();
  b.el('review-execution').click();
  expect(b.el('status-activity').hidden).toBe(true);
  b.el('confirm-execution').click();
  // The indicator is visible before any dispatch response has arrived.
  expect(b.el('status-value').textContent).toBe('Submitting');
  expect(b.el('status-selection').textContent).toBe('Full regression');
  expect(b.el('status-activity').hidden).toBe(false);
  expect(b.el('refresh-status').disabled).toBe(true);
  expect(b.el('recover-submission').textContent).toBe('Submitting…');
  b.releaseSubmission();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Queued');
  expect(b.el('status-activity').hidden).toBe(false);
  expect(b.el('status-updates').textContent).toContain('automatically every 15 seconds');
  expect(b.el('status-value').dataset.completionFeedback).toBe('false');
  // A hidden tab does not poll; the visible tab polls without another click.
  const before = b.calls.length;
  b.setHidden(true);
  b.tick();
  await b.settle();
  expect(b.calls).toHaveLength(before);
  b.setHidden(false);
  b.rows[0].run.status = 'in_progress';
  b.tick();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Running');
  expect(b.el('status-activity').hidden).toBe(false);
  b.rows[0].active = false;
  b.rows[0].run.status = 'completed';
  b.rows[0].run.conclusion = 'success';
  b.tick();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  expect(b.el('status-activity').hidden).toBe(true);
  expect(b.el('status-updates').hidden).toBe(true);
  expect(b.el('status-value').dataset.completionFeedback).toBe('true');
  expect(b.el('publication-status').textContent).toContain('Local demonstration only');
  expect(b.el('evidence-link').hidden).toBe(true);
  expect(b.submissions).toHaveLength(1);
  b.tick();
  await b.settle();
  // The unchanged attribute does not restart the CSS animation.
  expect(b.el('status-value').dataset.completionFeedback).toBe('true');
});

test('status loss stops the activity animation and automatic retry restores only a verified running state', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'in_progress', conclusion: null, attempt: 1, runId: '1' },
  };
  const b = browser(new Map(), [row]);
  await b.settle();
  expect(b.el('status-activity').hidden).toBe(false);
  b.failRead(true);
  b.tick();
  await b.settle();
  expect(b.el('status-activity').hidden).toBe(true);
  expect(b.el('status-updates').textContent).toContain('Retrying status automatically');
  expect(b.el('console-notice').textContent).toContain('may be out of date');
  b.failRead(false);
  b.tick();
  await b.settle();
  expect(b.el('status-activity').hidden).toBe(false);
  expect(b.el('status-updates').textContent).toContain('Status updates automatically');
  expect(b.submissions).toHaveLength(0);
});

test('opening completed history does not animate an old completion', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'failure', attempt: 1, runId: '1' },
  };
  const b = browser(new Map(), [row]);
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Completed with failure');
  expect(b.el('status-value').dataset.completionFeedback).toBe('false');
  expect(b.el('status-activity').hidden).toBe(true);
  expect(b.el('status-updates').hidden).toBe(true);
});

test('recent executions remain hidden when empty and show explicit read-only actions for recorded rows', async () => {
  const b = browser();
  await b.settle();
  expect(b.el('history-table').hidden).toBe(true);
  expect(b.el('history-empty').hidden).toBe(false);
  b.el('review-execution').click();
  b.el('confirm-execution').click();
  await b.settle();
  expect(b.el('history-table').hidden).toBe(false);
  expect(b.el('history-empty').hidden).toBe(true);
  const row = b.el('execution-history').children[0];
  expect(row.tag).toBe('tr');
  expect(row.children.map(cell => cell.tag)).toEqual(['th', 'td', 'td', 'td']);
  expect(row.children[0].attributes.scope).toBe('row');
  expect(row.children[0].textContent).toBe('Full regression');
  expect(row.children[2].textContent).toBe('Queued');
  const [action, marker] = row.children[3].children;
  expect(action.tag).toBe('button');
  expect(action.textContent).toBe('View status');
  expect(action.hidden).toBe(true);
  expect(marker.tag).toBe('span');
  expect(marker.hidden).toBe(false);
  expect(marker.textContent).toBe('Viewing status');
  expect(marker.attributes['aria-current']).toBe('true');
  expect(action.attributes['aria-label']).toContain('Full regression');
});

test('view status selects and focuses the requested record without dispatching or stopping observation of the active run', async () => {
  const olderId = '18cbecb4-dab5-474a-8e3c-1db72f792e96';
  const active = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'in_progress', conclusion: null, attempt: 1, runId: '1' },
  };
  const older = {
    ...active, id: olderId, request: { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
    reservedAt: '2026-12-29T11:00:00.000Z', active: false, runId: '2',
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '2' },
  };
  const b = browser(new Map(), [active, older]);
  await b.settle();
  const history = b.el('execution-history');
  const [activeAction, activeMarker] = history.children[0].children[3].children;
  const [olderAction, olderMarker] = history.children[1].children[3].children;
  expect(activeAction.hidden).toBe(true);
  expect(activeMarker.hidden).toBe(false);
  expect(olderAction.hidden).toBe(false);
  expect(olderMarker.hidden).toBe(true);
  expect(olderAction.textContent).toBe('View status');
  expect(b.el('status-value').textContent).toBe('Running');
  const before = b.calls.length;
  history.listeners.click({ target: history.children[1] });
  expect(b.calls).toHaveLength(before);
  expect(b.el('status-heading').focusCount).toBe(0);
  history.listeners.click({ target: olderAction });
  await b.settle();
  expect(b.el('status-selection').textContent).toBe('Standalone UI · Chromium');
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  expect(b.el('status-value').dataset.completionFeedback).toBe('false');
  expect(b.el('status-heading').focusCount).toBe(1);
  expect(b.el('status-heading').scrollCount).toBe(1);
  expect(olderMarker.attributes['aria-current']).toBe('true');
  expect(olderMarker.hidden).toBe(false);
  expect(olderAction.hidden).toBe(true);
  expect(activeMarker.hidden).toBe(true);
  expect(activeAction.hidden).toBe(false);
  expect(activeAction.textContent).toBe('View status');
  const observed = b.calls.length;
  history.listeners.click({ target: olderMarker });
  history.listeners.click({ target: olderAction });
  expect(b.calls).toHaveLength(observed);
  expect(b.el('status-heading').scrollCount).toBe(1);
  b.tick();
  await b.settle();
  expect(b.calls.slice(observed)).toContain('/api/executions/' + id);
  expect(b.calls.slice(observed)).toContain('/api/executions/' + olderId);
  expect(b.el('status-selection').textContent).toBe('Standalone UI · Chromium');
  expect(b.submissions).toHaveLength(0);
});


test('live history exposes only the selected execution’s verified portfolio evidence and its original workflow', async () => {
  const olderId = '18cbecb4-dab5-474a-8e3c-1db72f792e96';
  const latest = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '52572521072', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '52572521072' },
  };
  const older = {
    ...latest, id: olderId, request: { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
    reservedAt: '2026-12-29T11:00:00.000Z', runId: '52578426157',
    run: { status: 'completed', conclusion: 'failure', attempt: 1, runId: '52578426157' },
  };
  const base = 'https://andrewdobbinsqa.github.io/playwright-automation/';
  const regressionUrl = base + 'full-regression.html?record=' + id + '#evidence-heading';
  const capabilityUrl = base + 'capabilities/standalone-ui.html?record=' + olderId + '#evidence-heading';
  const b = browser(new Map(), [latest, older], 'live');
  b.publications.set(id, { kind: 'pending' });
  b.publications.set(olderId, { kind: 'published', completeness: 'partial', evidenceUrl: capabilityUrl,
    finish: { at: '2026-12-29T11:05:00.000Z', completed: false }, headlines: [
    { kind: 'functional', selected: 10, passed: 8, failed: 1, expectedFailures: 0, other: 0, notRecorded: 1 },
  ] });
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(true);
  expect(b.el('workflow-link').attributes.href).toContain('/actions/runs/52572521072');
  expect(b.el('publication-status').textContent).toBe('Preparing results…');
  expect(b.el('publication-activity').hidden).toBe(false);
  expect(b.el('publication-description').textContent).toContain('one to two minutes');
  expect(b.el('release-readiness').hidden).toBe(true);
  expect(b.el('status-time').textContent).toBe('Requested at 29 Dec 2026, 12:00:00');
  expect(b.el('status-time').attributes.title).toBe('Requested at 29 Dec 2026, 12:00:00 UTC');
  expect(b.el('completion-time').hidden).toBe(true);
  b.publications.set(id, { kind: 'published', completeness: 'complete', evidenceUrl: regressionUrl,
    finish: { at: '2026-12-29T12:01:00.000Z', completed: true },
    readiness: { policyVersion: 1, regressionId: id, assessedAt: '2026-12-29T12:01:00.000Z',
      freshUntil: '2027-01-05T12:01:00.000Z', status: 'review', reasons: ['expected-failures'] },
    headlines: [
    { kind: 'functional', selected: 10, passed: 10, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
    { kind: 'performance', selected: 2, passed: 2, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
  ] });
  b.tick();
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(false);
  expect(b.el('evidence-link').attributes.href).toBe(regressionUrl);
  expect(b.el('completion-time').hidden).toBe(false);
  expect(b.el('completion-time').textContent).toBe('Regression completed at 29 Dec 2026, 12:01:00');
  expect(b.el('completion-time').attributes.title).toBe('Regression completed at 29 Dec 2026, 12:01:00 UTC');
  expect(b.el('publication-activity').hidden).toBe(true);
  expect(b.el('publication-description').hidden).toBe(true);
  expect(b.el('release-readiness').hidden).toBe(false);
  expect(b.el('readiness-label').textContent).toBe('Review required');
  expect(b.el('readiness-headline').dataset.readiness).toBe('review');
  expect(b.el('readiness-description').textContent).toBe('Verified expected failures require consideration before a release decision.');
  expect(b.el('readiness-freshness').textContent).toContain('This assessment informs release decisions and does not constitute release approval.');
  const summary = b.el('publication-headlines');
  expect(summary.hidden).toBe(false);
  expect(summary.children.map(group => group.children[0].textContent)).toEqual(['Functional tests', 'Performance workloads']);
  expect(summary.children[0].children[1].children[0].children[1].textContent).toBe('10 / 10');
  const originalSummary = summary.children[0];
  b.tick();
  await b.settle();
  expect(summary.children[0]).toBe(originalSummary);
  const history = b.el('execution-history');
  expect(history.children[0].children[1].textContent).toBe('29 Dec 2026, 12:00:00');
  expect(history.children[0].children[1].attributes.title).toBe('Requested at 29 Dec 2026, 12:00:00 UTC');
  history.listeners.click({ target: history.children[1].children[3].children[0] });
  // Do not retain the previous execution’s evidence link or finish time while loading.
  expect(b.el('completion-time').hidden).toBe(true);
  expect(b.el('completion-time').attributes.title).toBeUndefined();
  expect(b.el('evidence-link').hidden).toBe(true);
  expect(b.el('evidence-link').attributes.href).toBeUndefined();
  expect(summary.hidden).toBe(true);
  expect(b.el('release-readiness').hidden).toBe(true);
  expect(b.el('publication-status').textContent).toBe('Checking recorded evidence…');
  expect(b.el('publication-activity').hidden).toBe(true);
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(false);
  expect(b.el('evidence-link').attributes.href).toBe(capabilityUrl);
  expect(b.el('completion-time').hidden).toBe(false);
  expect(b.el('completion-time').textContent).toBe('Execution finished at 29 Dec 2026, 11:05:00');
  expect(b.el('completion-time').attributes.title).toBe('Execution finished at 29 Dec 2026, 11:05:00 UTC');
  expect(b.el('release-readiness').hidden).toBe(true);
  expect(b.el('workflow-link').attributes.href).toContain('/actions/runs/52578426157');
  expect(b.el('publication-status').textContent).toContain('partial evidence');
  expect(summary.hidden).toBe(false);
  expect(summary.children[0].children[0].children[0].children[1].textContent).toBe('8 / 10');
  expect(summary.children[0].children[0].children.map(metric => metric.children[0].textContent))
    .toEqual(['Passed / selected', 'Failed', 'Expected failures', 'Not recorded']);
  expect(b.submissions).toHaveLength(0);
});

test('a ready full regression distinguishes met criteria from release approval', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '52572521072', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '52572521072' },
  };
  const b = browser(new Map(), [row], 'live');
  b.setTime(Date.parse('2026-12-30T12:00:00.000Z'));
  b.publications.set(id, {
    kind: 'published', completeness: 'complete',
    evidenceUrl: 'https://andrewdobbinsqa.github.io/playwright-automation/full-regression.html?record=' + id + '#evidence-heading',
    readiness: { policyVersion: 1, regressionId: id, assessedAt: '2026-12-29T12:01:00.000Z',
      freshUntil: '2027-01-05T12:01:00.000Z', status: 'ready', reasons: [] },
    headlines: [
      { kind: 'functional', selected: 131, passed: 131, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
      { kind: 'performance', selected: 2, passed: 2, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 },
    ],
  });
  await b.settle();
  expect(b.el('release-readiness').hidden).toBe(false);
  expect(b.el('readiness-headline').dataset.readiness).toBe('ready');
  expect(b.el('readiness-label').textContent).toBe('Ready');
  expect(b.el('readiness-description').textContent).toBe(
    'All required regression criteria have been met. No concerns identified within the assessed evidence.');
  expect(b.el('readiness-freshness').textContent).toBe(
    'Assessment applies to the recorded regression only. This assessment informs release decisions and does not constitute release approval.');
  expect(b.submissions).toHaveLength(0);
});

test('automatic status reads leave eligible buttons charcoal and coalesce manual refresh without competing requests', async () => {
  const b = browser();
  await b.settle();
  b.holdRead();
  const before = b.calls.length;
  b.tick();
  expect(b.el('review-execution').disabled).toBe(false);
  expect(b.el('refresh-status').disabled).toBe(false);
  b.el('refresh-status').click();
  b.tick();
  expect(b.calls).toHaveLength(before + 1);
  // Confirmation is actionable throughout a background read. The exact
  // persisted submission waits for that read instead of competing with it.
  b.el('review-execution').click();
  expect(b.el('confirm-execution').disabled).toBe(false);
  b.el('confirm-execution').click();
  expect(b.el('status-value').textContent).toBe('Submitting');
  expect(b.submissions).toHaveLength(0);
  expect(b.storage.has(savedKey)).toBe(true);
  b.releaseRead();
  await b.settle();
  expect(b.submissions).toHaveLength(1);
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('refresh-status').disabled).toBe(false);
});

test('known active execution retains the disabled run control during background polling and enables it after completion', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'full-regression' }, reservedAt: '2026-12-29T12:00:00.000Z',
    active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: true,
    run: null as any,
  };
  const b = browser(new Map(), [row], 'live');
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Submitted');
  expect(b.el('status-activity').hidden).toBe(false);
  expect(b.el('review-execution').disabled).toBe(true);
  b.holdRead();
  b.tick();
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('refresh-status').disabled).toBe(false);
  row.run = { status: 'in_progress', conclusion: null, attempt: 1, runId: '1' };
  row.observationUnavailable = false;
  b.releaseRead();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Running');
  expect(b.el('review-execution').disabled).toBe(true);
  row.run.status = 'completed';
  row.run.conclusion = 'success';
  row.active = false;
  b.tick();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  expect(b.el('review-execution').disabled).toBe(false);
  expect(b.el('publication-headlines').hidden).toBe(true);
  expect(b.submissions).toHaveLength(0);
});

test('live publication preparation survives status polling, warns after three minutes and recovers automatically', async () => {
  const doneAt = Date.UTC(2026, 11, 30, 12);
  const row = {
    id, request: { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
    reservedAt: new Date(doneAt - 600_000).toISOString(), completedObservedAt: undefined as string | undefined,
    active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'in_progress', conclusion: null as string | null, attempt: 1, runId: '1' },
  };
  const b = browser(new Map(), [row], 'live');
  b.setTime(doneAt);
  await b.settle();
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('status-activity').hidden).toBe(false);
  expect(b.el('publication-activity').hidden).toBe(true);
  row.active = false;
  row.run.status = 'completed';
  row.run.conclusion = 'success';
  row.completedObservedAt = new Date(doneAt).toISOString();
  b.publications.set(id, { kind: 'pending' });
  b.tick();
  await b.settle();
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  expect(b.el('status-activity').hidden).toBe(true);
  expect(b.el('status-updates').hidden).toBe(true);
  expect(b.el('publication-status').textContent).toBe('Preparing results…');
  expect(b.el('publication-activity').hidden).toBe(false);
  expect(b.el('publication-description').textContent).toContain('one to two minutes');
  expect(b.el('publication-description').textContent).toContain('Results will appear automatically');
  expect(b.el('workflow-link').hidden).toBe(false);
  expect(b.el('publication-headlines').hidden).toBe(true);
  expect(b.el('review-execution').disabled).toBe(false);
  b.setTime(doneAt + 179_999);
  b.holdRead();
  b.tick();
  expect(b.el('review-execution').disabled).toBe(false);
  expect(b.el('refresh-status').disabled).toBe(false);
  expect(b.el('publication-activity').hidden).toBe(false);
  b.releaseRead();
  await b.settle();
  expect(b.el('publication-description').textContent).toContain('one to two minutes');
  b.setTime(doneAt + 180_000);
  b.tick();
  await b.settle();
  expect(b.el('publication-description').textContent).toContain('taking longer than expected');
  expect(b.el('publication-activity').hidden).toBe(false);
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  b.failRead(true);
  b.tick();
  await b.settle();
  expect(b.el('publication-status').textContent).toBe('Results status unavailable');
  expect(b.el('publication-activity').hidden).toBe(true);
  b.failRead(false);
  b.tick();
  await b.settle();
  expect(b.el('publication-description').textContent).toContain('taking longer than expected');
  expect(b.el('publication-activity').hidden).toBe(false);
  b.publications.set(id, { kind: 'published', completeness: 'complete',
    evidenceUrl: 'https://andrewdobbinsqa.github.io/playwright-automation/capabilities/standalone-ui.html?record=' + id + '#evidence-heading',
    headlines: [{ kind: 'functional', selected: 10, passed: 10, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 }],
  });
  b.tick();
  await b.settle();
  expect(b.el('publication-status').textContent).toContain('complete evidence');
  expect(b.el('publication-activity').hidden).toBe(true);
  expect(b.el('publication-description').hidden).toBe(true);
  expect(b.el('publication-headlines').hidden).toBe(false);
  expect(b.el('evidence-link').hidden).toBe(false);
  expect(b.el('status-value').textContent).toBe('Completed successfully');
  expect(b.submissions).toHaveLength(0);
});


test('the fifth accepted execution shows its current daily limit automatically when it completes', async () => {
  const earlier = Array.from({ length: 4 }, (_, index) => ({
    id: '18cbecb4-dab5-474a-8e3c-1db72f792e9' + index,
    request: { requestVersion: 1, kind: 'full-regression' },
    reservedAt: '2026-12-29T11:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: String(index + 2), observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: String(index + 2) },
  }));
  const b = browser(new Map(), earlier, 'live');
  await b.settle();
  expect(b.el('daily-limit').textContent).toBe('4 / 5');
  b.el('execution-category').change('browserstack');
  b.el('review-execution').click();
  b.el('confirm-execution').click();
  await b.settle();
  expect(b.el('daily-limit').textContent).toBe('5 / 5');
  expect(b.el('cloud-limit').textContent).toBe('1 / 2');
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('selection-feedback').textContent).toBe('An execution is already active.');
  b.rows[0].active = false;
  b.rows[0].run.status = 'completed';
  b.rows[0].run.conclusion = 'success';
  b.tick();
  await b.settle();
  expect(b.el('review-execution').disabled).toBe(true);
  expect(b.el('selection-feedback').textContent).toBe('The daily execution allowance has been reached.');
  expect(b.el('refresh-status').disabled).toBe(false);
  expect(b.submissions).toHaveLength(1);
});

test('cloud allowance feedback replaces a submission acknowledgement without requiring a reload', async () => {
  const earlier = {
    id: '18cbecb4-dab5-474a-8e3c-1db72f792e96',
    request: { requestVersion: 1, kind: 'browserstack', browser: 'chrome', scenario: 'homepage' },
    reservedAt: '2026-12-29T11:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '2', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '2' },
  };
  const b = browser(new Map(), [earlier], 'live');
  await b.settle();
  b.el('execution-category').change('browserstack');
  b.el('review-execution').click();
  b.el('confirm-execution').click();
  await b.settle();
  b.rows[0].active = false;
  b.rows[0].run.status = 'completed';
  b.rows[0].run.conclusion = 'success';
  b.tick();
  await b.settle();
  expect(b.el('cloud-limit').textContent).toBe('2 / 2');
  expect(b.el('daily-limit').textContent).toBe('2 / 5');
  expect(b.el('selection-feedback').textContent).toBe('The daily cloud browser allowance has been reached.');
  expect(b.el('review-execution').disabled).toBe(true);
  b.el('execution-category').change('full-regression');
  expect(b.el('review-execution').disabled).toBe(false);
  expect(b.el('selection-feedback').textContent).toBe('');
});

test('returning to a previously published run rechecks evidence rather than replaying publication preparation', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
    reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '1' },
  };
  const published: PublicationObservation = { kind: 'published', completeness: 'complete',
    evidenceUrl: 'https://andrewdobbinsqa.github.io/playwright-automation/capabilities/standalone-ui.html?record=' + id + '#evidence-heading',
    headlines: [{ kind: 'functional', selected: 10, passed: 10, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 }],
  };
  const storage = new Map<string, string>();
  const b = browser(storage, [row], 'live');
  b.publications.set(id, published);
  await b.settle();
  expect(b.el('publication-status').textContent).toContain('Published');
  expect(JSON.parse(storage.get('self-service-published-v1')!)).toEqual([id]);
  expect(b.el('evidence-link').hidden).toBe(false);

  // Browser Back can reload the document. A stored marker alone cannot
  // authorise an evidence link or headline counts.
  const returning = browser(storage, [row], 'live');
  returning.publications.set(id, { kind: 'pending' });
  await returning.settle();
  expect(returning.el('publication-status').textContent).toBe('Checking recorded evidence…');
  expect(returning.el('publication-description').textContent).toContain('previously published');
  expect(returning.el('publication-activity').hidden).toBe(true);
  expect(returning.el('publication-headlines').hidden).toBe(true);
  expect(returning.el('evidence-link').hidden).toBe(true);
  returning.publications.set(id, published);
  returning.tick();
  await returning.settle();
  expect(returning.el('publication-status').textContent).toContain('Published');
  expect(returning.el('evidence-link').attributes.href).toBe(published.evidenceUrl);
  expect(returning.el('publication-headlines').hidden).toBe(false);
  expect(returning.submissions).toHaveLength(0);
});

test('a restored browser back-forward cache refreshes the verified record without replaying preparation', async () => {
  const row = {
    id, request: { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' },
    reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '1' },
  };
  const b = browser(new Map(), [row], 'live');
  b.publications.set(id, { kind: 'published', completeness: 'complete',
    evidenceUrl: 'https://andrewdobbinsqa.github.io/playwright-automation/capabilities/standalone-ui.html?record=' + id + '#evidence-heading' });
  await b.settle();
  const before = b.calls.length;
  b.pageShow(false);
  expect(b.calls).toHaveLength(before);
  b.publications.set(id, { kind: 'pending' });
  b.pageShow(true);
  await b.settle();
  expect(b.calls.slice(before)).toContain('/api/executions/' + id);
  expect(b.el('publication-status').textContent).toBe('Checking recorded evidence…');
  expect(b.el('publication-activity').hidden).toBe(true);
  expect(b.submissions).toHaveLength(0);
});

test('cloud browser history separates its phrases and keeps the accessible row label intact', async () => {
  const option = catalogue.find(category => category.id === 'browserstack')!.options[0];
  const row = {
    id, request: option.request, reservedAt: '2026-12-29T12:00:00.000Z',
    active: false, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
    run: { status: 'completed', conclusion: 'success', attempt: 1, runId: '1' },
  };
  const b = browser(new Map(), [row]);
  await b.settle();
  const history = b.el('execution-history').children[0];
  const name = history.children[0];
  expect(name.attributes['aria-label']).toBe('Cloud browser execution · ' + option.label);
  const phrases = name.children[0].children;
  expect(phrases.map(phrase => phrase.children.at(-1)?.textContent)).toEqual(
    ('Cloud browser execution · ' + option.label).split(' · '));
  expect(phrases.slice(1).map(phrase => phrase.children[0].attributes['aria-hidden'])).toEqual(
    Array(phrases.length - 1).fill('true'));
  expect(history.children[3].children[0].attributes['aria-label']).toContain(name.attributes['aria-label']);
});
