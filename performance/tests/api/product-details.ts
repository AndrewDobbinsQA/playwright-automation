import { sleep } from 'k6';
import execution from 'k6/execution';
import type { Options } from 'k6/options';

import {
  THINK_TIME_SECONDS,
  sharedPerformanceOptions,
} from '../../config/performance.config.ts';

import { ProductsClient } from '../../clients/ProductsClient.ts';

import {
  extractProductIds,
  checkProductDetailsResponse,
} from '../../helpers/response-checks.ts';

interface SetupData {
  productIds: string[];
}

export const options: Options = {
  ...sharedPerformanceOptions,

  scenarios: {
    product_details: {
      executor: 'constant-vus',
      vus: 10,
      duration: '60s',
      gracefulStop: '5s',
    },
  },

  thresholds: {
    'http_req_duration{phase:workload}': [
      'p(95)<100',
      'p(99)<150',
    ],
    'http_req_failed{phase:workload}': ['rate==0'],
    'checks{phase:workload}': ['rate==1'],
    'http_reqs{phase:workload}': ['count>=500'],
  },
};

const productsClient = new ProductsClient();

export function setup(): SetupData {
  const catalogueResponse = productsClient.getProducts('warmup');
  const productIds = extractProductIds(catalogueResponse);

  console.log(`Discovered ${productIds.length} unique products`);

  for (const productId of productIds) {
    const response = productsClient.getProductById(
      productId,
      'warmup'
    );

    if (response.status !== 200) {
      throw new Error(
        `Product warm-up failed for ${productId}: HTTP ${response.status}`
      );
    }

    console.log(
      `Warm-up for ${productId}: ${response.timings.duration.toFixed(2)}ms`
    );
  }

  return { productIds };
}

export default function (data: SetupData) {
  const productIndex =
    execution.scenario.iterationInTest % data.productIds.length;

  const productId = data.productIds[productIndex];

  const response = productsClient.getProductById(
    productId,
    'workload'
  );

  checkProductDetailsResponse(response, productId);

  sleep(THINK_TIME_SECONDS);
}
