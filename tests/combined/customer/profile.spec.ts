import { test, expect } from '../../../fixtures/combined.fixture';
import { expectKnownFailure } from '../../../helpers/expected-failure';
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
import type { DatabaseClient } from '../../../database/clients/DatabaseClient';
import type { CustomerProfileRecord } from '../../../database/types/customer.types';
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

async function retrieveCustomerDatabaseRecord(
  databaseClient: DatabaseClient,
  customerId: string,
): Promise<CustomerProfileRecord> {
  const records = await databaseClient.query<CustomerProfileRecord>(
    `SELECT
       id,
       provider,
       first_name,
       last_name,
       email,
       phone,
       street,
       house_number,
       city,
       state,
       country,
       postal_code,
       totp_enabled
     FROM users
     WHERE id = ?`,
    [customerId],
  );

  expect(records, 'Matching customer database records').toHaveLength(1);

  return records[0];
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
  test('should persist customer profile changes made through the UI', { tag: '@combined-ui-api-database' }, async ({
    page,
    authApi,
    usersApi,
    temporaryCustomer,
    databaseClient,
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

    const originalDatabaseProfile = await test.step(
      'Retrieve and verify original customer profile in the database',
      async () => {
        const record = await retrieveCustomerDatabaseRecord(
          databaseClient,
          id,
        );

        expect(record.id, 'Customer ID').toBe(originalProfile.id);

        expect(record.email, 'Customer email').toBe(
          originalProfile.email,
        );

        expect(record.phone, 'Original phone number').toBe(
          originalProfile.phone,
        );

        expect(record.city, 'Original city').toBe(
          originalProfile.address.city,
        );

        expect(record.phone).not.toBe(UPDATED_PHONE);
        expect(record.city).not.toBe(UPDATED_CITY);

        return record;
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

    await test.step(
      'Verify modified customer attributes have persisted in the database',
      async () => {
        const updatedDatabaseProfile =
          await retrieveCustomerDatabaseRecord(databaseClient, id);

        expect(updatedDatabaseProfile.phone, 'Persisted phone number').toBe(
          UPDATED_PHONE,
        );

        expect(updatedDatabaseProfile.city, 'Persisted city').toBe(
          UPDATED_CITY,
        );

        expect(updatedDatabaseProfile.phone, 'API and database phone consistency').toBe(
          updatedProfile.phone,
        );

        expect(updatedDatabaseProfile.city, 'API and database city consistency').toBe(
          updatedProfile.address.city,
        );

        expect(updatedDatabaseProfile.phone).not.toBe(
          originalDatabaseProfile.phone,
        );

        expect(updatedDatabaseProfile.city).not.toBe(
          originalDatabaseProfile.city,
        );
      },
    );
  });

  test('should preserve unmodified customer attributes following a UI profile update', { tag: '@combined-ui-api-database' }, async ({
    page,
    authApi,
    usersApi,
    temporaryCustomer,
    databaseClient,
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

    const originalDatabaseProfile = await test.step(
      'Retrieve and verify original customer profile in the database',
      async () => {
        const record = await retrieveCustomerDatabaseRecord(
          databaseClient,
          id,
        );

        expect(record, 'Original database customer profile').toMatchObject({
          id: originalProfile.id,
          provider: originalProfile.provider,
          first_name: originalProfile.first_name,
          last_name: originalProfile.last_name,
          email: originalProfile.email,
          phone: originalProfile.phone,
          street: originalProfile.address.street,
          house_number: originalProfile.address.house_number,
          city: originalProfile.address.city,
          state: originalProfile.address.state,
          country: originalProfile.address.country,
          postal_code: originalProfile.address.postal_code,
          totp_enabled: originalProfile.totp_enabled ? 1 : 0,
        });

        expect(record.house_number, 'Original house number').toEqual(
          expect.any(String),
        );

        expect(record.house_number).not.toBe('');

        return record;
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

    const updatedDatabaseProfile = await test.step(
      'Retrieve and verify updated customer profile in the database',
      async () => {
        const record = await retrieveCustomerDatabaseRecord(
          databaseClient,
          id,
        );

        expect(record.phone, 'Persisted phone number').toBe(
          UPDATED_PHONE,
        );

        expect(record.city, 'Persisted city').toBe(
          UPDATED_CITY,
        );

        expect(record, 'Unmodified database attributes').toMatchObject({
          id: originalDatabaseProfile.id,
          provider: originalDatabaseProfile.provider,
          first_name: originalDatabaseProfile.first_name,
          last_name: originalDatabaseProfile.last_name,
          email: originalDatabaseProfile.email,
          street: originalDatabaseProfile.street,
          state: originalDatabaseProfile.state,
          country: originalDatabaseProfile.country,
          postal_code: originalDatabaseProfile.postal_code,
          totp_enabled: originalDatabaseProfile.totp_enabled,
        });

        return record;
      },
    );

    await test.step(
      'Verify existing house number has been preserved',
      async () => {
        await test.info().attach('house-number-persistence-evidence', {
          body: JSON.stringify(
            {
              database: {
                before: originalDatabaseProfile.house_number,
                after: updatedDatabaseProfile.house_number,
              },
              api: {
                before: originalProfile.address.house_number,
                after: updatedProfile.address.house_number,
              },
            },
            null,
            2,
          ),
          contentType: 'application/json',
        });

        expect(
          updatedProfile.address.house_number,
          'API and database house number consistency',
        ).toBe(updatedDatabaseProfile.house_number);

        await expectKnownFailure(
          updatedDatabaseProfile.house_number === null &&
            updatedProfile.address.house_number === null,
          KNOWN_DEFECT_URL,
          () => {
            expect(
              updatedDatabaseProfile.house_number,
              'Existing customer house number in the database',
            ).toBe(originalDatabaseProfile.house_number);
          },
        );
      },
    );
  });
});
