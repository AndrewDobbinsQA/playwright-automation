import { test, expect } from '@playwright/test';
import {
  createAccessAuthenticator, type AccessConfiguration,
} from '../../../evidence/self-service/access-authentication';
import {
  createRequestGuard, authorizeJsonMutation, SELF_SERVICE_CSRF_HEADER, SELF_SERVICE_CSRF_VALUE,
  SELF_SERVICE_JSON_LIMIT,
} from '../../../evidence/self-service/request-security';
import {
  createGitHubAppClient, GITHUB_API_VERSION, SELF_SERVICE_REPOSITORY,
  SELF_SERVICE_REPOSITORY_ID,
} from '../../../evidence/self-service/github-app-client';
import { listFunctionalSelections, validateExecutionRequest } from '../../../evidence/self-service/execution-contract';
import { RS256, encodeJwtJson, encodeBase64Url, decodeJwtJson, decodeBase64Url } from '../../../evidence/self-service/server-crypto';
import { type ServerFetch } from '../../../evidence/self-service/server-http';

const NOW = Date.UTC(2026, 11, 29, 20, 0);
const seconds = NOW / 1000;
const origin = 'https://execution.example.test';
const accessConfig: AccessConfiguration = {
  teamIssuer: 'https://portfolio-test.cloudflareaccess.com',
  audience: 'a'.repeat(64),
  ownerEmail: 'owner@example.test',
  ownerSubject: 'owner-subject',
};
const appConfig = { clientId: 'Iv1example', installationId: '123456', actor: 'test-execution-app[bot]', privateKeyPem: '' };
const api = 'https://api.github.com';
const repoApi = `${api}/repos/${SELF_SERVICE_REPOSITORY}`;
const installationUrl = `${api}/app/installations/${appConfig.installationId}/access_tokens`;
const secretToken = 'ghs_test.Synthetic_token';
const runId = '52578426157';
const reservationId = '0886b1dd-e67f-49a9-9b52-48e569c9afc2';
const runUrl = `https://github.com/${SELF_SERVICE_REPOSITORY}/actions/runs/${runId}`;
const functional = { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' };
let accessKey: CryptoKeyPair;
let rotatedKey: CryptoKeyPair;
let appKey: CryptoKeyPair;
let jwk: JsonWebKey;
let rotatedJwk: JsonWebKey;

test.beforeAll(async () => {
  const algorithm = { ...RS256, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  [accessKey, rotatedKey, appKey] = await Promise.all([
    crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']),
    crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']),
    crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']),
  ]);
  jwk = await crypto.subtle.exportKey('jwk', accessKey.publicKey);
  rotatedJwk = await crypto.subtle.exportKey('jwk', rotatedKey.publicKey);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', appKey.privateKey));
  const base64 = Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n');
  appConfig.privateKeyPem = `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----\n`;
});

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status });
}

function signingJwk(key = jwk, kid = 'original-key') {
  return { ...key, kid, alg: 'RS256', kty: 'RSA', use: 'sig' };
}

async function assertion(
  changes: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
  privateKey = accessKey.privateKey,
) {
  const signed = `${encodeJwtJson({ alg: 'RS256', kid: 'original-key', typ: 'JWT', ...header })}.${encodeJwtJson({
    iss: accessConfig.teamIssuer, aud: [accessConfig.audience], type: 'app',
    iat: seconds - 10, nbf: seconds - 10, exp: seconds + 900,
    email: accessConfig.ownerEmail, sub: accessConfig.ownerSubject, ...changes,
  })}`;
  const signature = await crypto.subtle.sign(RS256, privateKey, new TextEncoder().encode(signed));
  return `${signed}.${encodeBase64Url(new Uint8Array(signature))}`;
}

function accessRequest(token?: string, init: RequestInit = {}, url = `${origin}/api/executions`) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Cf-Access-Jwt-Assertion', token);
  return new Request(url, { ...init, headers });
}

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function mockFetch(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher: ServerFetch = async (input, init) => {
    const call = { url: String(input), init };
    calls.push(call);
    return handler(call);
  };
  return { calls, fetcher };
}

function accessFixture(
  config = accessConfig,
  updater: () => unknown = () => ({ keys: [signingJwk()] }),
  clock = () => NOW,
) {
  const mock = mockFetch(() => json(updater()));
  return { ...mock, authenticate: createAccessAuthenticator(config, mock.fetcher, clock) };
}

test.describe('Cloudflare Access server authorization', () => {
  test('verifies a signed owner assertion and uses only the configured JWKS endpoint', async () => {
    const { authenticate, calls } = accessFixture();
    expect(await authenticate(accessRequest(await assertion()))).toEqual({ authorized: true, subject: 'owner-subject' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${accessConfig.teamIssuer}/cdn-cgi/access/certs`);
    expect(calls[0].init).toMatchObject({ method: 'GET', redirect: 'error' });
    expect(new Headers(calls[0].init?.headers).has('Authorization')).toBe(false);
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
  });

  test('rejects missing assertions, cookies and spoofed identity headers without fetching keys', async () => {
    const { authenticate, calls } = accessFixture();
    expect(await authenticate(accessRequest(undefined, {
      headers: { Cookie: `CF_Authorization=${await assertion()}`, 'Cf-Access-Authenticated-User-Email': accessConfig.ownerEmail },
    }))).toEqual({ authorized: false, status: 401 });
    expect(calls).toHaveLength(0);
  });

  test('rejects changed payloads and signatures from a different private key', async () => {
    const { authenticate } = accessFixture();
    const token = await assertion();
    const parts = token.split('.');
    parts[1] = encodeJwtJson({ ...decodeJwtJson(parts[1]) as object, exp: seconds + 999 });
    for (const forged of [parts.join('.'), await assertion({}, {}, rotatedKey.privateKey)]) {
      expect(await authenticate(accessRequest(forged))).toEqual({ authorized: false, status: 401 });
    }
  });

  test('rejects untrusted issuers, audiences, service and global tokens', async () => {
    const { authenticate, calls } = accessFixture();
    for (const change of [
      { iss: 'https://attacker.example.test' }, { aud: ['b'.repeat(64)] },
      { aud: [accessConfig.audience, 42] }, { type: 'org' }, { email: undefined }, { sub: '' },
    ]) {
      expect(await authenticate(accessRequest(await assertion(change)))).toEqual({ authorized: false, status: 401 });
    }
    expect(calls).toHaveLength(0);
  });

  test('rejects expired, not-yet-valid and malformed numeric claims', async () => {
    const { authenticate, calls } = accessFixture();
    for (const change of [
      { exp: seconds }, { nbf: seconds + 1 }, { iat: seconds + 1 },
      { exp: String(seconds + 100) }, { exp: seconds + 0.5 }, { nbf: undefined },
    ]) {
      expect(await authenticate(accessRequest(await assertion(change)))).toEqual({ authorized: false, status: 401 });
    }
    expect(calls).toHaveLength(0);
  });

  test('rejects algorithm confusion and token-supplied key locations', async () => {
    const { authenticate, calls } = accessFixture();
    for (const header of [
      { alg: 'none' }, { alg: 'HS256' }, { alg: 'RS512' },
      { jku: 'https://attacker.example.test/keys' }, { jwk }, { crit: ['b64'], b64: false },
    ]) {
      expect(await authenticate(accessRequest(await assertion({}, header)))).toEqual({ authorized: false, status: 401 });
    }
    expect(calls).toHaveLength(0);
  });

  test('rejects malformed, noncanonical and oversized assertions', async () => {
    const { authenticate, calls } = accessFixture();
    for (const token of ['x.y.z', 'one.two', 'a'.repeat(12_289), `${await assertion()}=`]) {
      expect(await authenticate(accessRequest(token))).toEqual({ authorized: false, status: 401 });
    }
    expect(calls).toHaveLength(0);
  });

  test('denies other verified identities and mismatched signed subjects', async () => {
    const { authenticate } = accessFixture();
    for (const changes of [{ email: 'other@example.test' }, { sub: 'other-subject' }]) {
      expect(await authenticate(accessRequest(await assertion(changes)))).toEqual({ authorized: false, status: 403 });
    }
  });

  test('checks authorization on every request rather than caching a session decision', async () => {
    const { authenticate, calls } = accessFixture();
    expect((await authenticate(accessRequest(await assertion()))).authorized).toBe(true);
    expect(await authenticate(accessRequest(await assertion({ email: 'other@example.test' })))).toEqual({ authorized: false, status: 403 });
    expect(await authenticate(accessRequest())).toEqual({ authorized: false, status: 401 });
    expect(calls).toHaveLength(1);
  });

  test('supports key rotation without repeated unknown-key fetches', async () => {
    let now = NOW;
    let keys = [signingJwk()];
    const { authenticate, calls } = accessFixture(accessConfig, () => ({ keys }), () => now);
    expect((await authenticate(accessRequest(await assertion()))).authorized).toBe(true);
    const rotated = await assertion({}, { kid: 'rotated-key' }, rotatedKey.privateKey);
    expect(await authenticate(accessRequest(rotated))).toEqual({ authorized: false, status: 401 });
    expect(calls).toHaveLength(1);
    keys = [signingJwk(rotatedJwk, 'rotated-key')];
    now += 30_000;
    expect((await authenticate(accessRequest(rotated))).authorized).toBe(true);
    expect(calls).toHaveLength(2);
    expect(await authenticate(accessRequest(await assertion()))).toEqual({ authorized: false, status: 401 });
    expect(calls).toHaveLength(2);
  });

  test('fails closed on malformed keys, network failure and expired-cache refresh failure', async () => {
    let now = NOW;
    let response: unknown = { keys: [signingJwk()] };
    const { authenticate } = accessFixture(accessConfig, () => response, () => now);
    const token = await assertion();
    expect((await authenticate(accessRequest(token))).authorized).toBe(true);
    now += 300_000;
    response = { keys: [] };
    expect(await authenticate(accessRequest(token))).toEqual({ authorized: false, status: 503 });
    const failure = createAccessAuthenticator(accessConfig, async () => { throw Error('upstream details'); }, () => NOW);
    expect(await failure(accessRequest(token))).toEqual({ authorized: false, status: 503 });
    for (const keys of [
      [signingJwk(), signingJwk()], [{ ...signingJwk(), alg: 'HS256' }], [{ ...signingJwk(), n: 'invalid' }],
    ]) {
      expect(await accessFixture(accessConfig, () => ({ keys })).authenticate(accessRequest(token)))
        .toEqual({ authorized: false, status: 503 });
    }
  });

  test('rejects invalid server configuration rather than accepting caller-supplied identity', async () => {
    const token = await assertion();
    for (const changes of [
      { ownerEmail: '' }, { ownerSubject: '' }, { teamIssuer: 'https://evil.example.test' },
      { teamIssuer: `${accessConfig.teamIssuer}/redirect` }, { audience: '' },
    ]) {
      const { authenticate, calls } = accessFixture({ ...accessConfig, ...changes });
      expect(await authenticate(accessRequest(token))).toEqual({ authorized: false, status: 503 });
      expect(calls).toHaveLength(0);
    }
  });
});

function postInit(body: string | ReadableStream = JSON.stringify(functional), headers: Record<string, string> = {}): RequestInit {
  // Node's Request requires duplex for a streamed body; not part of browser input.
  return {
    method: 'POST', body, duplex: 'half',
    headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json',
      [SELF_SERVICE_CSRF_HEADER]: SELF_SERVICE_CSRF_VALUE, ...headers },
  } as RequestInit;
}

test.describe('Protected request boundary', () => {
  test('requires authentication for reads and mutations, including direct API requests', async () => {
    const guard = createRequestGuard(origin, accessFixture().authenticate);
    for (const request of [accessRequest(), accessRequest(undefined, { method: 'HEAD' }), accessRequest(undefined, postInit())]) {
      expect(await guard(request)).toEqual({ authorized: false, status: 401 });
    }
    expect((await guard(accessRequest(await assertion()))).authorized).toBe(true);
    expect(await authorizeJsonMutation(accessRequest(await assertion(), postInit()), guard))
      .toEqual({ authorized: true, subject: 'owner-subject', body: functional });
  });

  test('rejects alternate hosts, HTTP and unsupported methods before authenticating', async () => {
    const { authenticate, calls } = accessFixture();
    const guard = createRequestGuard(origin, authenticate);
    for (const url of ['https://preview.example.test/api/executions', 'http://execution.example.test/api/executions']) {
      expect(await guard(accessRequest(await assertion(), {}, url))).toEqual({ authorized: false, status: 403 });
    }
    for (const method of ['OPTIONS', 'PUT', 'DELETE', 'PATCH']) {
      expect(await guard(accessRequest(await assertion(), { method }))).toEqual({ authorized: false, status: 405 });
    }
    expect(calls).toHaveLength(0);
  });

  test('rejects missing or cross-origin mutation signals even with a valid owner assertion', async () => {
    const { authenticate, calls } = accessFixture();
    const guard = createRequestGuard(origin, authenticate);
    const token = await assertion();
    for (const changes of [
      { Origin: 'https://attacker.example.test' }, { Origin: 'null' },
      { Origin: `${origin}.attacker.example.test` }, { 'Sec-Fetch-Site': 'same-site' },
      { 'Sec-Fetch-Site': 'cross-site' }, { [SELF_SERVICE_CSRF_HEADER]: '' },
    ] as Array<Record<string, string>>) {
      expect(await guard(accessRequest(token, postInit(undefined, changes)))).toEqual({ authorized: false, status: 403 });
    }
    const request = accessRequest(token, postInit());
    request.headers.delete('Origin');
    expect(await guard(request)).toEqual({ authorized: false, status: 403 });
    const noHeader = accessRequest(token, postInit());
    noHeader.headers.delete(SELF_SERVICE_CSRF_HEADER);
    expect(await guard(noHeader)).toEqual({ authorized: false, status: 403 });
    expect(calls).toHaveLength(0);
  });

  test('rejects simple form submissions, incorrect media types and oversized declared JSON', async () => {
    const { authenticate, calls } = accessFixture();
    const guard = createRequestGuard(origin, authenticate);
    const token = await assertion();
    for (const mediaType of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data']) {
      expect(await guard(accessRequest(token, postInit(undefined, { 'Content-Type': mediaType }))))
        .toEqual({ authorized: false, status: 415 });
    }
    expect(await guard(accessRequest(token, postInit(undefined, { 'Content-Length': String(SELF_SERVICE_JSON_LIMIT + 1) }))))
      .toEqual({ authorized: false, status: 400 });
    expect(calls).toHaveLength(0);
  });

  test('bounds actual JSON bytes and rejects malformed or missing bodies after authorization', async () => {
    const guard = createRequestGuard(origin, accessFixture().authenticate);
    const token = await assertion();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(SELF_SERVICE_JSON_LIMIT + 1)); },
      cancel() { cancelled = true; },
    });
    expect(await authorizeJsonMutation(accessRequest(token, postInit(stream, { 'Content-Length': '1' })), guard))
      .toEqual({ authorized: false, status: 400 });
    expect(cancelled).toBe(true);
    for (const body of ['', '{', 'x'.repeat(SELF_SERVICE_JSON_LIMIT + 1)]) {
      expect(await authorizeJsonMutation(accessRequest(token, postInit(body)), guard))
        .toEqual({ authorized: false, status: 400 });
    }
    expect(await authorizeJsonMutation(accessRequest(token), guard)).toEqual({ authorized: false, status: 405 });
  });

  test('fails closed on invalid origin configuration and authentication exceptions', async () => {
    const { authenticate, calls } = accessFixture();
    expect(await createRequestGuard(`${origin}/`, authenticate)(accessRequest(await assertion())))
      .toEqual({ authorized: false, status: 503 });
    expect(calls).toHaveLength(0);
    expect(await createRequestGuard(origin, async () => { throw Error('private upstream error'); })(accessRequest()))
      .toEqual({ authorized: false, status: 503 });
  });
});

function installationResponse(changes: Record<string, unknown> = {}, now = NOW): Response {
  return json({
    token: secretToken, expires_at: new Date(now + 3_600_000).toISOString(),
    permissions: { actions: 'write', contents: 'read', metadata: 'read' },
    repositories: [{ id: SELF_SERVICE_REPOSITORY_ID }], ...changes,
  }, 201);
}

function dispatchResponse(): Response {
  return json({ workflow_run_id: Number(runId), run_url: 'https://untrusted.example.test', html_url: 'https://untrusted.example.test' });
}

function runResponse(changes: Record<string, unknown> = {}): Response {
  return json({
    id: Number(runId), run_attempt: 1, head_sha: 'b'.repeat(40),
    repository: { id: SELF_SERVICE_REPOSITORY_ID }, head_repository: { id: SELF_SERVICE_REPOSITORY_ID },
    display_title: `Self-service ${reservationId}`, actor: { login: appConfig.actor, type: 'Bot' },
    head_branch: 'main', event: 'workflow_dispatch', path: '.github/workflows/targeted-functional.yml',
    status: 'queued', conclusion: null, ...changes,
  });
}

function githubFixture(
  handler: (call: Call) => Response | Promise<Response> = () => dispatchResponse(),
  mint: () => Response = () => installationResponse(),
  clock: () => number = () => NOW,
  config = appConfig,
) {
  const mock = mockFetch(call => call.url === installationUrl ? mint() : handler(call));
  return { ...mock, client: createGitHubAppClient(config, mock.fetcher, clock) };
}

function requestBody(call: Call): unknown {
  return JSON.parse(String(call.init?.body));
}

test.describe('GitHub App server client', () => {
  test('signs an expiring RS256 app JWT and requests exactly repository-scoped permissions', async () => {
    const { client, calls } = githubFixture();
    expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'accepted', runId, workflowUrl: runUrl });
    expect(calls).toHaveLength(2);
    const mint = calls[0];
    expect(mint.url).toBe(installationUrl);
    expect(requestBody(mint)).toEqual({
      repository_ids: [SELF_SERVICE_REPOSITORY_ID], permissions: { actions: 'write', contents: 'read' },
    });
    const headers = new Headers(mint.init?.headers);
    const [header, payload, signature] = headers.get('Authorization')!.slice(7).split('.');
    expect(decodeJwtJson(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decodeJwtJson(payload)).toEqual({ iss: appConfig.clientId, iat: seconds - 60, exp: seconds + 540 });
    expect(await crypto.subtle.verify(RS256, appKey.publicKey, decodeBase64Url(signature),
      new TextEncoder().encode(`${header}.${payload}`))).toBe(true);
    for (const call of calls) {
      expect(call.init?.redirect).toBe('error');
      expect(call.init?.signal).toBeInstanceOf(AbortSignal);
      expect(new Headers(call.init?.headers).get('X-GitHub-Api-Version')).toBe(GITHUB_API_VERSION);
    }
    expect(new Headers(calls[1].init?.headers).get('Authorization')).toBe(`Bearer ${secretToken}`);
    expect(JSON.stringify(client)).not.toContain(secretToken);
    expect(JSON.stringify(client)).not.toContain('PRIVATE KEY');
  });

  test('maps all 25 catalogue requests to only their fixed main workflow and inputs', async () => {
    const { client, calls } = githubFixture();
    const requests = [
      ...listFunctionalSelections().map(({ selection }) => ({ requestVersion: 1, kind: 'functional', selection })),
      ...['chrome', 'edge', 'firefox'].flatMap(browser =>
        ['homepage', 'customer-profile-persistence', 'customer-profile-integrity'].map(scenario =>
          ({ requestVersion: 1, kind: 'browserstack', browser, scenario }))),
      { requestVersion: 1, kind: 'performance' }, { requestVersion: 1, kind: 'full-regression' },
    ];
    for (const request of requests) {
      const result = validateExecutionRequest(request);
      if (!result.valid) throw Error('Invalid fixture');
      expect(await client.dispatch(request, reservationId)).toEqual({ kind: 'accepted', runId, workflowUrl: runUrl });
      const last = calls.at(-1)!;
      expect(last.url).toBe(`${repoApi}/actions/workflows/${result.dispatch.workflowId}/dispatches`);
      expect(requestBody(last)).toEqual({ ref: 'main', inputs: { ...result.dispatch.inputs, self_service_id: reservationId } });
    }
    expect(calls).toHaveLength(26);
    expect(calls.filter(call => call.url === installationUrl)).toHaveLength(1);
  });

  test('never forwards supplied refs, repositories, workflow names or arbitrary inputs', async () => {
    const { client, calls } = githubFixture();
    for (const input of [
      null, { ...functional, ref: 'feature' }, { ...functional, repository: 'other/repo' },
      { ...functional, workflowId: 'pages.yml' }, { ...functional, inputs: { grep: '.*' } },
      { ...functional, selection: '../../pages.yml' },
    ]) {
      expect(await client.dispatch(input, reservationId)).toEqual({ kind: 'rejected', reason: 'invalid-request' });
    }
    expect(calls).toHaveLength(0);
  });

  test('rejects invalid app configuration and keys without sending API requests', async () => {
    for (const changes of [
      { installationId: '../access_tokens' }, { installationId: '9007199254740993' },
      { clientId: '' }, { privateKeyPem: 'not a key' }, { privateKeyPem: '-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----' },
    ]) {
      const { client, calls } = githubFixture(undefined, undefined, undefined, { ...appConfig, ...changes });
      expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'unavailable', reason: 'installation-unavailable' });
      expect(calls).toHaveLength(0);
    }
  });

  test('rejects installation responses granting broader or different repository access', async () => {
    for (const changes of [
      { permissions: { actions: 'write', contents: 'write' } },
      { permissions: { actions: 'write', contents: 'read', administration: 'write' } },
      { permissions: { actions: 'read', contents: 'read' } },
      { repositories: [{ id: 42 }] }, { repositories: [{ id: SELF_SERVICE_REPOSITORY_ID }, { id: 42 }] },
      { repositories: undefined }, { token: 'has whitespace' }, { expires_at: new Date(NOW).toISOString() },
      { expires_at: new Date(NOW + 86_400_000).toISOString() },
    ]) {
      const { client, calls } = githubFixture(undefined, () => installationResponse(changes));
      expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'unavailable', reason: 'installation-unavailable' });
      expect(calls).toHaveLength(1);
    }
  });

  test('keeps installation failure separate from potentially dispatched execution', async () => {
    const { client, calls } = githubFixture(undefined, () => json({ message: secretToken }, 403));
    expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'unavailable', reason: 'installation-unavailable' });
    expect(calls).toHaveLength(1);
    const transport = createGitHubAppClient(appConfig, async () => { throw Error(secretToken); }, () => NOW);
    expect(await transport.dispatch(functional, reservationId)).toEqual({ kind: 'unavailable', reason: 'installation-unavailable' });
  });

  test('refreshes an expiring installation token before another operation', async () => {
    let now = NOW;
    const { client, calls } = githubFixture(undefined, () => installationResponse({}, now), () => now);
    expect((await client.dispatch(functional, reservationId)).kind).toBe('accepted');
    now += 3_500_000;
    expect((await client.dispatch(functional, reservationId)).kind).toBe('accepted');
    expect(calls.filter(call => call.url === installationUrl)).toHaveLength(1);
    now += 90_000;
    expect((await client.dispatch(functional, reservationId)).kind).toBe('accepted');
    expect(calls.filter(call => call.url === installationUrl)).toHaveLength(2);
  });

  test('distinguishes definite rejection from uncertainty without retrying dispatch', async () => {
    for (const status of [400, 401, 403, 404, 422, 429]) {
      const { client, calls } = githubFixture(() => json({ error: secretToken }, status));
      expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'rejected', reason: 'github-rejected' });
      expect(calls).toHaveLength(2);
    }
    for (const status of [202, 204, 302, 408, 500, 503]) {
      const { client, calls } = githubFixture(() => new Response(null, { status }));
      expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'uncertain' });
      expect(calls).toHaveLength(2);
    }
  });

  test('preserves uncertainty for malformed or missing run identifiers and transport failures', async () => {
    for (const response of [
      () => json({}), () => json({ workflow_run_id: '1' }),
      () => json({ workflow_run_id: 9_007_199_254_740_992 }), () => json({ workflow_run_id: 0 }),
      () => new Response('not-json'), () => new Response('a'.repeat(128 * 1024 + 1)),
      () => { throw Error(secretToken); },
    ]) {
      const { client, calls } = githubFixture(response);
      expect(await client.dispatch(functional, reservationId)).toEqual({ kind: 'uncertain' });
      expect(calls).toHaveLength(2);
    }
  });

  test('reads only authoritative run provenance and keeps workflow conclusion separate from evidence', async () => {
    let changes: Record<string, unknown> = {};
    const { client, calls } = githubFixture(() => runResponse(changes));
    expect(await client.getRun(functional, runId, reservationId)).toEqual({
      kind: 'available', run: { runId, attempt: 1, headSha: 'b'.repeat(40), workflowUrl: runUrl, status: 'queued', conclusion: null },
    });
    expect(calls.at(-1)?.url).toBe(`${repoApi}/actions/runs/${runId}/attempts/1`);
    expect(calls.at(-1)?.init?.method).toBe('GET');
    changes = { status: 'completed', conclusion: 'failure', run_attempt: 2, path: '.github/workflows/targeted-functional.yml@refs/heads/main', evidence: 'untrusted' };
    expect(await client.getRun(functional, runId, reservationId, 2)).toEqual({
      kind: 'available', run: { runId, attempt: 2, headSha: 'b'.repeat(40), workflowUrl: runUrl, status: 'completed', conclusion: 'failure' },
    });
  });

  test('rejects mismatched run identities, wrong workflows, branches, forks and unsupported states', async () => {
    for (const changes of [
      { id: 42 }, { run_attempt: 0 }, { head_branch: 'feature' }, { event: 'push' },
      { repository: { id: 42 } }, { head_repository: { id: 42 } }, { head_repository: null },
      { path: '.github/workflows/pages.yml' }, { head_sha: 'not-a-revision' },
      { status: 'completed', conclusion: null }, { status: 'unknown' },
      { status: 'queued', conclusion: 'success' }, { status: 'completed', conclusion: 'unknown' },
    ]) {
      const { client } = githubFixture(() => runResponse(changes));
      expect(await client.getRun(functional, runId, reservationId)).toEqual({ kind: 'unavailable' });
    }
    const { client, calls } = githubFixture();
    for (const id of ['../runs', '0', '01', '9007199254740993']) {
      expect(await client.getRun(functional, id, reservationId)).toEqual({ kind: 'unavailable' });
    }
    expect(calls).toHaveLength(0);
  });

  test('returns a minimal unavailable result for run lookup errors and revokes cached credentials on 401', async () => {
    let rejected = true;
    const { client, calls } = githubFixture(() => rejected ? json({ error: secretToken }, 401) : runResponse());
    expect(await client.getRun(functional, runId, reservationId)).toEqual({ kind: 'unavailable' });
    rejected = false;
    expect((await client.getRun(functional, runId, reservationId)).kind).toBe('available');
    expect(calls.filter(call => call.url === installationUrl)).toHaveLength(2);
  });
});

test('recovers only the exact server correlation from the dedicated bot in a complete bounded list', async () => {
  const candidate = {
    id: Number(runId), display_title: `Self-service ${reservationId}`,
    actor: { login: appConfig.actor, type: 'Bot' }, repository: { id: SELF_SERVICE_REPOSITORY_ID },
    head_repository: { id: SELF_SERVICE_REPOSITORY_ID }, head_branch: 'main', event: 'workflow_dispatch',
    path: '.github/workflows/targeted-functional.yml', created_at: new Date(NOW).toISOString(),
  };
  const { client, calls } = githubFixture(() => json({ total_count: 2, workflow_runs: [candidate, { ...candidate, id: 42, display_title: 'Unrelated' }] }));
  expect(await client.reconcile(functional, reservationId, NOW)).toEqual({ kind: 'matched', runId });
  const url = new URL(calls.at(-1)!.url);
  expect(url.pathname).toBe(`/repos/${SELF_SERVICE_REPOSITORY}/actions/workflows/targeted-functional.yml/runs`);
  expect(url.searchParams.get('branch')).toBe('main');
  expect(url.searchParams.get('event')).toBe('workflow_dispatch');
  expect(url.searchParams.get('actor')).toBe(appConfig.actor);
  expect(calls.at(-1)?.init?.method).toBe('GET');
  expect(calls).toHaveLength(2);
});

test('never accepts an absent, ambiguous, incomplete, misattributed or out-of-window reconciliation', async () => {
  const candidate = {
    id: Number(runId), display_title: `Self-service ${reservationId}`,
    actor: { login: appConfig.actor, type: 'Bot' }, repository: { id: SELF_SERVICE_REPOSITORY_ID },
    head_repository: { id: SELF_SERVICE_REPOSITORY_ID }, head_branch: 'main', event: 'workflow_dispatch',
    path: '.github/workflows/targeted-functional.yml', created_at: new Date(NOW).toISOString(),
  };
  for (const body of [
    { total_count: 0, workflow_runs: [] },
    { total_count: 2, workflow_runs: [candidate] },
    { total_count: 2, workflow_runs: [candidate, { ...candidate, id: 42 }] },
    ...[
      { actor: { login: 'owner', type: 'User' } }, { head_branch: 'feature' }, { event: 'push' },
      { head_repository: { id: 42 } }, { path: '.github/workflows/pages.yml' },
      { created_at: new Date(NOW - 300_000).toISOString() },
    ].map(change => ({ total_count: 1, workflow_runs: [{ ...candidate, ...change }] })),
  ]) {
    const { client, calls } = githubFixture(() => json(body));
    expect(await client.reconcile(functional, reservationId, NOW)).toEqual({ kind: 'unavailable' });
    expect(calls).toHaveLength(2);
  }
});

test('requires a valid server correlation on dispatch and verifies it on pinned run inspection', async () => {
  const { client, calls } = githubFixture(() => runResponse({ display_title: 'Unrelated' }));
  expect(await client.dispatch(functional, 'not-a-correlation')).toEqual({ kind: 'rejected', reason: 'invalid-request' });
  expect(await client.reconcile(functional, 'not-a-correlation', NOW)).toEqual({ kind: 'unavailable' });
  expect(await client.getRun(functional, runId, 'not-a-correlation')).toEqual({ kind: 'unavailable' });
  expect(calls).toHaveLength(0);
  expect(await client.getRun(functional, runId, reservationId)).toEqual({ kind: 'unavailable' });
  expect(calls.at(-1)?.url).toBe(`${repoApi}/actions/runs/${runId}/attempts/1`);
});
