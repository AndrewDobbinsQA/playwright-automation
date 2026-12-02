import { test, expect } from '../../../fixtures/auth.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import { expectJwtStructure } from '../../../api/assertions/auth.assertions';
import { LogoutResponse } from '../../../api/types/auth.types';
import { UserProfile } from '../../../api/types/user.types';
import { tamperJwt } from '../../../api/utils/jwt.utils';

test.describe('Authentication API - Logout', () => {
  test('should successfully log out and invalidate the authentication token', async ({
    authApi,
    usersApi,
    authenticatedCustomer,
  }) => {
    const { token } = authenticatedCustomer;

    await test.step('Verify the authentication token is valid', async () => {
      const response = await usersApi.getCurrentUser(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
      expect(body.email).toBe(
        authenticatedCustomer.credentials.email,
      );
    });

    await test.step('Log out the authenticated customer', async () => {
      const response = await authApi.logout(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      const body: LogoutResponse = await response.json();

      expect(body).toEqual({
        message: 'Successfully logged out',
      });
    });

    await test.step('Verify the invalidated token cannot access protected endpoints', async () => {
      const response = await usersApi.getCurrentUser(
        token.access_token,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Unauthorized',
      });
    });
  });

  test('should reject refresh requests using a token invalidated by logout', async ({
    authApi,
    authenticatedCustomer,
  }) => {
    const { token } = authenticatedCustomer;

    await test.step('Log out the authenticated customer', async () => {
      const response = await authApi.logout(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      expect(await response.json()).toEqual({
        message: 'Successfully logged out',
      });
    });

    await test.step('Attempt to refresh the invalidated token', async () => {
      const response = await authApi.refresh(
        token.access_token,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Token is not valid',
      });
    });
  });

  test('should reject repeated logout requests using the same authentication token', async ({
    authApi,
    authenticatedCustomer,
  }) => {
    const { token } = authenticatedCustomer;

    await test.step('Perform the initial logout request', async () => {
      const response = await authApi.logout(
        token.access_token,
      );

      expectJsonResponse(response, 200);

      expect(await response.json()).toEqual({
        message: 'Successfully logged out',
      });
    });

    await test.step('Attempt to log out using the invalidated token', async () => {
      const response = await authApi.logout(
        token.access_token,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Unauthorized',
      });
    });
  });

  test('should reject logout requests without an authentication token', async ({
    authApi,
  }) => {
    const response = await authApi.logout();

    expectJsonResponse(response, 401);

    expect(await response.json()).toEqual({
      message: 'Unauthorized',
    });
  });

  test('should reject logout requests with a malformed authentication token', async ({
    authApi,
  }) => {
    const response = await authApi.logout('invalid-token');

    expectJsonResponse(response, 401);

    expect(await response.json()).toEqual({
      message: 'Unauthorized',
    });
  });

  test('should reject logout requests with a tampered authentication token', async ({
    authApi,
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

    await test.step('Tamper with the JWT signature and verify logout rejection', async () => {
      const tamperedToken = tamperJwt(token.access_token);

      expectJwtStructure(tamperedToken);

      expect(tamperedToken).not.toBe(token.access_token);

      const response = await authApi.logout(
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