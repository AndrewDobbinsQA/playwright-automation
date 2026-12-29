import { createServer, type IncomingMessage } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { buildSelfServiceAssets, consoleBuild } from './build-self-service-assets';
import { CONSOLE_ASSET_TYPES, createConsoleRouter } from '../../evidence/self-service/console-router';
import { createRequestGuard, SELF_SERVICE_JSON_LIMIT } from '../../evidence/self-service/request-security';
import { createSqliteReservationStore, type ReservationSqlStorage } from '../../evidence/self-service/sqlite-reservations';
import { createReservationService, type ReservationClient } from '../../evidence/self-service/reservations';
import type { WorkflowRun } from '../../evidence/self-service/github-app-client';

/** Separate loopback-only demonstration harness. No GitHub App client,
 * provider authentication, credentials, real deployment or external fetch.
 * SQLite state is ephemeral; all workflow observations are synthetic. */
const HOST = '127.0.0.1';
const PORT = 8768;
const ORIGIN = `http://${HOST}:${PORT}`;
const ROUTER_ORIGIN = 'https://local-console-preview.invalid';

export function createPreviewCoordinator(
  clock: () => number = Date.now,
  pauseSubmission: () => Promise<void> = async () => {},
) {
  const db = new DatabaseSync(':memory:');
  const storage: ReservationSqlStorage = {
    sql: { exec: (sql, ...args) => db.prepare(sql).all(...args as SQLInputValue[]) },
    transactionSync: callback => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const value = callback();
        db.exec('COMMIT');
        return value;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    sync: async () => {},
  };
  // Advance the demonstration on eligible provider observations, rather
  // than wall-clock time. The real coordinator still throttles each read.
  // This guarantees that a delayed browser poll cannot skip the simulated
  // running phase; live provider observations are never fabricated.
  const observations = new Map<string, number>();
  const client: ReservationClient = {
    dispatch: async () => {
      await pauseSubmission();
      const runId = String(observations.size + 1);
      observations.set(runId, 0);
      return { kind: 'accepted', runId, workflowUrl: '' };
    },
    getRun: async (_, runId, _reservationId, attempt) => {
      const count = observations.get(runId);
      if (count === undefined) return { kind: 'unavailable' };
      observations.set(runId, count + 1);
      const base = { runId, attempt, headSha: '0'.repeat(40), workflowUrl: '' };
      const run: WorkflowRun = count >= 2 ?
        { ...base, status: 'completed', conclusion: 'success' } :
        { ...base, status: count === 1 ? 'in_progress' : 'queued', conclusion: null };
      return { kind: 'available', run };
    },
    reconcile: async () => ({ kind: 'unavailable' }),
  };
  const service = createReservationService(createSqliteReservationStore(storage), client, undefined, clock);
  return {
    close: () => db.close(),
    async coordinate(path: '/start' | '/list' | '/detail', body: object): Promise<Response> {
      const input = body as { subject: string; key: string; request: unknown; id: string };
      if (path === '/start') return Response.json(await service.start(input.subject, input.key, input.request));
      if (path === '/list') return Response.json(service.list(input.subject));
      const row = await service.refresh(input.subject, input.id);
      return row ? Response.json({ reservation: row, publication: { kind: 'not-completed' } }) :
        Response.json({ error: 'not-found' }, { status: 404 });
    },
  };
}

// The real HTTP origin is checked before mapping it into the HTTPS-only
// router. This preview guard is never imported by the deployed Worker.
export function previewRequestAllowed(request: { host?: string; origin?: string; method?: string; url?: string }): boolean {
  return request.host === `${HOST}:${PORT}` &&
    typeof request.url === 'string' && request.url.startsWith('/') &&
    !request.url.startsWith('//') && !request.url.includes('\\') &&
    (request.method !== 'POST' || request.origin === ORIGIN);
}

async function boundedBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > SELF_SERVICE_JSON_LIMIT) throw Error('Oversized request');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

export function startPreview(): void {
  buildSelfServiceAssets();
  // A brief preview-only pause lets the operator see the immediate
  // submitting feedback before the simulated dispatch response arrives.
  const coordinator = createPreviewCoordinator(Date.now, () => new Promise(resolve => setTimeout(resolve, 1_200)));
  const handle = createConsoleRouter({
    mode: 'preview',
    guard: createRequestGuard(ROUTER_ORIGIN, async () => ({ authorized: true, subject: 'local-preview-owner' })),
    coordinate: coordinator.coordinate,
    asset: async request => {
      const path = new URL(request.url).pathname;
      if (!Object.hasOwn(CONSOLE_ASSET_TYPES, path)) return new Response(null, { status: 404 });
      return new Response(request.method === 'HEAD' ? null : readFileSync(join(consoleBuild, path)));
    },
  });
  const server = createServer(async (request, response) => {
    try {
      if (!previewRequestAllowed({ host: request.headers.host, origin: request.headers.origin, method: request.method, url: request.url })) {
        response.writeHead(403, { 'Cache-Control': 'no-store' }).end();
        return;
      }
      const headers = new Headers();
      for (const name of ['content-type', 'content-length', 'sec-fetch-site', 'x-self-service-request']) {
        const value = request.headers[name];
        if (typeof value === 'string') headers.set(name, value);
      }
      if (request.method === 'POST') headers.set('Origin', ROUTER_ORIGIN);
      const body = request.method === 'POST' ? await boundedBody(request) : undefined;
      const result = await handle(new Request(ROUTER_ORIGIN + request.url, {
        method: request.method, headers, body: body === undefined ? undefined : new Uint8Array(body),
      }));
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch {
      if (!response.headersSent) response.writeHead(400, { 'Cache-Control': 'no-store' });
      response.end();
    }
  });
  server.on('close', coordinator.close);
  server.listen(PORT, HOST, () => {
    console.log(`Local self-service console: ${ORIGIN}/`);
    console.log('Simulated workflow status only. No live dispatch, credentials or evidence publication.');
  });
}

if (require.main === module) startPreview();
