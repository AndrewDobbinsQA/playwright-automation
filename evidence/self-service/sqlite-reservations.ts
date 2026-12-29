import { isActive, type Reservation, type ReservationStore, type ReservationTransaction } from './reservations';

type SqlParameter = string | number | null;
type SqlRow = Record<string, unknown>;

/** Structural subset of the SQLite-backed Durable Object storage API.
 * Keeping SQL isolated permits real SQLite regression tests without Wrangler.
 */
export interface ReservationSqlStorage {
  sql: {
    exec(query: string, ...bindings: SqlParameter[]): Iterable<SqlRow>;
  };
  transactionSync<T>(callback: () => T): T;
  sync(): Promise<void>;
}

export function createSqliteReservationStore(storage: ReservationSqlStorage): ReservationStore {
  const sql = (query: string, ...bindings: SqlParameter[]) => [...storage.sql.exec(query, ...bindings)];
  sql(`CREATE TABLE IF NOT EXISTS self_service_reservations (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL,
    reserved_at INTEGER NOT NULL,
    request_kind TEXT NOT NULL,
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    run_id TEXT UNIQUE,
    payload TEXT NOT NULL
  )`);
  sql('CREATE UNIQUE INDEX IF NOT EXISTS self_service_one_active ON self_service_reservations(active) WHERE active = 1');
  sql('CREATE INDEX IF NOT EXISTS self_service_reserved_at ON self_service_reservations(reserved_at)');
  sql('CREATE INDEX IF NOT EXISTS self_service_subject_recent ON self_service_reservations(subject, reserved_at)');

  function decode(result: SqlRow | undefined): Reservation | undefined {
    return result === undefined ? undefined : JSON.parse(String(result.payload)) as Reservation;
  }

  const tx: ReservationTransaction = {
    byId: id => decode(sql('SELECT payload FROM self_service_reservations WHERE id = ?', id)[0]),
    byKey: key => decode(sql('SELECT payload FROM self_service_reservations WHERE idempotency_key = ?', key)[0]),
    latest: () => decode(sql('SELECT payload FROM self_service_reservations ORDER BY reserved_at DESC, id DESC LIMIT 1')[0]),
    active: () => decode(sql('SELECT payload FROM self_service_reservations WHERE active = 1')[0]),
    counts: (from, to) => {
      const row = sql(`SELECT COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN request_kind = 'browserstack' THEN 1 ELSE 0 END), 0) AS browserstack
        FROM self_service_reservations WHERE reserved_at >= ? AND reserved_at < ?`, from, to)[0];
      return { total: Number(row.total), browserStack: Number(row.browserstack) };
    },
    recent: (subject, limit) => sql(`SELECT payload FROM self_service_reservations
      WHERE subject = ? ORDER BY reserved_at DESC, id DESC LIMIT ?`, subject, limit).map(row => decode(row)!),
    insert: row => {
      sql(`INSERT INTO self_service_reservations
        (id, idempotency_key, subject, reserved_at, request_kind, active, run_id, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        row.id, row.idempotencyKey, row.subject, row.reservedAt, row.request.kind,
        Number(isActive(row)), row.runId, JSON.stringify(row));
    },
    update: row => {
      sql('UPDATE self_service_reservations SET active = ?, run_id = ?, payload = ? WHERE id = ?',
        Number(isActive(row)), row.runId, JSON.stringify(row), row.id);
    },
  };

  return {
    transaction: operation => storage.transactionSync(() => operation(tx)),
    sync: () => storage.sync(),
  };
}
