import { APIResponse } from '@playwright/test';
import { test, expect } from '../../../fixtures/auth.fixture';
import { expectKnownFailure } from '../../../helpers/expected-failure';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import {
  expectJwtStructure,
  expectTokenResponse,
} from '../../../api/assertions/auth.assertions';
import { TokenResponse } from '../../../api/types/auth.types';
import { UserProfile } from '../../../api/types/user.types';
import { tamperJwt } from '../../../api/utils/jwt.utils';

const KNOWN_DEFECT_URL =
  'https://github.com/AndrewDobbinsQA/playwright-automation/issues/19';

const TOKEN_PARSING_DEFECT = {
  message: 'Token could not be parsed from the request.',
  exception: 'Tymon\\JWTAuth\\Exceptions\\JWTException',
};

const TOKEN_SIGNATURE_DEFECT = {
  message: 'Token Signature could not be verified.',
  exception: 'Tymon\\JWTAuth\\Exceptions\\TokenInvalidException',
};

async function expectRefreshRejection(
  response: APIResponse,
  expectedStatuses: number[],
  knownDefectSignature: {
    message: string;
    exception: string;
  },
): Promise<void> {
  expect(response.headers()['content-type']).toContain(
    'application/json',
  );

  const body = await response.json();

  // Identify the known defect before applying an expected failure.
  if (response.status() === 500) {
    expect(body).toMatchObject(knownDefectSignature);
  }

  await expectKnownFailure(
    response.status() === 500,
    KNOWN_DEFECT_URL,
    () => {
      expect(
        expectedStatuses,
        'Expected client error status',
      ).toContain(response.status());
    },
  );

  expect(body.message).toEqual(expect.any(String));
  expect(body.message.trim()).not.toBe('');

  // Client errors must not expose internal exception details.
  expect(body).not.toHaveProperty('exception');
  expect(body).not.toHaveProperty('file');
  expect(body).not.toHaveProperty('line');
  expect(body).not.toHaveProperty('trace');
  expect(body).not.toHaveProperty('access_token');
}

test.describe('Authentication API - Token Refresh', () => {
  test('should refresh a valid authentication token and invalidate the original token', async ({
    authApi,
    usersApi,
    authenticatedCustomer,
  }) => {
    const { token: originalToken } = authenticatedCustomer;

    await test.step('Verify the original token is valid', async () => {
      const response = await usersApi.getCurrentUser(
        originalToken.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
      expect(body.email).toBe(
        authenticatedCustomer.credentials.email,
      );
    });

    const refreshedToken = await test.step(
      'Refresh the original authentication token',
      async () => {
        const response = await authApi.refresh(
          originalToken.access_token,
        );

        expectJsonResponse(response, 200);

        const body: TokenResponse = await response.json();

        expectTokenResponse(body);

        expect(body.access_token).not.toBe(
          originalToken.access_token,
        );

        return body;
      },
    );

    await test.step('Verify the refreshed token is valid', async () => {
      const response = await usersApi.getCurrentUser(
        refreshedToken.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
      expect(body.email).toBe(
        authenticatedCustomer.credentials.email,
      );
    });

    await test.step('Verify the original token is invalidated', async () => {
      const response = await usersApi.getCurrentUser(
        originalToken.access_token,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Unauthorized',
      });
    });
  });

  test('should reject refresh requests using a previously invalidated token', async ({
    authApi,
    usersApi,
    authenticatedCustomer,
  }) => {
    const { token: originalToken } = authenticatedCustomer;

    const refreshedToken = await test.step(
      'Refresh the original authentication token',
      async () => {
        const response = await authApi.refresh(
          originalToken.access_token,
        );

        expectJsonResponse(response, 200);

        const body: TokenResponse = await response.json();

        expectTokenResponse(body);

        expect(body.access_token).not.toBe(
          originalToken.access_token,
        );

        return body;
      },
    );

    await test.step('Attempt to refresh the invalidated token', async () => {
      const response = await authApi.refresh(
        originalToken.access_token,
      );

      expectJsonResponse(response, 401);

      expect(await response.json()).toEqual({
        message: 'Token is not valid',
      });
    });

    await test.step('Verify the refreshed token remains valid', async () => {
      const response = await usersApi.getCurrentUser(
        refreshedToken.access_token,
      );

      expectJsonResponse(response, 200);

      const body: UserProfile = await response.json();

      expect(body.id).toBe(authenticatedCustomer.id);
    });
  });

  test('should reject refresh requests without an authentication token', async ({
    authApi,
  }) => {
    const response = await authApi.refresh();

    await expectRefreshRejection(
      response,
      [401],
      TOKEN_PARSING_DEFECT,
    );
  });

  test('should reject refresh requests with a malformed authentication token', async ({
    authApi,
  }) => {
    const response = await authApi.refresh('invalid-token');

    await expectRefreshRejection(
      response,
      [400, 401],
      TOKEN_PARSING_DEFECT,
    );
  });

  test('should reject refresh requests with a tampered authentication token', async ({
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

    const tamperedToken = tamperJwt(token.access_token);

    expectJwtStructure(tamperedToken);
    expect(tamperedToken).not.toBe(token.access_token);

    const response = await authApi.refresh(tamperedToken);

    await test.step('Verify the original token remains valid', async () => {
      const profileResponse = await usersApi.getCurrentUser(
        token.access_token,
      );

      expectJsonResponse(profileResponse, 200);

      const body: UserProfile = await profileResponse.json();

      expect(body.id).toBe(authenticatedCustomer.id);
    });

    await test.step('Verify the tampered token is rejected', async () => {
      await expectRefreshRejection(
        response,
        [400, 401],
        TOKEN_SIGNATURE_DEFECT,
      );
    });
  });
});
