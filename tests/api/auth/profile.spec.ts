import { test, expect } from '../../../fixtures/auth.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import {
  expectJwtStructure,
  expectTokenResponse,
} from '../../../api/assertions/auth.assertions';
import {
  expectCustomerProfileStructure,
  expectAdminUserProfileStructure,
} from '../../../api/assertions/user.assertions';
import { TokenResponse } from '../../../api/types/auth.types';
import {
  UserProfile,
  AdminUserProfile,
} from '../../../api/types/user.types';
import { tamperJwt } from '../../../api/utils/jwt.utils';

test.describe('Authentication API - User Profile', () => {
  test('should retrieve the authenticated customer profile', async ({
    usersApi,
    authenticatedCustomer,
  }) => {
    const response = await usersApi.getCurrentUser(
      authenticatedCustomer.token.access_token,
    );

    expectJsonResponse(response, 200);

    const body: UserProfile = await response.json();

    expectCustomerProfileStructure(body);

    expect(body).toMatchObject({
      id: authenticatedCustomer.id,
      first_name: authenticatedCustomer.profile.first_name,
      last_name: authenticatedCustomer.profile.last_name,
      email: authenticatedCustomer.credentials.email,
      dob: authenticatedCustomer.profile.dob,
      phone: authenticatedCustomer.profile.phone,
      created_at: authenticatedCustomer.profile.created_at,
      totp_enabled: false,
    });

    expect(body.address).toEqual(
      authenticatedCustomer.profile.address,
    );
  });

  test('should retrieve the authenticated administrator profile', async ({
    authApi,
    usersApi,
    adminCredentials,
  }) => {
    const loginResponse = await authApi.login(
      adminCredentials,
    );

    expectJsonResponse(loginResponse, 200);

    const token: TokenResponse = await loginResponse.json();

    expectTokenResponse(token);

    const response = await usersApi.getCurrentUser(
      token.access_token,
    );

    expectJsonResponse(response, 200);

    const body: AdminUserProfile = await response.json();

    expectAdminUserProfileStructure(body);

    expect(body).toMatchObject({
      email: adminCredentials.email,
      role: 'admin',
      enabled: true,
      failed_login_attempts: 0,
      totp_enabled: false,
    });
  });

  test('should reject profile requests without an authentication token', async ({
    usersApi,
  }) => {
    const response = await usersApi.getCurrentUser();

    expectJsonResponse(response, 401);

    expect(await response.json()).toEqual({
      message: 'Unauthorized',
    });
  });

  test('should reject profile requests with a malformed authentication token', async ({
    usersApi,
  }) => {
    const response = await usersApi.getCurrentUser(
      'invalid-token',
    );

    expectJsonResponse(response, 401);

    expect(await response.json()).toEqual({
      message: 'Unauthorized',
    });
  });

  test('should reject profile requests with a tampered authentication token', async ({
    usersApi,
    authenticatedCustomer,
  }) => {
    const { token } = authenticatedCustomer;

    await test.step('Verify the original token is valid', async () => {
      const response = await usersApi.getCurrentUser(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
    });

    await test.step('Tamper with the JWT signature and verify rejection', async () => {
      const tamperedToken = tamperJwt(token.access_token);

      expectJwtStructure(tamperedToken);

      expect(tamperedToken).not.toBe(token.access_token);

      const response = await usersApi.getCurrentUser(
        tamperedToken,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Unauthorized',
      });
    });

    await test.step('Verify the original token remains valid', async () => {
      const response = await usersApi.getCurrentUser(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
    });
  });
});