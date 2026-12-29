import { createGitHubAppClient } from './github-app-client';
import { createSqliteReservationStore, type ReservationSqlStorage } from './sqlite-reservations';
import { createReservationService, DEFAULT_EXECUTION_LIMITS, type ExecutionLimits } from './reservations';
import { createPublishedEvidenceReader } from './published-evidence';
import { readBoundedJson, record } from './server-http';

/** Bindings are private to the Worker/DO. No credential values belong in
 * wrangler configuration, public page assets, or state records. */
export interface ExecutionCoordinatorEnv {
  GITHUB_APP_CLIENT_ID: string;
  GITHUB_APP_INSTALLATION_ID: string;
  GITHUB_APP_ACTOR: string;
  GITHUB_APP_PRIVATE_KEY: string;
  SELF_SERVICE_DAILY_LIMIT?: string;
  SELF_SERVICE_BROWSERSTACK_DAILY_LIMIT?: string;
  SELF_SERVICE_DISPATCH_INTERVAL_SECONDS?: string;
}

function configuredInteger(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new Error('Invalid execution limit configuration');
  return Number(value);
}

export function coordinatorLimits(env: ExecutionCoordinatorEnv): ExecutionLimits {
  return {
    daily: configuredInteger(env.SELF_SERVICE_DAILY_LIMIT, DEFAULT_EXECUTION_LIMITS.daily),
    browserStackDaily: configuredInteger(env.SELF_SERVICE_BROWSERSTACK_DAILY_LIMIT, DEFAULT_EXECUTION_LIMITS.browserStackDaily),
    dispatchIntervalMs: configuredInteger(env.SELF_SERVICE_DISPATCH_INTERVAL_SECONDS,
      DEFAULT_EXECUTION_LIMITS.dispatchIntervalMs / 1000) * 1000,
  };
}

function response(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** Internal binding-only Durable Object. The public Worker must authorize
 * every call first and supply the verified subject, never a browser-supplied
 * identity. Use a single named instance across all authorized operations.
 * This class is not deployed or independently routable in this stage.
 */
export class ExecutionCoordinator {
  private readonly service: ReturnType<typeof createReservationService>;
  private readonly evidence = createPublishedEvidenceReader();

  constructor(state: { storage: ReservationSqlStorage }, env: ExecutionCoordinatorEnv) {
    const store = createSqliteReservationStore(state.storage);
    const client = createGitHubAppClient({
      clientId: env.GITHUB_APP_CLIENT_ID, installationId: env.GITHUB_APP_INSTALLATION_ID,
      actor: env.GITHUB_APP_ACTOR, privateKeyPem: env.GITHUB_APP_PRIVATE_KEY,
    });
    this.service = createReservationService(store, client, coordinatorLimits(env));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return response({ error: 'method-not-allowed' }, 405);
    const path = new URL(request.url).pathname;
    if (!['/start', '/list', '/detail'].includes(path)) return response({ error: 'not-found' }, 404);
    let body: Record<string, unknown> | undefined;
    try {
      body = record(await readBoundedJson(request, 4096));
    } catch {
      return response({ error: 'invalid-request' }, 400);
    }
    if (!body || typeof body.subject !== 'string' || body.subject.length < 1 || body.subject.length > 256 ||
        body.subject.trim() !== body.subject) return response({ error: 'invalid-request' }, 400);
    try {
      switch (path) {
        case '/start':
          if (!exactKeys(body, ['subject', 'key', 'request']) || typeof body.key !== 'string') break;
          return response(await this.service.start(body.subject, body.key, body.request));
        case '/list':
          if (!exactKeys(body, ['subject'])) break;
          return response(this.service.list(body.subject));
        case '/detail': {
          if (!exactKeys(body, ['subject', 'id']) || typeof body.id !== 'string') break;
          const reservation = await this.service.refresh(body.subject, body.id);
          if (!reservation) return response({ error: 'not-found' }, 404);
          const publication = reservation.run ? await this.evidence(reservation.request, reservation.run) : { kind: 'not-completed' };
          return response({ reservation, publication });
        }
      }
      return response({ error: 'invalid-request' }, 400);
    } catch {
      return response({ error: 'unavailable' }, 503);
    }
  }
}
