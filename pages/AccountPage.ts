import { type Page, type Locator } from '@playwright/test';

export class AccountPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly profileLink: Locator;
  readonly accountMenu: Locator;
  readonly signInLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByTestId('page-title');
    this.profileLink = page.getByTestId('nav-profile');
    this.accountMenu = page.getByTestId('nav-menu');
    this.signInLink = page.getByTestId('nav-sign-in');
  }

  async goto() {
    await this.page.goto('/account');
  }

  async openProfile() {
    await this.profileLink.click();
  }
}