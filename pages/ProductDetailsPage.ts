import { type Page, type Locator } from '@playwright/test';

export class ProductDetailsPage {
  readonly page: Page;
  readonly productName: Locator;
  readonly unitPrice: Locator;
  readonly description: Locator;
  readonly category: Locator;
  readonly brand: Locator;
  readonly co2RatingBadge: Locator;
  readonly activeCo2Rating: Locator;
  readonly productImage: Locator;
  readonly imageAttribution: Locator;
  readonly specificationsHeading: Locator;
  readonly specificationsTable: Locator;
  readonly specificationRows: Locator;
  readonly addToCartButton: Locator;
  readonly outOfStockMessage: Locator;

  constructor(page: Page) {
    this.page = page;
    this.productName = page.getByTestId('product-name');
    this.unitPrice = page.getByTestId('unit-price');
    this.description = page.getByTestId('product-description');
    this.category = page.locator('[aria-label="category"]');
    this.brand = page.locator('[aria-label="brand"]');
    this.co2RatingBadge = page.getByTestId('co2-rating-badge');
    this.activeCo2Rating = this.co2RatingBadge.locator('.active');
    this.productImage = page.locator('figure').getByRole('img');
    this.imageAttribution = page.locator('figcaption');
    this.specificationsHeading = page.getByTestId('specs-title');
    this.specificationsTable = page.getByTestId('product-specs');
    this.specificationRows = this.specificationsTable.getByTestId('spec-row');
    this.addToCartButton = page.getByTestId('add-to-cart');
    this.outOfStockMessage = page.getByTestId('out-of-stock');
  }

  async goto(productId: string) {
    await this.page.goto(`/product/${productId}`);
  }

  getAttributionLink(name: string): Locator {
    return this.imageAttribution.getByRole('link', {
      name,
      exact: true,
    });
  }

  getSpecificationRow(name: string): Locator {
    return this.specificationRows.filter({
      has: this.page.getByTestId('spec-name').and(
        this.page.getByText(name, { exact: true }),
      ),
    });
  }

  getSpecificationValue(name: string): Locator {
    return this.getSpecificationRow(name).getByTestId('spec-value-text');
  }

  getSpecificationUnit(name: string): Locator {
    return this.getSpecificationRow(name).getByTestId('spec-unit');
  }
}