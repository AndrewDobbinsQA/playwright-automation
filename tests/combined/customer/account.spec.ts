import { test, expect } from '../../../fixtures/auth.fixture';
import { LoginPage } from '../../../pages/LoginPage';
import { AccountPage } from '../../../pages/AccountPage';
import { ProfilePage } from '../../../pages/ProfilePage';

test.describe('Combined customer account', () => {
  test('should authenticate an API-provisioned customer through the UI and display the correct profile details', { tag: '@combined-ui-api' }, async ({
    page,
    temporaryCustomer,
  }) => {
    const loginPage = new LoginPage(page);
    const accountPage = new AccountPage(page);
    const profilePage = new ProfilePage(page);

    const { credentials, profile } = temporaryCustomer;

    await test.step('Authenticate API-provisioned customer through the UI', async () => {
      await loginPage.goto();

      await loginPage.login(
        credentials.email,
        credentials.password,
      );
    });

    await test.step('Verify successful customer authentication', async () => {
      await expect(page).toHaveURL(/\/account$/);

      await expect(accountPage.heading).toHaveText('My account');

      await expect(accountPage.accountMenu).toBeVisible();

      await expect(accountPage.accountMenu).toHaveText(
        `${profile.first_name} ${profile.last_name}`,
      );

      await expect(accountPage.signInLink).toHaveCount(0);
    });

    await test.step('Navigate to the customer profile', async () => {
      await accountPage.openProfile();

      await expect(page).toHaveURL(/\/account\/profile$/);

      await expect(profilePage.heading).toHaveText('Profile');
    });

    await test.step('Verify UI profile details against the API registration response', async () => {
      await expect(profilePage.firstNameInput).toHaveValue(
        profile.first_name,
      );

      await expect(profilePage.lastNameInput).toHaveValue(
        profile.last_name,
      );

      await expect(profilePage.emailInput).toHaveValue(
        profile.email,
      );

      await expect(profilePage.phoneInput).toHaveValue(
        profile.phone,
      );

      await expect(profilePage.streetInput).toHaveValue(
        profile.address.street,
      );

      await expect(profilePage.postalCodeInput).toHaveValue(
        profile.address.postal_code ?? '',
      );

      await expect(profilePage.cityInput).toHaveValue(
        profile.address.city,
      );

      await expect(profilePage.stateInput).toHaveValue(
        profile.address.state ?? '',
      );

      await expect(profilePage.countryInput).toHaveValue(
        profile.address.country,
      );
    });
  });
});
