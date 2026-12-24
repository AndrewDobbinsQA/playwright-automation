import { test, expect } from '@playwright/test';
import { buildPerformanceInventory } from '../../../evidence/inventory/performance-inventory';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../../performance/config/scenario-definitions';
import { createScenarioOptions } from '../../../performance/config/scenario-options';

const expected = [
  {
    scenario: 'catalogue-browsing',
    nativeName: 'catalogue_browsing',
    p99: 200,
    checks: ['status is 200', 'response contains valid JSON', 'current page is 1', 'product catalogue is non-empty', 'products contain essential attributes'],
  },
  {
    scenario: 'product-details',
    nativeName: 'product_details',
    p99: 150,
    checks: ['status is 200', 'response contains valid JSON', 'product ID matches requested ID', 'product contains essential attributes', 'product contains category and brand', 'product specifications are valid'],
  },
] as const;

test.describe('Performance inventory builder', () => {
  test('includes each supported scenario exactly once in deterministic order', () => {
    expect(buildPerformanceInventory().map(entry => entry.scenario)).toEqual(expected.map(item => item.scenario));
  });

  for (const item of expected) {
    test(`preserves source and specification metadata for ${item.scenario}`, () => {
      expect(buildPerformanceInventory().find(entry => entry.scenario === item.scenario)).toMatchObject({
        source: 'k6', capabilityId: 'api-performance',
        file: `performance/tests/api/${item.scenario}.ts`,
      });
    });

    test(`preserves workload for ${item.scenario}`, () => {
      expect(buildPerformanceInventory().find(entry => entry.scenario === item.scenario)?.workload).toEqual({
        executor: 'constant-vus', virtualUsers: 10, durationMs: 60_000,
        gracefulStopMs: 5_000, thinkTimeMs: 1_000,
      });
    });

    test(`preserves thresholds for ${item.scenario}`, () => {
      expect(buildPerformanceInventory().find(entry => entry.scenario === item.scenario)?.thresholds).toEqual([
        { metric: 'http_req_duration{phase:workload}', expression: 'p(95)<100', unit: 'milliseconds' },
        { metric: 'http_req_duration{phase:workload}', expression: `p(99)<${item.p99}`, unit: 'milliseconds' },
        { metric: 'http_req_failed{phase:workload}', expression: 'rate==0', unit: 'ratio' },
        { metric: 'checks{phase:workload}', expression: 'rate==1', unit: 'ratio' },
        { metric: 'http_reqs{phase:workload}', expression: 'count>=500', unit: 'count' },
      ]);
    });

    test(`preserves response check names for ${item.scenario}`, () => {
      expect(buildPerformanceInventory().find(entry => entry.scenario === item.scenario)?.checks).toEqual(item.checks);
    });
  }

  test('returns independent copies of nested configuration', () => {
    const baseline = buildPerformanceInventory();
    const modified = buildPerformanceInventory();
    modified[0].workload.virtualUsers = 99;
    modified[0].thresholds[0].expression = 'p(95)<999';
    modified[0].checks.push('unexpected check');
    expect(buildPerformanceInventory()).toEqual(baseline);
    expect(modified[1]).toEqual(baseline[1]);
  });
});

test.describe('Shared k6 scenario options', () => {
  for (const item of expected) {
    test(`generates native workload options for ${item.scenario}`, () => {
      const options = createScenarioOptions(PERFORMANCE_SCENARIO_DEFINITIONS[item.scenario]);
      expect(options.scenarios).toEqual({
        [item.nativeName]: { executor: 'constant-vus', vus: 10, duration: '60s', gracefulStop: '5s' },
      });
    });

    test(`groups native thresholds for ${item.scenario}`, () => {
      const options = createScenarioOptions(PERFORMANCE_SCENARIO_DEFINITIONS[item.scenario]);
      expect(options.thresholds).toEqual({
        'http_req_duration{phase:workload}': ['p(95)<100', `p(99)<${item.p99}`],
        'http_req_failed{phase:workload}': ['rate==0'],
        'checks{phase:workload}': ['rate==1'],
        'http_reqs{phase:workload}': ['count>=500'],
      });
    });
  }
});
