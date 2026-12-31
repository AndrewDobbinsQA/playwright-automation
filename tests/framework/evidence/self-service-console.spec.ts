import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { buildConsoleCatalogue } from '../../../evidence/self-service/console-catalogue';
import { createConsoleRouter, CONSOLE_ASSET_TYPES, COORDINATOR_INSTANCE } from '../../../evidence/self-service/console-router';
import { createRequestGuard } from '../../../evidence/self-service/request-security';
import { listFunctionalSelections, validateExecutionRequest } from '../../../evidence/self-service/execution-contract';
import { RS256, encodeBase64Url, encodeJwtJson } from '../../../evidence/self-service/server-crypto';
import worker from '../../../evidence/self-service/worker';
import { createPreviewCoordinator, previewRequestAllowed } from '../../../scripts/evidence/preview-self-service';

const origin = 'https://console.example.test';
const key = '44d27ccb-7ff8-455c-a424-c08bfef71c26';
const id = 'cf9f4758-b606-4bc7-9f07-a263eb83d728';
const functional = { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' };
const source = (name: string) => readFileSync(name, 'utf8');
const model = require('../../../self-service/assets/console-model.js');
const categories = buildConsoleCatalogue();

function request(path: string, body?: unknown, headers: Record<string, string> = {}, method?: string) {
  return new Request(origin + path, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers: body === undefined ? headers : {
      Origin: origin, 'Content-Type': 'application/json', 'X-Self-Service-Request': '1',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function fixture(allow = true) {
  const assets: Request[] = [];
  const calls: { path: string; body: unknown }[] = [];
  const deps = {
    guard: createRequestGuard(origin, async () => allow ?
      { authorized: true, subject: 'verified-owner' } : { authorized: false, status: 401 }),
    mode: 'live' as const,
    asset: async (r: Request) => {
      assets.push(r);
      return new Response(r.method === 'HEAD' ? null : 'asset', {
        headers: { 'Set-Cookie': 'must-not-forward', 'Access-Control-Allow-Origin': '*' },
      });
    },
    coordinate: async (path: string, body: object) => {
      calls.push({ path, body });
      return Response.json({ ok: true }, {
        headers: { 'Set-Cookie': 'must-not-forward', 'Access-Control-Allow-Origin': '*' },
      });
    },
  };
  return { assets, calls, handle: createConsoleRouter(deps), deps };
}

test('catalogue contains exactly the 25 unique server-validated requests', () => {
  const options = categories.flatMap(category => category.options);
  expect(categories).toHaveLength(8);
  expect(options).toHaveLength(25);
  expect(new Set(options.map(option => option.id)).size).toBe(25);
  for (const option of options) expect(validateExecutionRequest(option.request)).toMatchObject({ valid: true, request: option.request });
  expect(options.filter(option => option.request.kind === 'functional').map(option => (option.request as { selection: string }).selection).sort())
    .toEqual(listFunctionalSelections().map(option => option.selection).sort());
  expect(options.filter(option => option.request.kind === 'browserstack')).toHaveLength(9);
});

test('no unauthenticated static asset, API operation or unknown route reaches a binding', async () => {
  const f = fixture(false);
  for (const path of ['/', '/index.html', ...Object.keys(CONSOLE_ASSET_TYPES), '/api/catalogue', '/api/executions', '/api/executions/' + id, '/unknown']) {
    expect((await f.handle(request(path))).status).toBe(401);
  }
  expect((await f.handle(request('/api/executions', { key, request: functional }))).status).toBe(401);
  expect(f.assets).toHaveLength(0);
  expect(f.calls).toHaveLength(0);
});

test('production Worker refuses a missing Access assertion and an unconfigured or alternate origin', async () => {
  const fail = () => { throw Error('A binding must not be invoked'); };
  const env = {
    CONSOLE_ORIGIN: origin, ACCESS_TEAM_ISSUER: 'https://portfolio-test.cloudflareaccess.com',
    ACCESS_AUDIENCE: 'a'.repeat(64), ACCESS_OWNER_EMAIL: 'owner@example.test',
    GITHUB_APP_CLIENT_ID: '', GITHUB_APP_INSTALLATION_ID: '', GITHUB_APP_ACTOR: '', GITHUB_APP_PRIVATE_KEY: '',
    ASSETS: { fetch: fail }, EXECUTION_COORDINATOR: { idFromName: fail, get: fail },
  };
  for (const path of ['/', '/console.js', '/api/catalogue', '/api/executions']) {
    expect((await worker.fetch(request(path), env)).status).toBe(401);
  }
  expect((await worker.fetch(new Request('https://other.example.test/'), env)).status).toBe(403);
  expect((await worker.fetch(request('/'), { ...env, CONSOLE_ORIGIN: '' })).status).toBe(503);
});

test('production Worker verifies a signed owner and calls only the fixed named coordinator with the verified subject', async () => {
  const pair = await crypto.subtle.generateKey({ ...RS256, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const now = Math.floor(Date.now() / 1000);
  const team = 'https://portfolio-test.cloudflareaccess.com';
  const signed = `${encodeJwtJson({ alg: 'RS256', kid: 'test-key' })}.${encodeJwtJson({
    iss: team, aud: ['a'.repeat(64)], type: 'app', email: 'owner@example.test', sub: 'signed-owner',
    iat: now - 1, nbf: now - 1, exp: now + 600,
  })}`;
  const assertion = signed + '.' + encodeBase64Url(new Uint8Array(await crypto.subtle.sign(RS256, pair.privateKey, new TextEncoder().encode(signed))));
  const names: string[] = [], calls: Request[] = [];
  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async input => {
      expect(String(input)).toBe(team + '/cdn-cgi/access/certs');
      return Response.json({ keys: [{ ...jwk, kid: 'test-key', alg: 'RS256', kty: 'RSA', use: 'sig' }] });
    };
    const env = {
      CONSOLE_ORIGIN: origin, ACCESS_TEAM_ISSUER: team, ACCESS_AUDIENCE: 'a'.repeat(64), ACCESS_OWNER_EMAIL: 'owner@example.test',
      GITHUB_APP_CLIENT_ID: '', GITHUB_APP_INSTALLATION_ID: '', GITHUB_APP_ACTOR: '', GITHUB_APP_PRIVATE_KEY: '',
      ASSETS: { fetch: async (r: Request) => {
        expect(r.headers.has('Cf-Access-Jwt-Assertion')).toBe(false);
        return new Response('console');
      } },
      EXECUTION_COORDINATOR: {
        idFromName: (name: string) => { names.push(name); return 'fixed-object'; },
        get: (objectId: unknown) => {
          expect(objectId).toBe('fixed-object');
          return { fetch: async (r: Request) => { calls.push(r); return Response.json({ ok: true }); } };
        },
      },
    };
    const headers = { 'Cf-Access-Jwt-Assertion': assertion, 'Cookie': 'ignored', 'Cf-Access-Authenticated-User-Email': 'spoof@example.test' };
    expect((await worker.fetch(request('/', undefined, headers), env)).status).toBe(200);
    expect((await worker.fetch(request('/api/executions', { key, request: functional }, headers), env)).status).toBe(200);
    expect((await worker.fetch(request('/api/executions', undefined, headers), env)).status).toBe(200);
    expect((await worker.fetch(request('/api/executions/' + id, undefined, headers), env)).status).toBe(200);
    expect(names).toEqual([COORDINATOR_INSTANCE, COORDINATOR_INSTANCE, COORDINATOR_INSTANCE]);
    expect(calls.map(call => call.url)).toEqual(['https://execution-coordinator.internal/start', 'https://execution-coordinator.internal/list', 'https://execution-coordinator.internal/detail']);
    expect(calls.every(call => call.method === 'POST' && !call.headers.has('Cookie') && !call.headers.has('Cf-Access-Jwt-Assertion'))).toBe(true);
    expect(await calls[0].json()).toEqual({ subject: 'signed-owner', key, request: functional });
    expect(await calls[1].json()).toEqual({ subject: 'signed-owner' });
    expect(await calls[2].json()).toEqual({ subject: 'signed-owner', id });
  } finally { globalThis.fetch = oldFetch; }
});

test('authorised static requests use only fixed paths and forward no identity headers', async () => {
  const f = fixture();
  const result = await f.handle(request('/', undefined, { Cookie: 'private', 'Cf-Access-Jwt-Assertion': 'private' }));
  expect(await result.text()).toBe('asset');
  expect(f.assets[0].url).toBe(origin + '/index.html');
  expect([...f.assets[0].headers]).toEqual([]);
  for (const path of ['/README.md', '/docs/index.html', '/.dev.vars', '/self-service/wrangler.jsonc', '/api/internal/list', '/console.js?secret=yes']) {
    expect((await f.handle(request(path))).status).toBe(404);
  }
  expect(f.assets).toHaveLength(1);
});

test('serves only the shared navigation script behind the existing private asset guard', async () => {
  const path = '/assets/js/site-navigation.js';
  expect(CONSOLE_ASSET_TYPES[path]).toBe('text/javascript; charset=utf-8');
  const denied = fixture(false);
  expect((await denied.handle(request(path))).status).toBe(401);
  expect(denied.assets).toHaveLength(0);
  const f = fixture();
  const response = await f.handle(request(path, undefined, { Cookie: 'private', 'Cf-Access-Jwt-Assertion': 'private' }));
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('text/javascript; charset=utf-8');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
  expect(f.assets[0].url).toBe(origin + path);
  expect([...f.assets[0].headers]).toEqual([]);
  for (const rejected of [path + '?v=1', '/assets/js/portfolio.js', '/assets/brand/access-login-logo.svg']) {
    expect((await f.handle(request(rejected))).status).toBe(404);
  }
  expect(f.assets).toHaveLength(1);
  expect(f.calls).toHaveLength(0);
});

test('assets and API responses enforce no-store, restrictive CSP and reject upstream cookies or CORS headers', async () => {
  const f = fixture();
  for (const path of ['/', '/api/catalogue', '/api/executions']) {
    const response = await f.handle(request(path));
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    expect(response.headers.get('Content-Security-Policy')).not.toContain('unsafe-inline');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(response.headers.has('Set-Cookie')).toBe(false);
    expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
  }
});

test('catalogue is generated from the contract without invoking the coordinator', async () => {
  const f = fixture();
  const response = await f.handle(request('/api/catalogue'));
  expect(await response.json()).toEqual({ mode: 'live', categories });
  expect(f.calls).toHaveLength(0);
});

test('submission forwards only canonical fields and the verified subject', async () => {
  const f = fixture();
  expect((await f.handle(request('/api/executions', { key, request: functional }))).status).toBe(200);
  expect(f.calls).toEqual([{ path: '/start', body: { subject: 'verified-owner', key, request: functional } }]);
});

test('rejects arbitrary parameters, supplied subjects, unknown selections and invalid submission keys', async () => {
  const f = fixture();
  for (const body of [
    { key, request: functional, subject: 'spoofed' },
    { key, request: { ...functional, ref: 'other' } },
    { key, request: { ...functional, selection: 'all' } },
    { key: 'not-uuid', request: functional },
    { key, request: { ...functional, requestVersion: 2 } },
    { key, request: [] }, [key, functional],
  ]) expect((await f.handle(request('/api/executions', body))).status).toBe(400);
  expect(f.calls).toHaveLength(0);
});

test('cross-site and wrong-method requests cannot dispatch', async () => {
  const f = fixture();
  const cases: Record<string, string>[] = [
    { Origin: 'https://evil.example.test' }, { 'X-Self-Service-Request': '0' }, { 'Sec-Fetch-Site': 'cross-site' },
  ];
  for (const headers of cases) expect((await f.handle(request('/api/executions', { key, request: functional }, headers))).status).toBe(403);
  expect((await f.handle(request('/api/executions', { key, request: functional }, { 'Content-Type': 'text/plain' }))).status).toBe(415);
  expect((await f.handle(request('/api/executions', undefined, {}, 'OPTIONS'))).status).toBe(405);
  expect((await f.handle(request('/api/executions/' + id, { key, request: functional }))).status).toBe(404);
  expect(f.calls).toHaveLength(0);
});

test('read routes never dispatch and reject invalid record identities', async () => {
  const f = fixture();
  await f.handle(request('/api/executions'));
  await f.handle(request('/api/executions/' + id));
  expect((await f.handle(request('/api/executions/not-uuid'))).status).toBe(404);
  expect((await f.handle(request('/api/executions/' + id + '/start'))).status).toBe(404);
  expect(f.calls).toEqual([
    { path: '/list', body: { subject: 'verified-owner' } },
    { path: '/detail', body: { subject: 'verified-owner', id } },
  ]);
});

test('HEAD cannot mutate or poll the coordinator and contains no body', async () => {
  const f = fixture();
  for (const path of ['/', '/api/catalogue', '/api/executions', '/api/executions/' + id]) {
    const response = await f.handle(request(path, undefined, {}, 'HEAD'));
    expect(await response.text()).toBe('');
  }
  expect(f.calls).toHaveLength(0);
});

test('binding failures and unknown provider diagnostics are not exposed', async () => {
  const f = fixture();
  const failed = createConsoleRouter({
    ...f.deps, coordinate: async () => new Response('private diagnostic', { status: 500 }),
    asset: async () => { throw Error('private diagnostic'); },
  });
  for (const path of ['/', '/api/executions']) {
    const response = await failed(request(path));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
  }
});

test('deployment configuration protects static routes and disables alternate preview URLs', () => {
  const config = JSON.parse(source('self-service/wrangler.jsonc'));
  expect(config.assets).toMatchObject({ run_worker_first: true, binding: 'ASSETS', directory: '../.self-service-build', html_handling: 'none' });
  expect(config.preview_urls).toBe(false);
  expect(config.durable_objects.bindings).toEqual([{ name: 'EXECUTION_COORDINATOR', class_name: 'ExecutionCoordinator' }]);
  expect(config.migrations).toEqual([{ tag: 'v1', new_sqlite_classes: ['ExecutionCoordinator'] }]);
  expect(config.vars).toBeUndefined();
  expect(source('evidence/self-service/worker.ts')).not.toMatch(/preview-self-service|local-preview-owner/);
  expect(existsSync('docs/execution-console.html')).toBe(false);
});

test('console has explicitly labelled controls, confirmation, live status and separate publication', () => {
  const html = source('self-service/assets/index.html');
  expect(html).toContain('for="execution-category"');
  expect(html).toContain('for="execution-browser"');
  expect(html).toContain('for="execution-option"');
  expect(html).toContain('id="confirmation"');
  expect(html).toContain('Confirm and run');
  expect(html).toContain('aria-live="polite"');
  expect(html).toContain('id="publication-status"');
  expect(html).toContain('id="workflow-link" hidden');
  expect(html).toContain('id="evidence-link" hidden');
  expect(html).not.toMatch(/<script[^>]*>\s*[^<\s]/);
  expect(html).toContain('/assets/css/portfolio.css');
});

test('console header and footer mirror the portfolio with native links to the public origin', () => {
  const html = source('self-service/assets/index.html');
  const publicHtml = source('docs/index.html');
  const portfolio = 'https://andrewdobbinsqa.github.io/playwright-automation/';
  const navigation = (markup: string) =>
    markup.match(/<nav class="site-nav" id="site-navigation" aria-label="Main navigation">([\s\S]*?)<\/nav>/)![1];
  const links = (markup: string) =>
    [...markup.matchAll(/<a href="([^"]+)"(?: aria-current="page")?\s*>([\s\S]*?)<\/a\s*>/g)]
      .map(match => ({ href: match[1], label: match[2].trim() }));
  expect(links(navigation(html)).map(link => link.label)).toEqual([
    'Overview', 'Full regression results', 'Technical report', 'Documentation', 'GitHub', 'LinkedIn',
  ]);
  expect(links(navigation(html))).toEqual(links(navigation(publicHtml)).map(link => ({
    ...link, href: new URL(link.href, portfolio).href,
  })));
  expect(navigation(html)).not.toContain('aria-current');
  expect(html).toContain('<button class="site-nav-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" hidden>');
  expect(html).toContain('<script src="/assets/js/site-navigation.js" defer></script>');
  expect(html).toContain('<div class="site-brand">');
  expect(html).not.toContain('<a class="site-brand"');
  expect(html).toContain('<nav class="breadcrumb" aria-label="Breadcrumb">');
  expect(html).toContain(`<a href="${portfolio}">Overview</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Execution console</span>`);
  const footer = (markup: string) => markup.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)![0];
  expect(footer(html)).toBe(footer(publicHtml));
  expect(html.match(/id="site-navigation"/g)).toHaveLength(1);
});

test('presentation keeps workflow success distinct from published test outcomes', () => {
  const row = { dispatchState: 'accepted', run: { status: 'completed', conclusion: 'success' } };
  expect(model.status(row)).toMatchObject({ label: 'Completed successfully', description: expect.stringContaining('actual test outcomes') });
  expect(model.publication(row, { kind: 'pending' }, 'live')).toMatchObject({ label: 'Preparing results…', working: true });
  expect(model.publication(row, { kind: 'published', completeness: 'partial' }, 'live').label).toContain('partial evidence');
});

test('unconfirmed and unavailable executions retain clear operator feedback', () => {
  expect(model.status({ dispatchState: 'uncertain' }).description).toContain('remain blocked');
  expect(model.status({ dispatchState: 'accepted', observationUnavailable: true }).label).toBe('Status unavailable');
  expect(model.status({ dispatchState: 'accepted', runId: '123', run: null, observationUnavailable: true }))
    .toMatchObject({ label: 'Submitted', description: expect.stringContaining('first verified status') });
  expect(model.status({ dispatchState: 'accepted', runId: '123', run: { status: 'in_progress' }, observationUnavailable: true }).label)
    .toBe('Status unavailable');
  expect(model.status({ dispatchState: 'accepted', run: { status: 'completed', conclusion: 'failure' } }).label).toBe('Completed with failure');
});

test('client reflects authoritative limits without inferring availability from test outcomes', () => {
  const limits = { active: false, daily: 5, usedToday: 0, browserStackDaily: 2, browserStackUsedToday: 0, nextReservationAt: null };
  expect(model.blocked(limits, functional)).toBe('');
  expect(model.blocked(null, functional)).toContain('could not be verified');
  expect(model.blocked({ ...limits, active: true }, functional)).toContain('already active');
  expect(model.blocked({ ...limits, usedToday: 5 }, functional)).toContain('daily execution allowance');
  expect(model.blocked({ ...limits, browserStackUsedToday: 2 }, { kind: 'browserstack' })).toContain('cloud browser allowance');
  expect(model.blocked({ ...limits, nextReservationAt: new Date(1000).toISOString() }, functional, 0)).toContain('dispatch interval');
});

test('links use only the canonical public evidence URL and workflow run identity', () => {
  const evidence = 'https://andrewdobbinsqa.github.io/playwright-automation/capabilities/standalone-ui.html?record=' + id + '#evidence-heading';
  expect(model.evidenceLink({ kind: 'published', evidenceUrl: evidence }, 'live')).toBe(evidence);
  expect(model.evidenceLink({ kind: 'pending', evidenceUrl: evidence }, 'live')).toBe('');
  expect(model.evidenceLink({ kind: 'published', evidenceUrl: evidence }, 'preview')).toBe('');
  for (const url of ['javascript:alert(1)', 'https://evil.example.test/' + id, evidence + '?extra', evidence.replace('capabilities/', '../')]) {
    expect(model.evidenceLink({ kind: 'published', evidenceUrl: url }, 'live')).toBe('');
  }
  expect(model.workflowLink({ runId: '52572521072' }, 'live')).toBe('https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/52572521072');
  expect(model.workflowLink({ runId: '52572521072' }, 'preview')).toBe('');
  expect(model.workflowLink({ runId: '../abc' }, 'live')).toBe('');
});

test('reload recovery validates the original stored request against the catalogue', () => {
  expect(model.validPending({ key, request: functional }, categories)).toBe(true);
  expect(model.validPending({ key: 'invalid', request: functional }, categories)).toBe(false);
  expect(model.validPending({ key, request: { ...functional, ref: 'other' } }, categories)).toBe(false);
  const js = source('self-service/assets/console.js');
  expect(js.indexOf('sessionStorage.setItem(pendingStorageKey')).toBeLessThan(js.indexOf('pending = submission;'));
  expect(js).toContain("await api('/api/executions', pending)");
  expect(js).toContain("if (result.reason !== 'unavailable')");
});

test('preview accepts only its exact loopback host and same-origin mutations', () => {
  const base = { host: '127.0.0.1:8768', method: 'GET', url: '/' };
  expect(previewRequestAllowed(base)).toBe(true);
  expect(previewRequestAllowed({ ...base, host: 'evil.example.test' })).toBe(false);
  expect(previewRequestAllowed({ ...base, url: '//evil.example.test' })).toBe(false);
  expect(previewRequestAllowed({ ...base, method: 'POST', origin: 'https://evil.example.test' })).toBe(false);
  expect(previewRequestAllowed({ ...base, method: 'POST', origin: 'http://127.0.0.1:8768' })).toBe(true);
});

test('preview simulates queue, running and terminal states with durable idempotency but no external evidence', async () => {
  let now = Date.UTC(2026, 11, 29, 12);
  const demo = createPreviewCoordinator(() => now);
  try {
    const subject = 'preview-owner';
    const submission = { subject, key, request: functional };
    const start = await (await demo.coordinate('/start', submission)).json();
    expect(start.kind).toBe('reserved');
    const replay = await (await demo.coordinate('/start', submission)).json();
    expect(replay).toMatchObject({ kind: 'existing', reservation: { id: start.reservation.id } });
    const detail = async () => (await demo.coordinate('/detail', { subject, id: start.reservation.id })).json();
    expect(await detail()).toMatchObject({ reservation: { run: { status: 'queued', workflowUrl: '' } }, publication: { kind: 'not-completed' } });
    now += 15_000;
    expect(await detail()).toMatchObject({ reservation: { run: { status: 'in_progress' } } });
    now += 15_000;
    expect(await detail()).toMatchObject({ reservation: { active: false, run: { status: 'completed', conclusion: 'success' } }, publication: { kind: 'not-completed' } });
    const list = await (await demo.coordinate('/list', { subject })).json();
    expect(list.limits).toMatchObject({ usedToday: 1, active: false });
    expect(list.reservations).toHaveLength(1);
  } finally { demo.close(); }
});

test('execution type order matches the overview with full regression first and cloud browser last', () => {
  expect(categories.map(category => category.id)).toEqual([
    'full-regression', 'standalone-ui', 'standalone-api', 'standalone-database',
    'combined-ui-api', 'combined-ui-api-database', 'api-performance', 'browserstack',
  ]);
});

test('the console uses all four framework accents, shared primary buttons and a non-overlaying footer', () => {
  const html = source('self-service/assets/index.html');
  const css = source('self-service/assets/console.css');
  expect(html).toContain('class="capability-hero console-hero"');
  expect(css).toMatch(/\.console-hero\s*\{[^}]*var\(--colour-setup\) 0 25%,[^}]*var\(--colour-ui\) 25% 50%,[^}]*var\(--colour-api\) 50% 75%,[^}]*var\(--colour-db\) 75% 100%/);
  expect(html).toMatch(/class="button-primary" id="refresh-status"/);
  expect(html).toMatch(/class="button-primary" id="review-execution"/);
  expect(css).toMatch(/body\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*min-height:\s*100vh;[^}]*min-height:\s*100dvh;/);
  expect(css).toMatch(/body > main\s*\{\s*flex:\s*1 0 auto;/);
  expect(css).toMatch(/\.console-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\);[^}]*align-items:\s*stretch;/);
  expect(css).toMatch(/@media \(max-width: 880px\)\s*\{\s*\.console-grid\s*\{[^}]*grid-template-columns:\s*1fr;[^}]*align-items:\s*start;/);
  expect(html).toContain('id="status-activity" aria-hidden="true" hidden');
  expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.console-activity > span\s*\{[^}]*animation:\s*none;/);
});

test('the actual UTC reset boundary is presented in the operator’s local time without an unexplained timezone abbreviation', () => {
  expect(model.allowanceReset(Date.UTC(2026, 11, 29, 12), 'Europe/London')).toBe('midnight');
  expect(model.allowanceReset(Date.UTC(2026, 6, 15, 12), 'Europe/London')).toBe('01:00');
  expect(model.allowanceReset(Date.UTC(2026, 2, 28, 12), 'Europe/London')).toBe('midnight');
  expect(model.allowanceReset(Date.UTC(2026, 2, 29, 12), 'Europe/London')).toBe('01:00');
});

test('publication progress is independent of workflow activity and retains the original conclusion', () => {
  const terminal = { active: false, dispatchState: 'accepted', run: { status: 'completed', conclusion: 'success' } };
  expect(model.activity(terminal, false, true)).toEqual({ working: false, updates: '' });
  expect(model.publication(terminal, { kind: 'pending' }, 'live')).toMatchObject({
    label: 'Preparing results…', working: true, description: expect.stringContaining('one to two minutes'),
  });
  expect(model.publication(terminal, { kind: 'published', completeness: 'complete' }, 'live')).toMatchObject({
    label: expect.stringContaining('complete evidence'), working: false, description: '',
  });
  expect(model.status(terminal).label).toBe('Completed successfully');
  const uncertain = { active: true, dispatchState: 'uncertain', observationUnavailable: true };
  expect(model.activity(uncertain, false, true)).toMatchObject({ working: false, updates: expect.stringContaining('automatically') });
});

test('publication delay is measured from the recorded terminal observation, not the execution request', () => {
  const completed = Date.UTC(2026, 11, 30, 12);
  const row = { active: false, dispatchState: 'accepted', run: { status: 'completed', conclusion: 'failure' },
    reservedAt: new Date(completed - 600_000).toISOString(), completedObservedAt: new Date(completed).toISOString() };
  const waiting = { kind: 'pending' };
  expect(model.publication(row, waiting, 'live', true, completed + 179_999).description).toContain('one to two minutes');
  expect(model.publication(row, waiting, 'live', true, completed + 180_000)).toMatchObject({
    label: 'Preparing results…', working: true, description: expect.stringContaining('taking longer than expected'),
  });
  expect(model.status(row).label).toBe('Completed with failure');
  for (const value of [undefined, 'invalid', new Date(completed + 500_000).toISOString()]) {
    expect(model.publication({ ...row, completedObservedAt: value }, waiting, 'live', true, completed + 180_000).description)
      .toContain('one to two minutes');
  }
});

test('only eligible live pending evidence shows preparation; failed status reads and preview do not imply publication', () => {
  const terminal = { active: false, dispatchState: 'accepted', run: { status: 'completed', conclusion: 'success' } };
  expect(model.publication(terminal, null, 'live')).toMatchObject({ label: 'Checking recorded evidence…', working: false });
  expect(model.publication(terminal, { kind: 'not-completed' }, 'live')).toMatchObject({ label: 'Checking recorded evidence…', working: false });
  expect(model.publication(terminal, { kind: 'unavailable' }, 'live')).toMatchObject({
    label: 'Results status unavailable', working: false, description: expect.stringContaining('continue checking automatically'),
  });
  expect(model.publication(terminal, { kind: 'pending' }, 'live', false)).toMatchObject({ label: 'Results status unavailable', working: false });
  expect(model.publication(terminal, { kind: 'pending' }, 'preview')).toMatchObject({ label: expect.stringContaining('Local demonstration only'), working: false });
  for (const conclusion of ['cancelled', 'skipped', 'timed_out', 'neutral', 'startup_failure', 'stale', 'action_required']) {
    expect(model.publication({ ...terminal, run: { status: 'completed', conclusion } }, { kind: 'pending' }, 'live'))
      .toEqual({ label: 'No recorded evidence is expected for this workflow outcome.', description: '', working: false });
  }
  expect(model.publication({ ...terminal, run: { status: 'in_progress' } }, { kind: 'pending' }, 'live')).toMatchObject({
    label: 'Waiting for the workflow to complete.', working: false,
  });
});

test('completion feedback only animates an observed terminal transition for the same execution', () => {
  const active = { id, active: true, run: { status: 'in_progress' } };
  const terminal = { id, active: false, run: { status: 'completed', conclusion: 'failure' } };
  const previous = model.completionFeedback(null, active, false, true);
  expect(previous.animate).toBe(false);
  const completed = model.completionFeedback(previous, terminal, false, true);
  expect(completed.animate).toBe(true);
  expect(model.completionFeedback(completed, terminal, false, true)).toEqual(completed);
  expect(model.completionFeedback(null, terminal, false, true).animate).toBe(false);
  expect(model.completionFeedback(previous, { ...terminal, id: 'different' }, false, true).animate).toBe(false);
  expect(model.completionFeedback(previous, terminal, false, false).animate).toBe(false);
});

test('a delayed or early preview status poll cannot skip the simulated running observation', async () => {
  let now = Date.UTC(2026, 11, 29, 12);
  const demo = createPreviewCoordinator(() => now);
  try {
    const subject = 'preview-owner';
    const start = await (await demo.coordinate('/start', { subject, key, request: functional })).json();
    const detail = async () => (await demo.coordinate('/detail', { subject, id: start.reservation.id })).json();
    expect(await detail()).toMatchObject({ reservation: { run: { status: 'queued' } } });
    now += 31_000;
    expect(await detail()).toMatchObject({ reservation: { run: { status: 'in_progress' } } });
    now += 1_000;
    expect(await detail()).toMatchObject({ reservation: { run: { status: 'in_progress' } } });
    now += 15_000;
    expect(await detail()).toMatchObject({ reservation: { active: false, run: { status: 'completed', conclusion: 'success' } } });
  } finally { demo.close(); }
});

test('the preview-only submission pause preserves the durable in-flight reservation before dispatch confirmation', async () => {
  let release!: () => void;
  const pause = new Promise<void>(resolve => { release = resolve; });
  const demo = createPreviewCoordinator(() => Date.UTC(2026, 11, 29, 12), () => pause);
  const subject = 'preview-owner';
  const start = demo.coordinate('/start', { subject, key, request: functional });
  try {
    await new Promise<void>(resolve => setImmediate(resolve));
    const list = await (await demo.coordinate('/list', { subject })).json();
    expect(list.limits).toMatchObject({ active: true, usedToday: 1 });
    expect(list.reservations).toHaveLength(1);
    expect(list.reservations[0]).toMatchObject({ dispatchState: 'dispatching', active: true });
    release();
    expect(await (await start).json()).toMatchObject({ kind: 'reserved', reservation: { dispatchState: 'accepted' } });
  } finally {
    release();
    await start;
    demo.close();
  }
});

test('confirmation buttons use the same primary styling and history uses a responsive table with explicit status actions', () => {
  const html = source('self-service/assets/index.html');
  const css = source('self-service/assets/console.css');
  expect(html).toMatch(/class="button-primary" id="confirm-execution"/);
  expect(html).toMatch(/class="button-primary" id="cancel-confirmation"/);
  expect(css).toMatch(/\.console-confirmation \.console-actions\s*\{[^}]*align-items:\s*stretch;/);
  expect(html).toMatch(/<table id="history-table"[^>]*hidden>/);
  for (const heading of ['Execution', 'Requested at', 'Workflow status', 'Details']) {
    expect(html).toContain('<th scope="col" role="columnheader">' + heading + '</th>');
  }
  expect(html).toContain('id="status-heading" tabindex="-1"');
  expect(css).not.toContain('.console-history-list');
  expect(css).toMatch(/\.console-history-table \.history-action\s*\{[^}]*background:\s*transparent;/);
  expect(css).toContain('clip-path: inset(50%)');
  expect(css).toContain('.console-history-table th[scope="row"] { display: block; width: 100%; }');
});


test('inline confirmation and internal actions retain the portfolio interaction conventions', () => {
  const css = source('self-service/assets/console.css');
  // No inset panel, padding or stone background may shift the actions.
  expect(css).not.toMatch(/\.console-confirmation\s*\{/);
  expect(css).toMatch(/\.console-confirmation \.console-actions\s*\{[^}]*align-items:\s*stretch;/);
  // Use shared portfolio link styling by leaving decoration to portfolio.css.
  const links = css.match(/\.console-links a\s*\{([^}]*)\}/)?.[1];
  expect(links).toBeDefined();
  expect(links).not.toContain('text-decoration');
  expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\)\s*\{[^]*?\.history-action:not\(:disabled\):hover\s*\{[^}]*text-decoration:\s*underline;/);
  expect(css).toMatch(/\.history-action:not\(:disabled\):active\s*\{[^}]*background-color:\s*var\(--colour-interaction-tint\);/);
  expect(css).not.toMatch(/\.history-current:(?:hover|active)/);
});

test('headline presentation requires a verified link, live mode and internally consistent counts', () => {
  const observation = { kind: 'published', completeness: 'complete',
    evidenceUrl: 'https://andrewdobbinsqa.github.io/playwright-automation/capabilities/standalone-ui.html?record=' + id + '#evidence-heading',
    headlines: [{ kind: 'functional', selected: 10, passed: 10, failed: 0, expectedFailures: 0, other: 0, notRecorded: 0 }] };
  expect(model.headlines(observation, 'live')).toEqual([{ label: '', metrics: [
    { label: 'Passed / selected', value: '10 / 10' },
    { label: 'Failed', value: '0' }, { label: 'Expected failures', value: '0' },
  ] }]);
  expect(model.headlines(observation, 'preview')).toEqual([]);
  expect(model.headlines({ ...observation, evidenceUrl: 'https://example.test/' }, 'live')).toEqual([]);
  expect(model.headlines({ ...observation, headlines: [{ ...observation.headlines[0], passed: 11 }] }, 'live')).toEqual([]);
  expect(model.headlines({ ...observation, kind: 'pending' }, 'live')).toEqual([]);
});
