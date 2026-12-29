import { validateExecutionRequest, type SelfServiceDispatch } from './execution-contract';
import { correlationTitle, isReservationId } from './correlation';
import { encodeBase64Url, encodeJwtJson, RS256 } from './server-crypto';
import { positiveId, readBoundedJson, record, type ServerFetch, UPSTREAM_TIMEOUT_MS } from './server-http';

export const SELF_SERVICE_REPOSITORY = 'AndrewDobbinsQA/playwright-automation';
export const SELF_SERVICE_REPOSITORY_ID = 1466991328;
export const GITHUB_API_VERSION = '2026-03-10';

const API = 'https://api.github.com';
const REPO_API = `/repos/${SELF_SERVICE_REPOSITORY}`;
const RESPONSE_LIMIT = 128 * 1024;
const PERMISSIONS = Object.freeze({ actions: 'write', contents: 'read' } as const);
const DEFINITE_REJECTIONS = new Set([400, 401, 403, 404, 422, 429]);

export interface GitHubAppConfiguration {
  clientId: string;
  installationId: string;
  /** Exact login of the dedicated GitHub App bot. */
  actor: string;
  /** Unencrypted PKCS#8 PEM supplied by Workers secret binding only. */
  privateKeyPem: string;
}

export type DispatchResult =
  | { kind: 'accepted'; runId: string; workflowUrl: string }
  | { kind: 'rejected'; reason: 'invalid-request' | 'github-rejected' }
  | { kind: 'unavailable'; reason: 'installation-unavailable' }
  | { kind: 'uncertain' };

const activeStatuses = ['queued', 'requested', 'waiting', 'pending', 'in_progress'] as const;
const conclusions = [
  'success', 'failure', 'cancelled', 'skipped', 'timed_out', 'action_required',
  'neutral', 'stale', 'startup_failure',
] as const;
type ActiveStatus = typeof activeStatuses[number];
type Conclusion = typeof conclusions[number];

export type WorkflowRun = {
  runId: string;
  attempt: number;
  headSha: string;
  workflowUrl: string;
} & (
  { status: ActiveStatus; conclusion: null } |
  { status: 'completed'; conclusion: Conclusion }
);

export type ReconciliationResult =
  | { kind: 'matched'; runId: string }
  | { kind: 'unavailable' };

export type WorkflowRunResult =
  | { kind: 'available'; run: WorkflowRun }
  | { kind: 'unavailable' };

function workflowUrl(runId: string): string {
  return `https://github.com/${SELF_SERVICE_REPOSITORY}/actions/runs/${runId}`;
}

function canonicalId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && positiveId(Number(value)) && String(Number(value)) === value;
}

function validConfig(config: GitHubAppConfiguration): boolean {
  return /^[A-Za-z0-9]{1,128}$/.test(config.clientId) &&
    canonicalId(config.installationId) && /^[a-z0-9][a-z0-9-]{0,99}\[bot\]$/.test(config.actor) &&
    typeof config.privateKeyPem === 'string' && config.privateKeyPem.length <= 16_384;
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const match = /^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+?)\s+-----END PRIVATE KEY-----$/.exec(pem.trim());
  if (!match) throw new Error('Expected PKCS#8 private key');
  const bytes = Uint8Array.from(atob(match[1].replace(/\s/g, '')), char => char.charCodeAt(0));
  try {
    const key = await crypto.subtle.importKey('pkcs8', bytes, RS256, false, ['sign']);
    if ((key.algorithm as RsaKeyAlgorithm).modulusLength < 2048) throw new Error('Weak signing key');
    return key;
  } finally {
    bytes.fill(0);
  }
}

interface InstallationToken {
  token: string;
  expiresAt: number;
}

function restrictedPermissions(value: unknown): boolean {
  const permissions = record(value);
  return !!permissions && permissions.actions === PERMISSIONS.actions &&
    permissions.contents === PERMISSIONS.contents &&
    Object.entries(permissions).every(([key, level]) =>
      Object.hasOwn(PERMISSIONS, key) || (key === 'metadata' && level === 'read'));
}

/** The only outbound Actions operations exposed by this adapter are fixed
 * catalogue dispatch and inspection of an already associated run. The caller
 * must authenticate/authorize, reserve capacity and persist identities before
 * dispatch or polling. No browser-facing route is exposed by this module.
 */
export function createGitHubAppClient(
  configuration: GitHubAppConfiguration,
  fetcher: ServerFetch = fetch,
  clock: () => number = Date.now,
) {
  const config = { ...configuration };
  let signingKey: CryptoKey | undefined;
  let installation: InstallationToken | undefined;

  // All paths originate in this module, never in an incoming URL or body.
  async function githubRequest(path: string, token: string, body?: object): Promise<Response> {
    return fetcher(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'error',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
        'User-Agent': 'playwright-automation-self-service',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  }

  async function appJwt(): Promise<string> {
    if (!validConfig(config)) throw new Error('Invalid GitHub App configuration');
    signingKey ??= await importPrivateKey(config.privateKeyPem);
    const now = Math.floor(clock() / 1000);
    const signed = `${encodeJwtJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJwtJson({
      iss: config.clientId, iat: now - 60, exp: now + 540,
    })}`;
    const signature = await crypto.subtle.sign(RS256, signingKey, new TextEncoder().encode(signed));
    return `${signed}.${encodeBase64Url(new Uint8Array(signature))}`;
  }

  async function installationToken(): Promise<string> {
    if (installation && installation.expiresAt > clock() + 60_000) return installation.token;
    installation = undefined;
    const response = await githubRequest(`/app/installations/${config.installationId}/access_tokens`,
      await appJwt(), { repository_ids: [SELF_SERVICE_REPOSITORY_ID], permissions: PERMISSIONS });
    if (response.status !== 201) throw new Error('Installation unavailable');
    const payload = record(await readBoundedJson(response, RESPONSE_LIMIT));
    const expiresAt = typeof payload?.expires_at === 'string' ? Date.parse(payload.expires_at) : NaN;
    const now = clock();
    if (!payload || typeof payload.token !== 'string' ||
        !/^[A-Za-z0-9._-]{1,16384}$/.test(payload.token) ||
        !Number.isFinite(expiresAt) || expiresAt <= now + 60_000 || expiresAt > now + 3_660_000 ||
        !restrictedPermissions(payload.permissions) ||
        !Array.isArray(payload.repositories) || payload.repositories.length !== 1 ||
        record(payload.repositories[0])?.id !== SELF_SERVICE_REPOSITORY_ID) {
      throw new Error('Invalid installation token response');
    }
    installation = { token: payload.token, expiresAt };
    return installation.token;
  }

  function invalidateOnUnauthorized(response: Response): void {
    if (response.status === 401) installation = undefined;
  }

  async function dispatch(input: unknown, reservationId: string): Promise<DispatchResult> {
    const validation = validateExecutionRequest(input);
    if (!validation.valid || !isReservationId(reservationId)) return { kind: 'rejected', reason: 'invalid-request' };
    const { workflowId, ref, inputs } = validation.dispatch;
    let token: string;
    try {
      token = await installationToken();
    } catch {
      // No dispatch operation has been sent.
      return { kind: 'unavailable', reason: 'installation-unavailable' };
    }
    try {
      // With API version 2026-03-10 a 200 includes the authoritative run ID.
      // Never retry this non-idempotent request or select the latest run.
      const response = await githubRequest(`${REPO_API}/actions/workflows/${workflowId}/dispatches`,
        token, { ref, inputs: { ...inputs, self_service_id: reservationId } });
      invalidateOnUnauthorized(response);
      if (DEFINITE_REJECTIONS.has(response.status)) return { kind: 'rejected', reason: 'github-rejected' };
      if (response.status !== 200) return { kind: 'uncertain' };
      const payload = record(await readBoundedJson(response, RESPONSE_LIMIT));
      if (!positiveId(payload?.workflow_run_id)) return { kind: 'uncertain' };
      const runId = String(payload.workflow_run_id);
      // Derive URLs rather than trusting links returned by an upstream.
      return { kind: 'accepted', runId, workflowUrl: workflowUrl(runId) };
    } catch {
      // Transport errors, timeouts or an unreadable response may conceal
      // a successfully created run. Keep the reservation for reconciliation.
      return { kind: 'uncertain' };
    }
  }

  function matchesIdentity(payload: Record<string, unknown>, dispatch: SelfServiceDispatch, reservationId: string): boolean {
    const path = `.github/workflows/${dispatch.workflowId}`;
    const actor = record(payload.actor);
    return record(payload.repository)?.id === SELF_SERVICE_REPOSITORY_ID &&
      record(payload.head_repository)?.id === SELF_SERVICE_REPOSITORY_ID &&
      payload.head_branch === dispatch.ref && payload.event === 'workflow_dispatch' &&
      (payload.path === path || payload.path === `${path}@refs/heads/main`) &&
      payload.display_title === correlationTitle(reservationId) &&
      actor?.login === config.actor && actor.type === 'Bot';
  }

  // Positive reconciliation only. Even an empty successful search is not proof
  // that a dispatch never happened; the durable reservation remains active.
  async function reconcile(input: unknown, reservationId: string, reservedAt: number): Promise<ReconciliationResult> {
    const validation = validateExecutionRequest(input);
    if (!validation.valid || !isReservationId(reservationId) ||
        !Number.isSafeInteger(reservedAt) || reservedAt < 0 || reservedAt > clock()) return { kind: 'unavailable' };
    try {
      const query = new URLSearchParams({
        branch: validation.dispatch.ref, event: 'workflow_dispatch', actor: config.actor,
        created: `>=${new Date(Math.max(0, reservedAt - 60_000)).toISOString()}`, per_page: '30',
      });
      const response = await githubRequest(`${REPO_API}/actions/workflows/${validation.dispatch.workflowId}/runs?${query}`,
        await installationToken());
      invalidateOnUnauthorized(response);
      if (response.status !== 200) return { kind: 'unavailable' };
      const payload = record(await readBoundedJson(response, 1024 * 1024));
      // Don't infer uniqueness when the bounded list is incomplete or paginated.
      if (!payload || !Array.isArray(payload.workflow_runs) ||
          payload.total_count !== payload.workflow_runs.length || payload.workflow_runs.length > 30) return { kind: 'unavailable' };
      const matches = payload.workflow_runs.map(record).filter(run => run?.display_title === correlationTitle(reservationId));
      if (matches.length !== 1) return { kind: 'unavailable' };
      const match = matches[0]!;
      const createdAt = typeof match.created_at === 'string' ? Date.parse(match.created_at) : NaN;
      if (!positiveId(match.id) || !matchesIdentity(match, validation.dispatch, reservationId) ||
          !Number.isFinite(createdAt) || createdAt < reservedAt - 60_000 || createdAt > clock() + 60_000) {
        return { kind: 'unavailable' };
      }
      return { kind: 'matched', runId: String(match.id) };
    } catch {
      return { kind: 'unavailable' };
    }
  }

  async function getRun(input: unknown, runId: string, reservationId: string, attempt = 1): Promise<WorkflowRunResult> {
    const validation = validateExecutionRequest(input);
    if (!validation.valid || !canonicalId(runId) || !isReservationId(reservationId) ||
        !positiveId(attempt)) return { kind: 'unavailable' };
    try {
      const response = await githubRequest(`${REPO_API}/actions/runs/${runId}/attempts/${attempt}`, await installationToken());
      invalidateOnUnauthorized(response);
      if (response.status !== 200) return { kind: 'unavailable' };
      const payload = record(await readBoundedJson(response, RESPONSE_LIMIT));
      if (!payload || payload.id !== Number(runId) || payload.run_attempt !== attempt ||
          !matchesIdentity(payload, validation.dispatch, reservationId) ||
          typeof payload.head_sha !== 'string' || !/^[a-f0-9]{40}$/.test(payload.head_sha)) {
        return { kind: 'unavailable' };
      }
      const base = { runId, attempt, headSha: payload.head_sha, workflowUrl: workflowUrl(runId) };
      if (payload.status === 'completed' && conclusions.some(value => value === payload.conclusion)) {
        return { kind: 'available', run: { ...base, status: 'completed', conclusion: payload.conclusion as Conclusion } };
      }
      if (activeStatuses.some(value => value === payload.status) && payload.conclusion === null) {
        return { kind: 'available', run: { ...base, status: payload.status as ActiveStatus, conclusion: null } };
      }
      return { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  }

  return { dispatch, reconcile, getRun };
}
