import { test as base, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { AuthApi } from '../api/clients/AuthApi';
import { UsersApi } from '../api/clients/UsersApi';
import { expectJsonResponse } from '../api/assertions/api.assertions';
import { expectTokenResponse } from '../api/assertions/auth.assertions';
import {
  LoginRequest,
  TokenResponse,
} from '../api/types/auth.types';
import {
  RegisterUserRequest,
  RegisterUserResponse,
} from '../api/types/user.types';

interface TemporaryCustomer {
  id: string;
  credentials: LoginRequest;
  profile: RegisterUserResponse;
}

interface AuthenticatedCustomer extends TemporaryCustomer {
  token: TokenResponse;
}

interface AuthFixtures {
  authApi: AuthApi;
  usersApi: UsersApi;
  customerCredentials: LoginRequest;
  adminCredentials: LoginRequest;
  temporaryCustomer: TemporaryCustomer;
  authenticatedCustomer: AuthenticatedCustomer;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value?.trim()) {
    throw new Error(`Required environment variable is missing: ${name}`);
  }

  return value;
}

export const test = base.extend<AuthFixtures>({
  // API clients
  authApi: async ({ request }, use) => {
    await use(new AuthApi(request));
  },

  usersApi: async ({ request }, use) => {
    await use(new UsersApi(request));
  },

  // Seeded account credentials
  customerCredentials: async ({}, use) => {
    await use({
      email: getRequiredEnv('TEST_USER_EMAIL'),
      password: getRequiredEnv('TEST_USER_PASSWORD'),
    });
  },

  adminCredentials: async ({}, use) => {
    await use({
      email: getRequiredEnv('TEST_ADMIN_EMAIL'),
      password: getRequiredEnv('TEST_ADMIN_PASSWORD'),
    });
  },

  // Temporary customer provisioning and cleanup
  temporaryCustomer: async (
    { authApi, usersApi, adminCredentials },
    use,
  ) => {
    const credentials: LoginRequest = {
      email: `automation.${randomUUID()}@example.com`,
      password: `Qa1!${randomUUID()}`,
    };

    const payload: RegisterUserRequest = {
      first_name: 'Automation',
      last_name: 'Test',
      ...credentials,
      dob: '1990-01-01',
      phone: '07700900123',
      address: {
        street: 'Test Street',
        house_number: '10',
        city: 'Edinburgh',
        state: 'Scotland',
        country: 'United Kingdom',
        postal_code: 'EH1 1AA',
      },
    };

    // Verify administrator access before creating test data
    const adminResponse = await authApi.login(adminCredentials);

    expectJsonResponse(adminResponse, 200);

    const adminToken: TokenResponse = await adminResponse.json();

    expectTokenResponse(adminToken);

    // Provision temporary customer
    const registrationResponse = await usersApi.registerUser(payload);

    expectJsonResponse(registrationResponse, 201);

    const profile: RegisterUserResponse =
      await registrationResponse.json();

    expect(profile.id).toEqual(expect.any(String));
    expect(profile.id.trim()).not.toBe('');

    try {
      expect(profile.email).toBe(credentials.email);

      // Provide the temporary customer to the test
      await use({
        id: profile.id,
        credentials,
        profile,
      });
    } finally {
      // Obtain a fresh administrator token for cleanup
      const cleanupLoginResponse =
        await authApi.login(adminCredentials);

      expectJsonResponse(cleanupLoginResponse, 200);

      const cleanupToken: TokenResponse =
        await cleanupLoginResponse.json();

      expectTokenResponse(cleanupToken);

      // Remove temporary customer
      const deletionResponse = await usersApi.deleteUser(
        profile.id,
        cleanupToken.access_token,
      );

      expect(
        deletionResponse.status(),
        `Cleanup failed for temporary customer ${profile.id}`,
      ).toBe(204);
    }
  },

  // Authenticated temporary customer
  authenticatedCustomer: async (
    { authApi, temporaryCustomer },
    use,
  ) => {
    const loginResponse = await authApi.login(
      temporaryCustomer.credentials,
    );

    expectJsonResponse(loginResponse, 200);

    const token: TokenResponse = await loginResponse.json();

    expectTokenResponse(token);

    await use({
      ...temporaryCustomer,
      token,
    });
  },
});

export { expect } from '@playwright/test';