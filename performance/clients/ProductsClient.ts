import http from 'k6/http';
import type { Response } from 'k6/http';

import { API_BASE_URL } from '../config/performance.config.ts';

export class ProductsClient {
  getProducts(phase: 'warmup' | 'workload'): Response {
    return http.get(`${API_BASE_URL}/products`, {
      tags: {
        name: 'GET /products',
        phase,
      },
    });
  }

  getProductById(
    productId: string,
    phase: 'warmup' | 'workload'
  ): Response {
    return http.get(`${API_BASE_URL}/products/${productId}`, {
      tags: {
        name: 'GET /products/{id}',
        phase,
      },
    });
  }
}
