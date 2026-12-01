import { randomUUID } from 'node:crypto';
import { test, expect } from '../../../fixtures/auth.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import { expectTokenResponse } from '../../../api/assertions/auth.assertions';
import {
  expectCustomerProfileStructure,
  expectAdminUserProfileStructure,
} from '../../../api/assertions/user.assertions';
import {
  TokenResponse,
  LoginErrorResponse,
} from '../../../api/types/auth.types';
import {
  UserProfile,
  AdminUserProfile,
} from '../../../api/types/user.types';

test.describe('Authentication API - Login', () => {
  test('should authenticate a customer with valid credentials', async ({
    authApi,
    usersApi,
    temporaryCustomer,
  }) => {
    const response = await authApi.login(
      temporaryCustomer.credentials,
    );

    expectJsonResponse(response, 200);

    const body: TokenResponse = await response.json();

    expectTokenResponse(body);

    const profileResponse = await usersApi.getCurrentUser(
      body.access_token,
    );

    expectJsonResponse(profileResponse, 200);

    const profile: UserProfile = await profileResponse.json();

    expectCustomerProfileStructure(profile);

    expect(profile.id).toBe(temporaryCustomer.id);
    expect(profile.email).toBe(
      temporaryCustomer.credentials.email,
    );
    expect(profile.first_name).toBe(
      temporaryCustomer.profile.first_name,
    );
    expect(profile.last_name).toBe(
      temporaryCustomer.profile.last_name,
    );
  });

  test('should authenticate an administrator with valid credentials', async ({
    authApi,
    usersApi,
    adminCredentials,
  }) => {
    const response = await authApi.login(adminCredentials);

    expectJsonResponse(response, 200);

    const body: TokenResponse = await response.json();

    expectTokenResponse(body);

    const profileResponse = await usersApi.getCurrentUser(
      body.access_token,
    );

    expectJsonResponse(profileResponse, 200);

    const profile: AdminUserProfile =
      await profileResponse.json();

    expectAdminUserProfileStructure(profile);

    expect(profile.email).toBe(adminCredentials.email);
    expect(profile.role).toBe('admin');
    expect(profile.enabled).toBe(true);
  });

  test('should reject a valid email with an incorrect password', async ({
    authApi,
    temporaryCustomer,
  }) => {
    const response = await authApi.login({
      email: temporaryCustomer.credentials.email,
      password: 'incorrectpassword',
    });

    expectJsonResponse(response, 401);

    const body: LoginErrorResponse = await response.json();

    expect(body).toEqual({
      error: 'Unauthorized',
    });
  });

  test('should reject an unknown email with a valid password', async ({
    authApi,
    customerCredentials,
  }) => {
    const response = await authApi.login({
      email: `unknown.${randomUUID()}@example.com`,
      password: customerCredentials.password,
    });

    expectJsonResponse(response, 401);

    const body: LoginErrorResponse = await response.json();

    expect(body).toEqual({
      error: 'Unauthorized',
    });
  });

  test('should reject an unknown email with an incorrect password', async ({
    authApi,
  }) => {
    const response = await authApi.login({
      email: `unknown.${randomUUID()}@example.com`,
      password: 'incorrectpassword',
    });

    expectJsonResponse(response, 401);

    const body: LoginErrorResponse = await response.json();

    expect(body).toEqual({
      error: 'Unauthorized',
    });
  });

  const invalidCredentialScenarios: {
    description: string;
    payload: Record<string, unknown>;
  }[] = [
    {
      description: 'missing email',
      payload: {
        password: 'TestPassword1!',
      },
    },
    {
      description: 'missing password',
      payload: {
        email: 'unknown@example.com',
      },
    },
    {
      description: 'missing both credentials',
      payload: {},
    },
    {
      description: 'empty email',
      payload: {
        email: '',
        password: 'TestPassword1!',
      },
    },
    {
      description: 'empty password',
      payload: {
        email: 'unknown@example.com',
        password: '',
      },
    },
    {
      description: 'empty both credentials',
      payload: {
        email: '',
        password: '',
      },
    },
  ];

  for (const scenario of invalidCredentialScenarios) {
    test(`should reject login with ${scenario.description}`, async ({
      authApi,
    }) => {
      const response = await authApi.loginWithInvalidPayload(
        scenario.payload,
      );

      expectJsonResponse(response, 401);

      const body: LoginErrorResponse = await response.json();

      expect(body).toEqual({
        error: 'Invalid login request',
      });
    });
  }

  test('should reject a malformed email address', async ({
    authApi,
    customerCredentials,
  }) => {
    const response = await authApi.login({
      email: 'invalid-email',
      password: customerCredentials.password,
    });

    expectJsonResponse(response, 401);

    const body: LoginErrorResponse = await response.json();

    expect(body).toEqual({
      error: 'Unauthorized',
    });
  });
});