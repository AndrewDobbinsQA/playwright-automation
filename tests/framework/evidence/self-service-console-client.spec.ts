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
  let hold: Promise<void> | undefined;
  let release: (() => void) | undefined;
  let interval: (() => void) | undefined;
  let intervalMs: number | undefined;
  const fetcher = async (path: string, init: { body?: string; headers: Record<string, string> }) => {
    calls.push(path);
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
      if (!rows.length) rows.push({
        id, request: submission.request, reservedAt: '2026-12-29T12:00:00.000Z',
        active: true, dispatchState: 'accepted', runId: '1', observationUnavailable: false,
        run: { status: 'queued', conclusion: null, attempt: 1, runId: '1' },
      });
      if (hold) await hold;
      if (loseResponse) throw Error('Simulated disconnected browser');
      return Response.json({ kind: submissions.length > 1 || initialRows.length ? 'existing' : 'reserved', reservation: rows[0] });
    }
    if (path.startsWith('/api/executions/')) {
      const row = rows.find(row => path === '/api/executions/' + row.id);
      if (row) return Response.json({ reservation: row, publication: publications.get(row.id) ?? { kind: 'not-completed' } });
    }
    throw Error('Unexpected fetch ' + path);
  };
  const context = {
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
    fetch: fetcher, AbortSignal, Intl, Date, setInterval: (callback: () => void, delay: number) => {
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
    holdSubmission: () => { hold = new Promise<void>(resolve => { release = resolve; }); },
    releaseSubmission: () => { release?.(); hold = undefined; },
    tick: () => interval?.(),
    intervalMs: () => intervalMs,
    setHidden: (hidden: boolean) => { context.document.hidden = hidden; },
  };
}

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
  b.publications.set(olderId, { kind: 'published', completeness: 'partial', evidenceUrl: capabilityUrl });
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(true);
  expect(b.el('workflow-link').attributes.href).toContain('/actions/runs/52572521072');
  expect(b.el('publication-status').textContent).toContain('Waiting for independently verified evidence');
  b.publications.set(id, { kind: 'published', completeness: 'complete', evidenceUrl: regressionUrl });
  b.tick();
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(false);
  expect(b.el('evidence-link').attributes.href).toBe(regressionUrl);
  const history = b.el('execution-history');
  history.listeners.click({ target: history.children[1].children[3].children[0] });
  // Do not retain the previous execution’s evidence link while loading.
  expect(b.el('evidence-link').hidden).toBe(true);
  expect(b.el('evidence-link').attributes.href).toBeUndefined();
  await b.settle();
  expect(b.el('evidence-link').hidden).toBe(false);
  expect(b.el('evidence-link').attributes.href).toBe(capabilityUrl);
  expect(b.el('workflow-link').attributes.href).toContain('/actions/runs/52578426157');
  expect(b.el('publication-status').textContent).toContain('partial evidence');
  expect(b.submissions).toHaveLength(0);
});
