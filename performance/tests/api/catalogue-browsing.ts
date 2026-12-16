import { sleep } from 'k6';
import type { Options } from 'k6/options';

import {
  THINK_TIME_SECONDS,
  sharedPerformanceOptions,
} from '../../config/performance.config.ts';

import { ProductsClient } from '../../clients/ProductsClient.ts';
import { checkCatalogueResponse } from '../../helpers/response-checks.ts';

export const options: Options = {
  ...sharedPerformanceOptions,

  scenarios: {
    catalogue_browsing: {
      executor: 'constant-vus',
      vus: 10,
      duration: '60s',
      gracefulStop: '5s',
    },
  },

  thresholds: {
    'http_req_duration{phase:workload}': [
      'p(95)<100',
      'p(99)<200',
    ],
    'http_req_failed{phase:workload}': ['rate==0'],
    'checks{phase:workload}': ['rate==1'],
    'http_reqs{phase:workload}': ['count>=500'],
  },
};

const productsClient = new ProductsClient();

export function setup() {
  const response = productsClient.getProducts('warmup');

  if (response.status !== 200) {
    throw new Error(
      `Catalogue warm-up failed: HTTP ${response.status}`
    );
  }

  console.log(
    `Warm-up request duration: ${response.timings.duration.toFixed(2)}ms`
  );
}

export default function () {
  const response = productsClient.getProducts('workload');

  checkCatalogueResponse(response);

  sleep(THINK_TIME_SECONDS);
}
