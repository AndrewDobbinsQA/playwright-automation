import type { FunctionalCapabilityId } from '../types/capability-evidence';
import type { RepositoryRevision } from '../types/provenance';
import type {
  BrowserStackProject,
  BrowserStackScenario,
  PerformanceScenario,
  PlaywrightProject,
} from '../types/scope';
import type {
  PerformanceThresholdMetric,
  PerformanceThresholdUnit,
  PerformanceWorkload,
} from '../types/performance-result';

interface BaseFunctionalInventoryEntry {
  testId: string;
  file: string;
  titlePath: string[];
  capabilityId: FunctionalCapabilityId;
}

export interface PlaywrightInventoryEntry
  extends BaseFunctionalInventoryEntry {
  source: 'playwright';
  project: PlaywrightProject;
}

export interface BrowserStackInventoryEntry
  extends BaseFunctionalInventoryEntry {
  source: 'browserstack';
  project: BrowserStackProject;
  scenario: BrowserStackScenario;
}

export interface ExpectedPerformanceThreshold {
  metric: PerformanceThresholdMetric;
  expression: string;
  unit: PerformanceThresholdUnit;
}

export interface PerformanceInventoryEntry {
  source: 'k6';
  scenario: PerformanceScenario;
  file: string;
  capabilityId: 'api-performance';
  workload: PerformanceWorkload;
  thresholds: ExpectedPerformanceThreshold[];
  checks: string[];
}

export type FunctionalInventoryEntry =
  | PlaywrightInventoryEntry
  | BrowserStackInventoryEntry;

export type InventoryEntry =
  | FunctionalInventoryEntry
  | PerformanceInventoryEntry;

export interface ExpectedExecutionInventory {
  framework: RepositoryRevision;
  playwright: PlaywrightInventoryEntry[];
  browserstack: BrowserStackInventoryEntry[];
  performance: PerformanceInventoryEntry[];
}
