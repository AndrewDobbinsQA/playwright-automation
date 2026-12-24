
export const EVIDENCE_SCHEMA_VERSION = 1 as const;

export const CAPABILITY_IDS = [
  'standalone-ui',
  'standalone-api',
  'standalone-database',
  'combined-ui-api',
  'combined-ui-api-database',
  'api-performance',
] as const;

export type CapabilityId =
  (typeof CAPABILITY_IDS)[number];

export const EXECUTION_SOURCES = [
  'playwright',
  'browserstack',
  'k6',
] as const;

export type ExecutionSource =
  (typeof EXECUTION_SOURCES)[number];

export const EXECUTION_ORIGINS = [
  'local',
  'github-actions',
] as const;

export type ExecutionOrigin =
  (typeof EXECUTION_ORIGINS)[number];

export const EXECUTION_STATUSES = [
  'completed',
  'failed-to-start',
  'interrupted',
  'cancelled',
] as const;

export type ExecutionStatus =
  (typeof EXECUTION_STATUSES)[number];

export const EVIDENCE_COMPLETENESS_STATUSES = [
  'complete',
  'partial',
  'missing',
] as const;

export type EvidenceCompleteness =
  (typeof EVIDENCE_COMPLETENESS_STATUSES)[number];
