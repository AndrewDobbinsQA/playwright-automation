import { test, expect } from '../../../fixtures/auth.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import { expectTokenResponse } from '../../../api/assertions/auth.assertions';
import { expectCustomerProfileStructure } from '../../../api/assertions/user.assertions';
import type { AuthApi } from '../../../api/clients/AuthApi';
import type { UsersApi } from '../../../api/clients/UsersApi';
import type {
  LoginRequest,
  TokenResponse,
} from '../../../api/types/auth.types';
import type { UserProfile } from '../../../api/types/user.types';
import type { Page } from '@playwright/test';
import { LoginPage } from '../../../pages/LoginPage';
import { AccountPage } from '../../../pages/AccountPage';
import { ProfilePage } from '../../../pages/ProfilePage';

const UPDATED_PHONE = '07700900456';
const UPDATED_CITY = 'Perth';

const KNOWN_DEFECT_URL =
  'https://github.com/AndrewDobbinsQA/playwright-automation/issues/24';

async function retrieveCustomerProfile(
  authApi: AuthApi,
  usersApi: UsersApi,
  credentials: LoginRequest,
  customerId: string,
): Promise<UserProfile> {
  const loginResponse = await authApi.login(credentials);

  expectJsonResponse(loginResponse, 200);

  const token: TokenResponse = await loginResponse.json();

  expectTokenResponse(token);

  const profileResponse = await usersApi.getCurrentUser(
    token.access_token,
  );

  expectJsonResponse(profileResponse, 200);

  const profile: UserProfile = await profileResponse.json();

  expectCustomerProfileStructure(profile);

  expect(profile.id).toBe(customerId);
  expect(profile.email).toBe(credentials.email);

  return profile;
}

async function updateProfileThroughUi(
  page: Page,
  credentials: LoginRequest,
  originalProfile: UserProfile,
): Promise<void> {
  const loginPage = new LoginPage(page);
  const accountPage = new AccountPage(page);
  const profilePage = new ProfilePage(page);

  await loginPage.goto();

  await loginPage.login(
    credentials.email,
    credentials.password,
  );

  await expect(page).toHaveURL(/\/account$/);
  await expect(accountPage.heading).toHaveText('My account');

  await accountPage.openProfile();

  await expect(page).toHaveURL(/\/account\/profile$/);
  await expect(profilePage.heading).toHaveText('Profile');

  await test.step('Wait for customer profile data to populate the form', async () => {
    await expect(profilePage.emailInput).toHaveValue(
      originalProfile.email,
    );

    await expect(profilePage.phoneInput).toHaveValue(
      originalProfile.phone ?? '',
    );

    await expect(profilePage.cityInput).toHaveValue(
      originalProfile.address.city,
    );
  });

  await profilePage.updateContactDetails(
    UPDATED_PHONE,
    UPDATED_CITY,
  );

  await expect(
    profilePage.updateSuccessMessage,
  ).toBeVisible();
}

test.describe('Combined customer profile', () => {
  test('should persist customer profile changes made through the UI', async ({
    page,
    authApi,
    usersApi,
    temporaryCustomer,
  }) => {
    const { id, credentials } = temporaryCustomer;

    const originalProfile = await test.step(
      'Retrieve original customer profile through the REST API',
      async () => {
        const profile = await retrieveCustomerProfile(
          authApi,
          usersApi,
          credentials,
          id,
        );

        expect(profile.phone).not.toBe(UPDATED_PHONE);
        expect(profile.address.city).not.toBe(UPDATED_CITY);

        return profile;
      },
    );

    await test.step(
      'Update customer phone number and city through the UI',
      async () => {
        await updateProfileThroughUi(
          page,
          credentials,
          originalProfile,
        );
      },
    );

    const updatedProfile = await test.step(
      'Retrieve updated customer profile through the REST API',
      async () => {
        return retrieveCustomerProfile(
          authApi,
          usersApi,
          credentials,
          id,
        );
      },
    );

    await test.step(
      'Verify modified customer attributes have persisted',
      async () => {
        expect(updatedProfile.phone).toBe(UPDATED_PHONE);
        expect(updatedProfile.address.city).toBe(UPDATED_CITY);

        expect(updatedProfile.phone).not.toBe(
          originalProfile.phone,
        );

        expect(updatedProfile.address.city).not.toBe(
          originalProfile.address.city,
        );
      },
    );
  });

  test('should preserve unmodified customer attributes following a UI profile update', async ({
    page,
    authApi,
    usersApi,
    temporaryCustomer,
  }) => {
    const { id, credentials } = temporaryCustomer;

    const originalProfile = await test.step(
      'Retrieve original customer profile through the REST API',
      async () => {
        const profile = await retrieveCustomerProfile(
          authApi,
          usersApi,
          credentials,
          id,
        );

        expect(profile.phone).not.toBe(UPDATED_PHONE);
        expect(profile.address.city).not.toBe(UPDATED_CITY);

        expect(profile.address.house_number).toEqual(
          expect.any(String),
        );

        expect(profile.address.house_number).not.toBe('');

        return profile;
      },
    );

    await test.step(
      'Update customer phone number and city through the UI',
      async () => {
        await updateProfileThroughUi(
          page,
          credentials,
          originalProfile,
        );
      },
    );

    const updatedProfile = await test.step(
      'Retrieve updated customer profile through the REST API',
      async () => {
        return retrieveCustomerProfile(
          authApi,
          usersApi,
          credentials,
          id,
        );
      },
    );

    await test.step(
      'Verify intended profile changes have persisted',
      async () => {
        expect(updatedProfile.phone).toBe(UPDATED_PHONE);
        expect(updatedProfile.address.city).toBe(UPDATED_CITY);
      },
    );

    await test.step(
      'Verify unmodified customer attributes have been preserved',
      async () => {
        expect(updatedProfile).toMatchObject({
          id: originalProfile.id,
          provider: originalProfile.provider,
          first_name: originalProfile.first_name,
          last_name: originalProfile.last_name,
          dob: originalProfile.dob,
          email: originalProfile.email,
          totp_enabled: originalProfile.totp_enabled,
          created_at: originalProfile.created_at,
          address: {
            street: originalProfile.address.street,
            state: originalProfile.address.state,
            country: originalProfile.address.country,
            postal_code: originalProfile.address.postal_code,
          },
        });
      },
    );

    await test.step(
      'Verify existing house number has been preserved',
      async () => {
        test.fail(
          updatedProfile.address.house_number === null,
          `Known defect: ${KNOWN_DEFECT_URL}`,
        );

        expect(
          updatedProfile.address.house_number,
          'Existing customer house number',
        ).toBe(originalProfile.address.house_number);
      },
    );
  });
});