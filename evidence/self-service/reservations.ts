import { isReservationId } from './correlation';
import { validateExecutionRequest, type SelfServiceRequest } from './execution-contract';
import type { DispatchResult, WorkflowRun, WorkflowRunResult, ReconciliationResult } from './github-app-client';

const DAY_MS = 86_400_000;
const DISPATCH_LEASE_MS = 60_000;
export const STATUS_POLL_INTERVAL_MS = 15_000;

export interface ExecutionLimits {
  daily: number;
  browserStackDaily: number;
  dispatchIntervalMs: number;
}

export const DEFAULT_EXECUTION_LIMITS: Readonly<ExecutionLimits> = Object.freeze({
  daily: 5, browserStackDaily: 2, dispatchIntervalMs: 60_000,
});

export function validatedLimits(limits: ExecutionLimits): ExecutionLimits {
  if (!Number.isSafeInteger(limits.daily) || limits.daily < 1 || limits.daily > 100 ||
      !Number.isSafeInteger(limits.browserStackDaily) || limits.browserStackDaily < 0 || limits.browserStackDaily > limits.daily ||
      !Number.isSafeInteger(limits.dispatchIntervalMs) || limits.dispatchIntervalMs < 1_000 ||
      limits.dispatchIntervalMs > DAY_MS) throw new Error('Invalid execution limits');
  return { ...limits };
}

export type DispatchState = 'dispatching' | 'uncertain' | 'accepted' | 'rejected' | 'unavailable';

export interface Reservation {
  id: string;
  idempotencyKey: string;
  subject: string;
  request: SelfServiceRequest;
  reservedAt: number;
  dispatchState: DispatchState;
  dispatchSettledAt: number | null;
  runId: string | null;
  run: WorkflowRun | null;
  lastPollStartedAt: number | null;
  observationUnavailable: boolean;
}

export function isActive(row: Reservation): boolean {
  return row.dispatchState === 'dispatching' || row.dispatchState === 'uncertain' ||
    (row.dispatchState === 'accepted' && row.run?.status !== 'completed');
}

export interface ReservationView {
  id: string;
  request: SelfServiceRequest;
  reservedAt: string;
  /** Start of the poll that first recorded terminal status, not GitHub's exact completion time. */
  completedObservedAt?: string;
  dispatchState: DispatchState;
  active: boolean;
  runId: string | null;
  run: WorkflowRun | null;
  observationUnavailable: boolean;
}

export function reservationView(row: Reservation): ReservationView {
  return {
    id: row.id, request: row.request, reservedAt: new Date(row.reservedAt).toISOString(),
    dispatchState: row.dispatchState, active: isActive(row), runId: row.runId,
    run: row.run, observationUnavailable: row.observationUnavailable,
    // Terminal rows are never polled again. The existing durable timestamp
    // also survives a console reload or a coordinator restart.
    ...(row.run?.status === 'completed' && row.lastPollStartedAt !== null ?
      { completedObservedAt: new Date(row.lastPollStartedAt).toISOString() } : {}),
  };
}

export interface LimitSnapshot {
  daily: number;
  browserStackDaily: number;
  dispatchIntervalMs: number;
  usedToday: number;
  browserStackUsedToday: number;
  active: boolean;
  nextReservationAt: string | null;
}

export interface ReservationTransaction {
  byId(id: string): Reservation | undefined;
  byKey(key: string): Reservation | undefined;
  latest(): Reservation | undefined;
  active(): Reservation | undefined;
  counts(from: number, to: number): { total: number; browserStack: number };
  recent(subject: string, limit: number): Reservation[];
  insert(row: Reservation): void;
  update(row: Reservation): void;
}

export interface ReservationStore {
  /** Entire read/decide/write sequence must be one synchronous transaction. */
  transaction<T>(operation: (tx: ReservationTransaction) => T): T;
  /** Confirm storage durability before beginning any external dispatch. */
  sync(): Promise<void>;
}

type Denial = 'invalid-request' | 'idempotency-conflict' | 'active-execution' |
  'daily-limit' | 'browserstack-limit' | 'dispatch-interval' | 'unavailable';
export type StartResult =
  | { kind: 'reserved' | 'existing'; reservation: ReservationView }
  | { kind: 'denied'; reason: Denial };

export interface ReservationClient {
  dispatch(input: SelfServiceRequest, reservationId: string): Promise<DispatchResult>;
  getRun(input: SelfServiceRequest, runId: string, reservationId: string, attempt: number): Promise<WorkflowRunResult>;
  reconcile(input: SelfServiceRequest, reservationId: string, reservedAt: number): Promise<ReconciliationResult>;
}

function validSubject(subject: unknown): subject is string {
  return typeof subject === 'string' && subject.length > 0 && subject.length <= 256 && subject.trim() === subject;
}

function canonicalRunId(id: unknown): id is string {
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) && String(Number(id)) === id;
}

function nextReservationAt(row: Reservation | undefined, limits: ExecutionLimits): number {
  return row ? Math.max(row.reservedAt, row.dispatchSettledAt ?? row.reservedAt) + limits.dispatchIntervalMs : 0;
}

function period(now: number): [number, number] {
  const start = Math.floor(now / DAY_MS) * DAY_MS;
  return [start, start + DAY_MS];
}

export function createReservationService(
  store: ReservationStore,
  client: ReservationClient,
  configuration: ExecutionLimits = DEFAULT_EXECUTION_LIMITS,
  clock: () => number = Date.now,
  newId: () => string = () => crypto.randomUUID(),
) {
  const limits = validatedLimits(configuration);

  async function start(subject: string, key: string, input: unknown): Promise<StartResult> {
    const validated = validateExecutionRequest(input);
    if (!validSubject(subject) || !isReservationId(key) || !validated.valid) {
      return { kind: 'denied', reason: 'invalid-request' };
    }
    const request = validated.request;
    type Decision = { kind: 'new'; row: Reservation } | StartResult;
    let decision: Decision;
    try {
      decision = store.transaction<Decision>(tx => {
        const previous = tx.byKey(key);
        if (previous) {
          if (previous.subject !== subject || JSON.stringify(previous.request) !== JSON.stringify(request)) {
            return { kind: 'denied', reason: 'idempotency-conflict' };
          }
          return { kind: 'existing', reservation: reservationView(previous) };
        }
        const now = clock();
        if (tx.active()) return { kind: 'denied', reason: 'active-execution' };
        const counts = tx.counts(...period(now));
        if (counts.total >= limits.daily) return { kind: 'denied', reason: 'daily-limit' };
        if (request.kind === 'browserstack' && counts.browserStack >= limits.browserStackDaily) {
          return { kind: 'denied', reason: 'browserstack-limit' };
        }
        if (now < nextReservationAt(tx.latest(), limits)) return { kind: 'denied', reason: 'dispatch-interval' };
        const id = newId();
        if (!isReservationId(id) || id === key) throw new Error('Invalid reservation identity');
        const row: Reservation = {
          id, idempotencyKey: key, subject, request, reservedAt: now,
          dispatchState: 'dispatching', dispatchSettledAt: null,
          runId: null, run: null, lastPollStartedAt: null, observationUnavailable: false,
        };
        tx.insert(row);
        return { kind: 'new', row };
      });
      if (decision.kind !== 'new') return decision;
      await store.sync();
    } catch {
      // If storage cannot confirm the reservation, send no external dispatch.
      return { kind: 'denied', reason: 'unavailable' };
    }

    const row = decision.row;
    let outcome: DispatchResult;
    try {
      outcome = await client.dispatch(row.request, row.id);
    } catch {
      outcome = { kind: 'uncertain' };
    }

    try {
      const current = store.transaction(tx => {
        const saved = tx.byId(row.id);
        if (!saved) throw new Error('Missing reservation');
        // A recovery poll may already have associated a run. Never overwrite
        // an association or release capacity in response to a late dispatch.
        if (saved.dispatchState === 'dispatching' || saved.dispatchState === 'uncertain') {
          const now = clock();
          const updated: Reservation = {
            ...saved, dispatchSettledAt: now,
            dispatchState: outcome.kind === 'accepted' && !canonicalRunId(outcome.runId) ? 'uncertain' : outcome.kind,
            runId: outcome.kind === 'accepted' && canonicalRunId(outcome.runId) ? outcome.runId : null,
            observationUnavailable: outcome.kind === 'uncertain',
          };
          tx.update(updated);
          return updated;
        }
        return saved;
      });
      await store.sync();
      return { kind: 'reserved', reservation: reservationView(current) };
    } catch {
      // The committed dispatching row is recoverable after the lease, even
      // if the response or the subsequent durable write was lost.
      return { kind: 'denied', reason: 'unavailable' };
    }
  }

  function get(subject: string, id: string): ReservationView | undefined {
    if (!validSubject(subject) || !isReservationId(id)) return undefined;
    return store.transaction(tx => {
      const row = tx.byId(id);
      return row?.subject === subject ? reservationView(row) : undefined;
    });
  }

  function list(subject: string): { reservations: ReservationView[]; limits: LimitSnapshot } {
    if (!validSubject(subject)) throw new Error('Invalid owner identity');
    return store.transaction(tx => {
      const now = clock();
      const counts = tx.counts(...period(now));
      const next = nextReservationAt(tx.latest(), limits);
      return {
        reservations: tx.recent(subject, 10).map(reservationView),
        limits: {
          ...limits, usedToday: counts.total, browserStackUsedToday: counts.browserStack,
          active: tx.active() !== undefined, nextReservationAt: now < next ? new Date(next).toISOString() : null,
        },
      };
    });
  }

  async function refresh(subject: string, id: string): Promise<ReservationView | undefined> {
    if (!validSubject(subject) || !isReservationId(id)) return undefined;
    const claim = store.transaction(tx => {
      let row = tx.byId(id);
      if (!row || row.subject !== subject) return undefined;
      const now = clock();
      if (row.dispatchState === 'dispatching' && now - row.reservedAt >= DISPATCH_LEASE_MS) {
        // Process interruption before the response was durably saved.
        row = { ...row, dispatchState: 'uncertain', observationUnavailable: true };
        tx.update(row);
      }
      if (!isActive(row) || row.dispatchState === 'dispatching' ||
          (row.lastPollStartedAt !== null && now - row.lastPollStartedAt < STATUS_POLL_INTERVAL_MS)) {
        return { row, poll: false };
      }
      row = { ...row, lastPollStartedAt: now };
      tx.update(row);
      return { row, poll: true };
    });
    if (!claim) return undefined;
    if (!claim.poll) return reservationView(claim.row);
    const row = claim.row;
    let recoveredId: string | undefined;
    let observation: WorkflowRunResult = { kind: 'unavailable' };
    try {
      if (row.dispatchState === 'uncertain') {
        const result = await client.reconcile(row.request, row.id, row.reservedAt);
        if (result.kind === 'matched' && canonicalRunId(result.runId)) recoveredId = result.runId;
      } else if (row.dispatchState === 'accepted' && row.runId) {
        // A newly dispatched run starts at attempt 1. Later manual reruns
        // belong to direct Actions execution and do not reopen this reservation.
        observation = await client.getRun(row.request, row.runId, row.id, 1);
      }
    } catch {
      // A polling failure is not a terminal execution status.
    }
    return store.transaction(tx => {
      const saved = tx.byId(id);
      if (!saved || saved.subject !== subject) return undefined;
      if (saved.lastPollStartedAt !== row.lastPollStartedAt ||
          saved.dispatchState !== row.dispatchState || saved.runId !== row.runId || !isActive(saved)) {
        return reservationView(saved); // stale response
      }
      let updated: Reservation = { ...saved, observationUnavailable: true };
      if (saved.dispatchState === 'uncertain' && recoveredId) {
        updated = { ...saved, dispatchState: 'accepted', dispatchSettledAt: clock(),
          runId: recoveredId, observationUnavailable: false };
      } else if (saved.dispatchState === 'accepted' && observation.kind === 'available' &&
          observation.run.runId === saved.runId && observation.run.attempt === 1 &&
          (!saved.run || saved.run.headSha === observation.run.headSha)) {
        updated = { ...saved, run: observation.run, observationUnavailable: false };
      }
      tx.update(updated);
      return reservationView(updated);
    });
  }

  return { start, get, list, refresh };
}
