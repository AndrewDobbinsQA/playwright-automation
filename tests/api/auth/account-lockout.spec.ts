import { test, expect } from '../../../fixtures/auth.fixture';
import { AuthApi } from '../../../api/clients/AuthApi';
import { UsersApi } from '../../../api/clients/UsersApi';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import { expectTokenResponse } from '../../../api/assertions/auth.assertions';
import { expectAdminUserProfileStructure } from '../../../api/assertions/user.assertions';
import {
  LoginRequest,
  LoginErrorResponse,
  TokenResponse,
} from '../../../api/types/auth.types';
import { AdminUserProfile } from '../../../api/types/user.types';

const MAX_LOGIN_ATTEMPTS = 3;
const INCORRECT_PASSWORD = 'incorrectpassword';

async function getAdminToken(
  authApi: AuthApi,
  credentials: LoginRequest,
): Promise<string> {
  const response = await authApi.login(credentials);

  expectJsonResponse(response, 200);

  const body: TokenResponse = await response.json();

  expectTokenResponse(body);

  return body.access_token;
}

async function expectFailedLogin(
  authApi: AuthApi,
  email: string,
): Promise<void> {
  const response = await authApi.login({
    email,
    password: INCORRECT_PASSWORD,
  });

  expectJsonResponse(response, 401);

  const body: LoginErrorResponse = await response.json();

  expect(body).toEqual({
    error: 'Unauthorized',
  });
}

async function expectFailedLoginAttempts(
  usersApi: UsersApi,
  userId: string,
  adminToken: string,
  expectedAttempts: number,
): Promise<void> {
  const response = await usersApi.getUser(
    userId,
    adminToken,
  );

  expectJsonResponse(response, 200);

  const body: AdminUserProfile = await response.json();

  expectAdminUserProfileStructure(body);

  expect(body.id).toBe(userId);
  expect(body.role).toBe('user');
  expect(body.enabled).toBe(true);

  expect(
    body.failed_login_attempts,
    'Failed login attempt counter',
  ).toBe(expectedAttempts);
}

test.describe('Authentication API - Account Lockout', () => {
  test('should increment the failed login attempt counter up to the lockout threshold', async ({
    authApi,
    usersApi,
    adminCredentials,
    temporaryCustomer,
  }) => {
    const adminToken = await getAdminToken(
      authApi,
      adminCredentials,
    );

    await test.step('Verify initial account state', async () => {
      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        0,
      );
    });

    for (
      let attempt = 1;
      attempt <= MAX_LOGIN_ATTEMPTS;
      attempt++
    ) {
      await test.step(
        `Verify failed login attempt ${attempt}`,
        async () => {
          await expectFailedLogin(
            authApi,
            temporaryCustomer.credentials.email,
          );

          await expectFailedLoginAttempts(
            usersApi,
            temporaryCustomer.id,
            adminToken,
            attempt,
          );
        },
      );
    }
  });

  test('should reject valid credentials once the account is locked', async ({
    authApi,
    usersApi,
    adminCredentials,
    temporaryCustomer,
  }) => {
    const adminToken = await getAdminToken(
      authApi,
      adminCredentials,
    );

    await test.step('Reach the account lockout threshold', async () => {
      for (
        let attempt = 1;
        attempt <= MAX_LOGIN_ATTEMPTS;
        attempt++
      ) {
        await expectFailedLogin(
          authApi,
          temporaryCustomer.credentials.email,
        );
      }

      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        MAX_LOGIN_ATTEMPTS,
      );
    });

    await test.step('Attempt authentication with valid credentials', async () => {
      const response = await authApi.login(
        temporaryCustomer.credentials,
      );

      expectJsonResponse(response, 423);

      const body: LoginErrorResponse = await response.json();

      expect(body).toEqual({
        error:
          'Account locked, too many failed attempts. Please contact the administrator.',
      });
    });

    await test.step('Verify the failed login attempt counter remains unchanged', async () => {
      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        MAX_LOGIN_ATTEMPTS,
      );
    });
  });

  test('should reset the failed login attempt counter after successful authentication', async ({
    authApi,
    usersApi,
    adminCredentials,
    temporaryCustomer,
  }) => {
    const adminToken = await getAdminToken(
      authApi,
      adminCredentials,
    );

    await test.step('Record unsuccessful login attempts below the lockout threshold', async () => {
      for (
        let attempt = 1;
        attempt < MAX_LOGIN_ATTEMPTS;
        attempt++
      ) {
        await expectFailedLogin(
          authApi,
          temporaryCustomer.credentials.email,
        );
      }

      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        MAX_LOGIN_ATTEMPTS - 1,
      );
    });

    await test.step('Authenticate successfully with valid credentials', async () => {
      const response = await authApi.login(
        temporaryCustomer.credentials,
      );

      expectJsonResponse(response, 200);

      const body: TokenResponse = await response.json();

      expectTokenResponse(body);
    });

    await test.step('Verify the failed login attempt counter has been reset', async () => {
      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        0,
      );
    });

    await test.step('Verify subsequent failed attempts are counted from zero', async () => {
      await expectFailedLogin(
        authApi,
        temporaryCustomer.credentials.email,
      );

      await expectFailedLoginAttempts(
        usersApi,
        temporaryCustomer.id,
        adminToken,
        1,
      );
    });
  });
});