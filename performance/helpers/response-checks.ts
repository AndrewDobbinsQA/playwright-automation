import { check } from 'k6';
import type { Response } from 'k6/http';
import { PERFORMANCE_CHECK_NAMES } from '../config/scenario-definitions.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseResponseBody(response: Response): unknown {
  try {
    return response.json();
  } catch {
    return undefined;
  }
}

function hasEssentialProductAttributes(product: unknown): boolean {
  return isRecord(product) &&
    isNonEmptyString(product.id) &&
    isNonEmptyString(product.name) &&
    typeof product.price === 'number' &&
    Number.isFinite(product.price) &&
    product.price >= 0;
}

function hasValidNamedEntity(entity: unknown): boolean {
  return isRecord(entity) &&
    isNonEmptyString(entity.id) &&
    isNonEmptyString(entity.name);
}

export function checkCatalogueResponse(response: Response): boolean {
  const body = parseResponseBody(response);
  const catalogue = isRecord(body) ? body : undefined;
  const products = catalogue?.data;

  return check(
    response,
    {
      [PERFORMANCE_CHECK_NAMES.status]: (res) => res.status === 200,

      [PERFORMANCE_CHECK_NAMES.validJson]: () =>
        body !== undefined,

      [PERFORMANCE_CHECK_NAMES.currentPage]: () =>
        catalogue?.current_page === 1,

      [PERFORMANCE_CHECK_NAMES.nonEmptyCatalogue]: () =>
        Array.isArray(products) && products.length > 0,

      [PERFORMANCE_CHECK_NAMES.catalogueAttributes]: () =>
        Array.isArray(products) &&
        products.length > 0 &&
        products.every(hasEssentialProductAttributes),
    },
    {
      phase: 'workload',
    }
  );
}

export function checkProductDetailsResponse(
  response: Response,
  productId: string
): boolean {
  const body = parseResponseBody(response);
  const product = isRecord(body) ? body : undefined;
  const specs = product?.specs;

  return check(
    response,
    {
      [PERFORMANCE_CHECK_NAMES.status]: (res) => res.status === 200,

      [PERFORMANCE_CHECK_NAMES.validJson]: () =>
        body !== undefined,

      [PERFORMANCE_CHECK_NAMES.matchingProductId]: () =>
        product?.id === productId,

      [PERFORMANCE_CHECK_NAMES.productAttributes]: () =>
        hasEssentialProductAttributes(product),

      [PERFORMANCE_CHECK_NAMES.categoryAndBrand]: () =>
        hasValidNamedEntity(product?.category) &&
        hasValidNamedEntity(product?.brand),

      [PERFORMANCE_CHECK_NAMES.productSpecifications]: () =>
        Array.isArray(specs) &&
        specs.every(
          (spec: unknown) =>
            isRecord(spec) &&
            isNonEmptyString(spec.id) &&
            spec.product_id === productId &&
            isNonEmptyString(spec.spec_name) &&
            isNonEmptyString(spec.spec_value) &&
            (
              spec.spec_unit === null ||
              typeof spec.spec_unit === 'string'
            )
        ),
    },
    {
      phase: 'workload',
    }
  );
}

export function extractProductIds(response: Response): string[] {
  if (response.status !== 200) {
    throw new Error(
      `Product discovery failed: HTTP ${response.status}`
    );
  }

  const body = parseResponseBody(response);
  const products = isRecord(body) ? body.data : undefined;

  if (!Array.isArray(products) || products.length === 0) {
    throw new Error(
      'Product discovery failed: catalogue is empty or invalid'
    );
  }

  const productIds = products.map((product: unknown) => {
    if (!isRecord(product) || !isNonEmptyString(product.id)) {
      throw new Error(
        'Product discovery failed: invalid product ID'
      );
    }

    return product.id;
  });

  return [...new Set(productIds)].sort();
}
