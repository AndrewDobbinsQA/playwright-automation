import {
  test as base,
  type APIRequestContext,
} from '@playwright/test';
import { AuthApi } from '../api/clients/AuthApi';
import { ProductsApi } from '../api/clients/ProductsApi';
import { UsersApi } from '../api/clients/UsersApi';

interface ApiFixtures {
  apiRequest: APIRequestContext;
  authApi: AuthApi;
  productsApi: ProductsApi;
  usersApi: UsersApi;
}

export const test = base.extend<ApiFixtures>({
  // Dedicated API request context
  apiRequest: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: process.env.API_BASE_URL || 'http://localhost:8091',
      extraHTTPHeaders: {
        Accept: 'application/json',
      },
    });

    try {
      await use(context);
    } finally {
      await context.dispose();
    }
  },

  // API clients
  authApi: async ({ apiRequest }, use) => {
    await use(new AuthApi(apiRequest));
  },

  productsApi: async ({ apiRequest }, use) => {
    await use(new ProductsApi(apiRequest));
  },

  usersApi: async ({ apiRequest }, use) => {
    await use(new UsersApi(apiRequest));
  },
});

export { expect } from '@playwright/test';