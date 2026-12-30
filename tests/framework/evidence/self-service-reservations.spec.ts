import { test, expect } from '@playwright/test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  createReservationService, DEFAULT_EXECUTION_LIMITS, STATUS_POLL_INTERVAL_MS,
  type ExecutionLimits, type ReservationClient, type ReservationView, type StartResult,
} from '../../../evidence/self-service/reservations';
import { createSqliteReservationStore, type ReservationSqlStorage } from '../../../evidence/self-service/sqlite-reservations';
import { coordinatorLimits, ExecutionCoordinator, type ExecutionCoordinatorEnv } from '../../../evidence/self-service/execution-coordinator';
import type { DispatchResult, WorkflowRunResult, WorkflowRun } from '../../../evidence/self-service/github-app-client';
import { validateExecutionRequest } from '../../../evidence/self-service/execution-contract';

const NOW = Date.UTC(2026, 11, 29, 12);
const owner = 'owner-subject';
const functional = { requestVersion: 1, kind: 'functional', selection: 'standalone-ui-chromium' };
const browser = { requestVersion: 1, kind: 'browserstack', browser: 'chrome', scenario: 'homepage' };
const policy = DEFAULT_EXECUTION_LIMITS;
const runUrl = 'https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/';
let keyNumber = 0;
function id(prefix: number, value: number) {
  return `${prefix.toString(16).padStart(8, '0')}-aaaa-4bbb-8ccc-${value.toString(16).padStart(12, '0')}`;
}
function key() { return id(2, ++keyNumber); }

function terminal(runId: string, conclusion: 'success' | 'failure' | 'cancelled' = 'success'): WorkflowRun {
  return { runId, attempt: 1, headSha: 'a'.repeat(40), workflowUrl: runUrl + runId, status: 'completed', conclusion };
}

function view(result: StartResult): ReservationView {
  expect(result.kind).not.toBe('denied');
  if (result.kind === 'denied') throw Error(result.reason);
  return result.reservation;
}

interface Fixture {
  db: DatabaseSync;
  storage: ReservationSqlStorage;
  service: ReturnType<typeof createReservationService>;
  restart(): ReturnType<typeof createReservationService>;
  advance(ms: number): void;
  setTime(ms: number): void;
  dispatches: Array<{ input: unknown; reservationId: string }>;
  reads: Array<{ runId: string; reservationId: string; attempt: number }>;
  recoveries: Array<{ reservationId: string; reservedAt: number }>;
  behavior: {
    dispatch: ReservationClient['dispatch'];
    getRun: ReservationClient['getRun'];
    reconcile: ReservationClient['reconcile'];
    sync: () => Promise<void>;
  };
}

const databases: DatabaseSync[] = [];
test.afterEach(() => {
  while (databases.length) databases.pop()!.close();
});

function fixture(limits: ExecutionLimits = policy): Fixture {
  const db = new DatabaseSync(':memory:');
  databases.push(db);
  let now = NOW;
  let serial = 0;
  const dispatches: Fixture['dispatches'] = [];
  const reads: Fixture['reads'] = [];
  const recoveries: Fixture['recoveries'] = [];
  const behavior: Fixture['behavior'] = {
    dispatch: async () => ({ kind: 'accepted', runId: String(1000 + dispatches.length), workflowUrl: runUrl + (1000 + dispatches.length) }),
    getRun: async (_, runId) => ({ kind: 'available', run: terminal(runId) }),
    reconcile: async () => ({ kind: 'unavailable' }),
    sync: async () => {},
  };
  const storage: ReservationSqlStorage = {
    sql: { exec: (sql, ...bindings) => db.prepare(sql).all(...bindings as SQLInputValue[]) },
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
    sync: () => behavior.sync(),
  };
  const client: ReservationClient = {
    dispatch: async (input, reservationId) => {
      dispatches.push({ input, reservationId });
      return behavior.dispatch(input, reservationId);
    },
    getRun: async (input, runId, reservationId, attempt) => {
      reads.push({ runId, reservationId, attempt });
      return behavior.getRun(input, runId, reservationId, attempt);
    },
    reconcile: async (input, reservationId, reservedAt) => {
      recoveries.push({ reservationId, reservedAt });
      return behavior.reconcile(input, reservationId, reservedAt);
    },
  };
  const restart = () => createReservationService(createSqliteReservationStore(storage), client, limits, () => now, () => id(1, ++serial));
  return {
    db, storage, service: restart(), restart, dispatches, reads, recoveries, behavior,
    advance: ms => { now += ms; }, setTime: ms => { now = ms; },
  };
}

async function reserveAndFinish(f: Fixture, input: unknown = functional): Promise<ReservationView> {
  const row = view(await f.service.start(owner, key(), input));
  expect(row.active).toBe(true);
  const completed = await f.service.refresh(owner, row.id);
  expect(completed?.active).toBe(false);
  f.advance(policy.dispatchIntervalMs);
  return completed!;
}

test('durably reserves before dispatch and blocks concurrent requests across owner identities', async () => {
  const f = fixture();
  let release!: () => void;
  f.behavior.sync = () => new Promise<void>(resolve => { release = resolve; });
  const firstKey = key();
  const first = f.service.start(owner, firstKey, functional);
  expect(f.dispatches).toHaveLength(0);
  expect(f.service.list(owner).limits).toMatchObject({ active: true, usedToday: 1 });
  const duplicate = await f.service.start(owner, firstKey, functional);
  expect(duplicate).toMatchObject({ kind: 'existing', reservation: { dispatchState: 'dispatching' } });
  expect(await f.service.start('other-subject', key(), functional)).toEqual({ kind: 'denied', reason: 'active-execution' });
  release();
  // The second durability barrier follows completion of dispatch.
  f.behavior.sync = async () => {};
  const row = view(await first);
  expect(f.dispatches).toEqual([{ input: functional, reservationId: row.id }]);
});

test('binds a key to the canonical request and subject, returning the original result across restart', async () => {
  const f = fixture();
  const k = key();
  const first = view(await f.service.start(owner, k, functional));
  const restart = f.restart();
  expect(await restart.start(owner, k, { selection: functional.selection, kind: 'functional', requestVersion: 1 }))
    .toEqual({ kind: 'existing', reservation: first });
  for (const [identity, input] of [[owner, browser], ['other-subject', functional]] as const) {
    expect(await restart.start(identity, k, input)).toEqual({ kind: 'denied', reason: 'idempotency-conflict' });
  }
  expect(f.dispatches).toHaveLength(1);
  expect(restart.get('other-subject', first.id)).toBeUndefined();
  expect(restart.list('other-subject').reservations).toEqual([]);
});

test('rejects malformed identities, keys and execution requests without reservations', async () => {
  const f = fixture();
  for (const args of [
    ['', key(), functional], [owner, 'not-a-key', functional],
    [owner, key(), { ...functional, self_service_id: key() }],
    [owner, key(), { ...functional, ref: 'other' }],
  ] as const) {
    expect(await f.service.start(args[0], args[1], args[2])).toEqual({ kind: 'denied', reason: 'invalid-request' });
  }
  expect(f.service.list(owner).limits.usedToday).toBe(0);
  expect(f.dispatches).toHaveLength(0);
});

test('enforces five accepted reservations per UTC day even when dispatch is rejected', async () => {
  const f = fixture();
  f.behavior.dispatch = async () => ({ kind: 'rejected', reason: 'github-rejected' });
  for (let i = 0; i < 5; i++) {
    const row = view(await f.service.start(owner, key(), functional));
    expect(row.dispatchState).toBe('rejected');
    expect(row.active).toBe(false);
    f.advance(policy.dispatchIntervalMs);
  }
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'daily-limit' });
  expect(f.service.list(owner).limits.usedToday).toBe(5);
  expect(f.dispatches).toHaveLength(5);
  f.advance(86_400_000);
  expect((await f.restart().start(owner, key(), functional)).kind).toBe('reserved');
  expect(f.service.list(owner).limits.usedToday).toBe(1);
});

test('counts at most two BrowserStack reservations separately from functional and performance requests', async () => {
  const f = fixture();
  await reserveAndFinish(f, browser);
  await reserveAndFinish(f, browser);
  expect(await f.service.start(owner, key(), browser)).toEqual({ kind: 'denied', reason: 'browserstack-limit' });
  await reserveAndFinish(f);
  expect(f.service.list(owner).limits).toMatchObject({ usedToday: 3, browserStackUsedToday: 2 });
  expect(f.dispatches).toHaveLength(3);
});

test('enforces cooldown from durable dispatch settlement, including after definitive failures', async () => {
  const f = fixture();
  f.behavior.dispatch = async () => {
    f.advance(10_000);
    return { kind: 'unavailable', reason: 'installation-unavailable' };
  };
  const first = view(await f.service.start(owner, key(), functional));
  expect(first.active).toBe(false);
  f.advance(59_999);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'dispatch-interval' });
  expect(f.service.list(owner).limits.nextReservationAt).toBe(new Date(NOW + 70_000).toISOString());
  f.advance(1);
  expect((await f.service.start(owner, key(), functional)).kind).toBe('reserved');
});

test('crossing UTC midnight resets counts but does not release an outstanding reservation', async () => {
  const f = fixture();
  f.setTime(Date.UTC(2026, 11, 29, 23, 59, 50));
  const row = view(await f.service.start(owner, key(), browser));
  f.advance(20_000);
  expect(f.service.list(owner).limits.usedToday).toBe(0);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'active-execution' });
  expect((await f.service.refresh(owner, row.id))?.active).toBe(false);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'dispatch-interval' });
});

test('holds capacity after an uncertain response, does not redispatch, and positively reconciles by reservation identity', async () => {
  const f = fixture();
  f.behavior.dispatch = async () => ({ kind: 'uncertain' });
  const k = key();
  const row = view(await f.service.start(owner, k, functional));
  expect(row).toMatchObject({ dispatchState: 'uncertain', active: true, runId: null });
  expect((await f.restart().start(owner, k, functional)).kind).toBe('existing');
  expect((await f.service.refresh(owner, row.id))?.active).toBe(true);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'active-execution' });
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.reconcile = async () => ({ kind: 'matched', runId: '52578426157' });
  const recovered = await f.restart().refresh(owner, row.id);
  expect(recovered).toMatchObject({ dispatchState: 'accepted', runId: '52578426157', active: true });
  expect(f.recoveries).toEqual([
    { reservationId: row.id, reservedAt: NOW }, { reservationId: row.id, reservedAt: NOW },
  ]);
  expect(f.dispatches).toHaveLength(1);
  f.advance(STATUS_POLL_INTERVAL_MS);
  expect((await f.service.refresh(owner, row.id))?.active).toBe(false);
  expect(f.reads).toEqual([{ runId: '52578426157', reservationId: row.id, attempt: 1 }]);
});

test('does not release uncertainty with time, empty reconciliation or installation failure during observation', async () => {
  const f = fixture();
  f.behavior.dispatch = async () => { throw Error('lost response'); };
  const row = view(await f.service.start(owner, key(), functional));
  f.advance(86_400_000 * 7);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'active-execution' });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: true, dispatchState: 'uncertain' });
  expect(f.dispatches).toHaveLength(1);
});

test('recovers an interrupted dispatching reservation after lease expiry without sending another dispatch', async () => {
  const f = fixture();
  f.behavior.sync = async () => { throw Error('storage confirmation interrupted'); };
  const k = key();
  expect(await f.service.start(owner, k, functional)).toEqual({ kind: 'denied', reason: 'unavailable' });
  const row = f.service.list(owner).reservations[0];
  expect(row.dispatchState).toBe('dispatching');
  expect(f.dispatches).toHaveLength(0);
  f.behavior.sync = async () => {};
  f.advance(59_999);
  expect(await f.restart().refresh(owner, row.id)).toMatchObject({ dispatchState: 'dispatching' });
  expect(f.recoveries).toHaveLength(0);
  f.advance(1);
  expect(await f.restart().refresh(owner, row.id)).toMatchObject({ dispatchState: 'uncertain', active: true });
  expect(f.recoveries).toHaveLength(1);
  expect((await f.service.start(owner, k, functional)).kind).toBe('existing');
  expect(f.dispatches).toHaveLength(0);
});

test('late dispatch response cannot overwrite a positively recovered association', async () => {
  const f = fixture();
  let release!: (outcome: DispatchResult) => void;
  f.behavior.dispatch = () => new Promise(resolve => { release = resolve; });
  const pending = f.service.start(owner, key(), functional);
  await Promise.resolve();
  const row = f.service.list(owner).reservations[0];
  f.advance(60_000);
  f.behavior.reconcile = async () => ({ kind: 'matched', runId: '1234' });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ runId: '1234', active: true });
  release({ kind: 'uncertain' });
  expect(view(await pending)).toMatchObject({ dispatchState: 'accepted', runId: '1234', active: true });
});

test('rate-limits polling and ignores a stale late observation', async () => {
  const f = fixture();
  const row = view(await f.service.start(owner, key(), functional));
  let release!: (value: WorkflowRunResult) => void;
  f.behavior.getRun = () => new Promise(resolve => { release = resolve; });
  const slow = f.service.refresh(owner, row.id);
  expect(f.reads).toHaveLength(1);
  expect((await f.service.refresh(owner, row.id))?.active).toBe(true);
  expect(f.reads).toHaveLength(1);
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.getRun = async (_, runId) => ({ kind: 'available', run: terminal(runId, 'failure') });
  const completed = await f.service.refresh(owner, row.id);
  expect(completed).toMatchObject({ active: false, run: { status: 'completed', conclusion: 'failure' } });
  release({ kind: 'unavailable' });
  expect(await slow).toEqual(completed);
});

test('completion observation time is durable and never advances during later evidence checks', async () => {
  const f = fixture();
  const row = view(await f.service.start(owner, key(), functional));
  expect(row.completedObservedAt).toBeUndefined();
  f.advance(600_000);
  f.behavior.getRun = async (_, runId) => ({
    kind: 'available', run: { ...terminal(runId), status: 'in_progress', conclusion: null },
  });
  expect((await f.service.refresh(owner, row.id))?.completedObservedAt).toBeUndefined();
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.getRun = async (_, runId) => ({ kind: 'available', run: terminal(runId) });
  const completed = await f.service.refresh(owner, row.id);
  const observed = new Date(NOW + 600_000 + STATUS_POLL_INTERVAL_MS).toISOString();
  expect(completed?.completedObservedAt).toBe(observed);
  expect(completed?.reservedAt).toBe(row.reservedAt);
  f.advance(180_000);
  const restarted = f.restart();
  expect(restarted.list(owner).reservations[0].completedObservedAt).toBe(observed);
  expect((await restarted.refresh(owner, row.id))?.completedObservedAt).toBe(observed);
  expect(f.reads).toHaveLength(2);
});

test('retains capacity and last verified status when a run status lookup is unavailable', async () => {
  const f = fixture();
  const row = view(await f.service.start(owner, key(), functional));
  f.behavior.getRun = async (_, runId) => ({
    kind: 'available', run: { ...terminal(runId), status: 'in_progress', conclusion: null },
  });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: true, run: { status: 'in_progress' } });
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.getRun = async () => ({ kind: 'unavailable' });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: true, observationUnavailable: true, run: { status: 'in_progress' } });
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'active-execution' });
});

test('releases only on verified terminal attempt, retaining failure and cancellation conclusions', async () => {
  const f = fixture();
  const row = view(await f.service.start(owner, key(), functional));
  f.behavior.getRun = async (_, runId) => ({ kind: 'available', run: { ...terminal(runId), attempt: 2 } });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: true, run: null });
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.getRun = async () => ({ kind: 'available', run: terminal('wrong-run') });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: true, run: null });
  f.advance(STATUS_POLL_INTERVAL_MS);
  f.behavior.getRun = async (_, runId) => ({ kind: 'available', run: terminal(runId, 'cancelled') });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: false, run: { conclusion: 'cancelled' } });
  f.advance(policy.dispatchIntervalMs);
  // A subsequent direct Actions rerun is outside console limits and must not
  // overwrite the originally tracked terminal attempt.
  f.behavior.getRun = async (_, runId) => ({ kind: 'available', run: { ...terminal(runId), attempt: 2, status: 'queued', conclusion: null } });
  expect(await f.service.refresh(owner, row.id)).toMatchObject({ active: false, run: { attempt: 1, conclusion: 'cancelled' } });
  expect(f.reads).toHaveLength(3);
  expect((await f.service.start(owner, key(), functional)).kind).toBe('reserved');
});

test('retains idempotency keys after terminal state, while bounding the recent list', async () => {
  const f = fixture({ daily: 20, browserStackDaily: 2, dispatchIntervalMs: 1000 });
  const firstKey = key();
  const first = view(await f.service.start(owner, firstKey, functional));
  await f.service.refresh(owner, first.id);
  f.advance(policy.dispatchIntervalMs);
  for (let i = 0; i < 11; i++) await reserveAndFinish(f);
  expect(f.restart().list(owner).reservations).toHaveLength(10);
  expect((await f.restart().start(owner, firstKey, functional))).toMatchObject({
    kind: 'existing', reservation: { id: first.id, active: false },
  });
  expect(f.dispatches).toHaveLength(12);
});

test('SQLite constraints reject duplicate active rows, keys and run associations', async () => {
  const f = fixture();
  const row = view(await f.service.start(owner, key(), functional));
  const insert = f.db.prepare(`INSERT INTO self_service_reservations
    (id, idempotency_key, subject, reserved_at, request_kind, active, run_id, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  expect(() => insert.run(key(), key(), owner, NOW, 'functional', 1, null, '{}')).toThrow();
  expect(() => insert.run(key(), key(), owner, NOW, 'functional', 0, row.runId, '{}')).toThrow();
  const existingKey = f.db.prepare('SELECT idempotency_key FROM self_service_reservations').get()!.idempotency_key;
  expect(() => insert.run(key(), existingKey, owner, NOW, 'functional', 0, null, '{}')).toThrow();
  expect(f.service.list(owner).reservations).toHaveLength(1);
});

test('server configuration can reduce quotas and rejects malformed or unsafe settings', async () => {
  const f = fixture({ daily: 1, browserStackDaily: 0, dispatchIntervalMs: 1000 });
  expect(await f.service.start(owner, key(), browser)).toEqual({ kind: 'denied', reason: 'browserstack-limit' });
  await reserveAndFinish(f);
  expect(await f.service.start(owner, key(), functional)).toEqual({ kind: 'denied', reason: 'daily-limit' });
  const env = { GITHUB_APP_CLIENT_ID: '', GITHUB_APP_INSTALLATION_ID: '', GITHUB_APP_ACTOR: '', GITHUB_APP_PRIVATE_KEY: '' };
  expect(coordinatorLimits(env)).toEqual(policy);
  expect(coordinatorLimits({ ...env, SELF_SERVICE_DAILY_LIMIT: '3', SELF_SERVICE_BROWSERSTACK_DAILY_LIMIT: '1', SELF_SERVICE_DISPATCH_INTERVAL_SECONDS: '120' }))
    .toEqual({ daily: 3, browserStackDaily: 1, dispatchIntervalMs: 120_000 });
  expect(() => coordinatorLimits({ ...env, SELF_SERVICE_DAILY_LIMIT: '1.5' })).toThrow();
  for (const invalid of [
    { ...policy, daily: 0 }, { ...policy, browserStackDaily: 6 }, { ...policy, dispatchIntervalMs: -1 },
  ]) expect(() => fixture(invalid)).toThrow();
});

test('internal coordinator exposes only fixed binding operations and sanitised errors without credentials', async () => {
  const f = fixture();
  const env: ExecutionCoordinatorEnv = {
    GITHUB_APP_CLIENT_ID: '', GITHUB_APP_INSTALLATION_ID: '', GITHUB_APP_ACTOR: '', GITHUB_APP_PRIVATE_KEY: 'private-test-value',
  };
  const object = new ExecutionCoordinator({ storage: f.storage }, env);
  const call = (path: string, body: unknown, method = 'POST') =>
    object.fetch(new Request('https://internal.invalid' + path, { method, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }));
  expect((await call('/other', { subject: owner })).status).toBe(404);
  expect((await call('/list', {}, 'GET')).status).toBe(405);
  expect((await call('/list', { subject: owner, ref: 'bad' })).status).toBe(400);
  const denied = await call('/start', { subject: owner, key: key(), request: functional });
  expect(denied.headers.get('Cache-Control')).toBe('no-store');
  const result = await denied.json() as StartResult;
  expect(view(result)).toMatchObject({ dispatchState: 'unavailable', active: false });
  expect(JSON.stringify(result)).not.toContain(env.GITHUB_APP_PRIVATE_KEY);
  expect((await call('/detail', { subject: 'other', id: view(result).id })).status).toBe(404);
});

test('correlation inputs are optional display metadata on all four workflows, never execution selectors', () => {
  const requests = [functional, browser, { requestVersion: 1, kind: 'performance' }, { requestVersion: 1, kind: 'full-regression' }];
  for (const request of requests) {
    const result = validateExecutionRequest(request);
    if (!result.valid) throw Error('Invalid fixture');
    const workflow = readFileSync(`.github/workflows/${result.dispatch.workflowId}`, 'utf8');
    expect(workflow).toContain("run-name: ${{ inputs.self_service_id != '' && format('Self-service {0}', inputs.self_service_id) || '' }}");
    expect(workflow).toMatch(/self_service_id:\n[^\n]*\n\s+required: false\n\s+type: string\n\s+default: ""/);
    expect(workflow.match(/inputs\.self_service_id/g)).toHaveLength(2);
    expect(result.dispatch.inputs).not.toHaveProperty('self_service_id');
  }
});
