export const PERFORMANCE_CHECK_NAMES = {
  status: 'status is 200',
  validJson: 'response contains valid JSON',
  currentPage: 'current page is 1',
  nonEmptyCatalogue: 'product catalogue is non-empty',
  catalogueAttributes: 'products contain essential attributes',
  matchingProductId: 'product ID matches requested ID',
  productAttributes: 'product contains essential attributes',
  categoryAndBrand: 'product contains category and brand',
  productSpecifications: 'product specifications are valid',
} as const;

const sharedWorkload = {
  executor: 'constant-vus',
  virtualUsers: 10,
  durationMs: 60_000,
  gracefulStopMs: 5_000,
  thinkTimeMs: 1_000,
} as const;

function createThresholds(p99Ms: number) {
  return [
    { metric: 'http_req_duration{phase:workload}', expression: 'p(95)<100', unit: 'milliseconds' },
    { metric: 'http_req_duration{phase:workload}', expression: `p(99)<${p99Ms}`, unit: 'milliseconds' },
    { metric: 'http_req_failed{phase:workload}', expression: 'rate==0', unit: 'ratio' },
    { metric: 'checks{phase:workload}', expression: 'rate==1', unit: 'ratio' },
    { metric: 'http_reqs{phase:workload}', expression: 'count>=500', unit: 'count' },
  ] as const;
}

export const PERFORMANCE_SCENARIO_DEFINITIONS = {
  'catalogue-browsing': {
    file: 'performance/tests/api/catalogue-browsing.ts',
    scenarioName: 'catalogue_browsing',
    workload: { ...sharedWorkload },
    thresholds: createThresholds(200),
    checks: [
      PERFORMANCE_CHECK_NAMES.status,
      PERFORMANCE_CHECK_NAMES.validJson,
      PERFORMANCE_CHECK_NAMES.currentPage,
      PERFORMANCE_CHECK_NAMES.nonEmptyCatalogue,
      PERFORMANCE_CHECK_NAMES.catalogueAttributes,
    ],
  },
  'product-details': {
    file: 'performance/tests/api/product-details.ts',
    scenarioName: 'product_details',
    workload: { ...sharedWorkload },
    thresholds: createThresholds(150),
    checks: [
      PERFORMANCE_CHECK_NAMES.status,
      PERFORMANCE_CHECK_NAMES.validJson,
      PERFORMANCE_CHECK_NAMES.matchingProductId,
      PERFORMANCE_CHECK_NAMES.productAttributes,
      PERFORMANCE_CHECK_NAMES.categoryAndBrand,
      PERFORMANCE_CHECK_NAMES.productSpecifications,
    ],
  },
} as const;
