import { type Page, type Locator } from '@playwright/test';

export class ProfilePage {
  readonly page: Page;
  readonly heading: Locator;
  readonly firstNameInput: Locator;
  readonly lastNameInput: Locator;
  readonly emailInput: Locator;
  readonly phoneInput: Locator;
  readonly streetInput: Locator;
  readonly postalCodeInput: Locator;
  readonly cityInput: Locator;
  readonly stateInput: Locator;
  readonly countryInput: Locator;
  readonly updateProfileButton: Locator;
  readonly updateSuccessMessage: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByTestId('page-title');
    this.firstNameInput = page.getByTestId('first-name');
    this.lastNameInput = page.getByTestId('last-name');
    this.emailInput = page.getByTestId('email');
    this.phoneInput = page.getByTestId('phone');
    this.streetInput = page.getByTestId('street');
    this.postalCodeInput = page.getByTestId('postal_code');
    this.cityInput = page.getByTestId('city');
    this.stateInput = page.getByTestId('state');
    this.countryInput = page.getByTestId('country');
    this.updateProfileButton = page.getByTestId('update-profile-submit');
    this.updateSuccessMessage = page.getByRole('alert').filter({
      hasText: 'Your profile is successfully updated!',
    });
  }

  async goto() {
    await this.page.goto('/account/profile');
  }

  async updateContactDetails(phone: string, city: string) {
    await this.phoneInput.fill(phone);
    await this.cityInput.fill(city);
    await this.updateProfileButton.click();
  }
}