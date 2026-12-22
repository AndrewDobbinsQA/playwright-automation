import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../performance/config/scenario-definitions';
import { PERFORMANCE_SCENARIOS } from '../types/scope';
import type { PerformanceInventoryEntry } from './types';

export function buildPerformanceInventory(): PerformanceInventoryEntry[] {
  return PERFORMANCE_SCENARIOS.map((scenario): PerformanceInventoryEntry => {
    const definition = PERFORMANCE_SCENARIO_DEFINITIONS[scenario];

    return {
      source: 'k6',
      scenario,
      file: definition.file,
      capabilityId: 'api-performance',
      workload: { ...definition.workload },
      thresholds: definition.thresholds.map(threshold => ({ ...threshold })),
      checks: [...definition.checks],
    };
  });
}
