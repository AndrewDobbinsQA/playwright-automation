import { PERFORMANCE_SCENARIOS, type ExecutionScope, type PerformanceScenario } from '../types/scope';

export type PerformanceScope = Extract<ExecutionScope, { source: 'k6' }>;

export function parsePerformanceScope(args: readonly string[]): PerformanceScope {
  if (args.length === 0) return { source: 'k6', mode: 'full' };

  const scenarios: PerformanceScenario[] = [];
  for (const arg of args) {
    const scenario = PERFORMANCE_SCENARIOS.find(value => value === arg);
    if (!scenario) throw new Error('Unsupported performance scenario selection');
    if (scenarios.includes(scenario)) throw new Error('Duplicate performance scenario selection');
    scenarios.push(scenario);
  }
  return { source: 'k6', mode: 'targeted', scenarios };
}
