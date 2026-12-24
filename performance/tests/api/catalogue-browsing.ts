import { sleep } from 'k6';
import type { Options } from 'k6/options';
import { PERFORMANCE_SCENARIO_DEFINITIONS } from '../../config/scenario-definitions.ts';
import { createScenarioOptions } from '../../config/scenario-options.ts';

import {
  sharedPerformanceOptions,
} from '../../config/performance.config.ts';

import { ProductsClient } from '../../clients/ProductsClient.ts';
import { checkCatalogueResponse } from '../../helpers/response-checks.ts';

const definition = PERFORMANCE_SCENARIO_DEFINITIONS['catalogue-browsing'];

export const options: Options = {
  ...sharedPerformanceOptions,
  ...createScenarioOptions(definition),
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

  sleep(definition.workload.thinkTimeMs / 1_000);
}
