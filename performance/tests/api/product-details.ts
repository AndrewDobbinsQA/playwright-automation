import { sleep } from 'k6';
import execution from 'k6/execution';
import type { Options } from 'k6/options';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../config/scenario-definitions.ts';
import { createScenarioOptions } from '../../config/scenario-options.ts';

import {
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

const definition = PERFORMANCE_SCENARIO_DEFINITIONS['product-details'];

export const options: Options = {
  ...sharedPerformanceOptions,
  ...createScenarioOptions(definition),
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

  sleep(definition.workload.thinkTimeMs / 1_000);
}
