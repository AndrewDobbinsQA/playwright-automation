import type { FunctionalAttempt } from '../types/functional-result';

/**
 * Shared in-memory history for Playwright-backed functional executions.
 * Native IDs are used only for routing callbacks, not as evidence identities.
 */
export function createFunctionalHistory(nativeIds: Iterable<string>) {
  const ids = new Set(nativeIds);
  const attempts = new Map<string, FunctionalAttempt[]>();

  return {
    record(nativeId: string, attempt: FunctionalAttempt): void {
      if (!ids.has(nativeId)) throw new Error('Undiscovered execution reported');
      const history = attempts.get(nativeId) ?? [];
      if (attempt.retry !== history.length) throw new Error('Unexpected retry sequence');
      if (!Number.isFinite(attempt.durationMs) || attempt.durationMs < 0) {
        throw new Error('Invalid attempt duration');
      }
      history.push(structuredClone(attempt));
      attempts.set(nativeId, history);
    },

    get observationCount(): number {
      return attempts.size;
    },

    get hasStarted(): boolean {
      return [...attempts.values()].some(history => history.some(attempt => attempt.status !== 'skipped'));
    },

    get hasSafeguardViolation(): boolean {
      return [...attempts.values()].some(history => history.some(attempt =>
        attempt.expectedFailure.status === 'violated' || attempt.expectedFailure.status === 'unverified',
      ));
    },

    snapshot(nativeId: string): FunctionalAttempt[] | undefined {
      const history = attempts.get(nativeId);
      return history === undefined ? undefined : structuredClone(history);
    },
  };
}
