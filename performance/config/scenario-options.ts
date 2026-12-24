import type { Options } from 'k6/options';
import type { PERFORMANCE_SCENARIO_DEFINITIONS } from './scenario-definitions.ts';

type ScenarioDefinition = (typeof PERFORMANCE_SCENARIO_DEFINITIONS)[keyof typeof PERFORMANCE_SCENARIO_DEFINITIONS];

export function createScenarioOptions(definition: ScenarioDefinition): Options {
  const { workload, scenarioName } = definition;
  const thresholds: Record<string, string[]> = {};

  for (const { metric, expression } of definition.thresholds) {
    (thresholds[metric] ??= []).push(expression);
  }

  return {
    scenarios: {
      [scenarioName]: {
        executor: workload.executor,
        vus: workload.virtualUsers,
        duration: `${workload.durationMs / 1_000}s`,
        gracefulStop: `${workload.gracefulStopMs / 1_000}s`,
      },
    },
    thresholds,
  };
}
