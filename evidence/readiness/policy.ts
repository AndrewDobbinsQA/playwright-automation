export const READINESS_POLICY_VERSION = 1 as const;
export const READINESS_FRESHNESS_MS = 7 * 24 * 60 * 60 * 1000;
export const READINESS_STATUSES = ['ready', 'review', 'not-ready', 'insufficient-evidence'] as const;
export type ReadinessStatus = typeof READINESS_STATUSES[number];
export const READINESS_REASONS = [
  'unexpected-failures', 'performance-threshold-failures', 'incomplete-evidence',
  'unverified-revision', 'expected-failures', 'flaky-tests', 'unexpected-passes', 'retries',
] as const;
export type ReadinessReason = typeof READINESS_REASONS[number];

export function readinessStatus(reasons: readonly ReadinessReason[]): ReadinessStatus {
  // A demonstrated adverse outcome must not be hidden by missing evidence.
  if (reasons.includes('unexpected-failures') || reasons.includes('performance-threshold-failures')) return 'not-ready';
  if (reasons.includes('incomplete-evidence') || reasons.includes('unverified-revision')) return 'insufficient-evidence';
  return reasons.length ? 'review' : 'ready';
}
