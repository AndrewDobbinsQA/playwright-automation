import { test, expect } from '../../../fixtures/api.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import type {
  PaginatedResponse,
  SearchProduct,
  ProductDetail,
} from '../../../api/types/product.types';
import { ProductsPage } from '../../../pages/ProductsPage';
import { ProductDetailsPage } from '../../../pages/ProductDetailsPage';

test.describe('Combined product details', () => {
  test('should display product details consistent with the REST API response', async ({
    page,
    productsApi,
  }) => {
    const productsPage = new ProductsPage(page);
    const productDetailsPage = new ProductDetailsPage(page);

    const productName = 'Combination Pliers';

    const product = await test.step('Retrieve product details through the REST API', async () => {
      const searchResponse = await productsApi.searchProducts(productName);

      expectJsonResponse(searchResponse);

      const searchBody: PaginatedResponse<SearchProduct> =
        await searchResponse.json();

      const matchingProducts = searchBody.data.filter(
        item => item.name === productName,
      );

      expect(matchingProducts, 'Matching API search results').toHaveLength(1);

      const productId = matchingProducts[0].id;

      const detailsResponse = await productsApi.getProduct(productId);

      expectJsonResponse(detailsResponse);

      const detailsBody: ProductDetail = await detailsResponse.json();

      expect(detailsBody.id).toBe(productId);
      expect(detailsBody.name).toBe(productName);

      return detailsBody;
    });

    await test.step('Find and select the product through the UI', async () => {
      await productsPage.goto();
      await productsPage.search(productName);
      await productsPage.selectProduct(productName);

      await expect(page).toHaveURL(
        new RegExp(`/product/${product.id}$`),
      );
    });

    await test.step('Verify core product details against the API response', async () => {
      await expect(productDetailsPage.productName).toHaveText(
        product.name,
      );

      await expect(productDetailsPage.unitPrice).toHaveText(
        product.price.toFixed(2),
      );

      await expect(productDetailsPage.description).toHaveText(
        product.description,
      );

      await expect(productDetailsPage.category).toHaveText(
        product.category.name,
      );

      await expect(productDetailsPage.brand).toHaveText(
        product.brand.name,
      );
    });

    await test.step('Verify the displayed CO2 rating', async () => {
      await expect(productDetailsPage.co2RatingBadge).toBeVisible();

      await expect(productDetailsPage.activeCo2Rating).toHaveCount(1);

      await expect(productDetailsPage.activeCo2Rating).toHaveText(
        product.co2_rating,
      );
    });

    await test.step('Verify product image and photographer attribution', async () => {
      await expect(productDetailsPage.productImage).toBeVisible();

      await expect(productDetailsPage.productImage).toHaveAttribute(
        'src',
        `assets/img/products/${product.product_image.file_name}`,
      );

      await expect(productDetailsPage.productImage).toHaveAttribute(
        'alt',
        product.name,
      );

      await expect(productDetailsPage.imageAttribution).toHaveText(
        `Photo by ${product.product_image.by_name} on ${product.product_image.source_name}.`,
      );

      await expect(
        productDetailsPage.getAttributionLink(
          product.product_image.by_name,
        ),
      ).toHaveAttribute('href', product.product_image.by_url);

      await expect(
        productDetailsPage.getAttributionLink(
          product.product_image.source_name,
        ),
      ).toHaveAttribute('href', product.product_image.source_url);
    });

    await test.step('Verify product specifications against the API response', async () => {
      expect(product.specs.length).toBeGreaterThan(0);

      await expect(
        productDetailsPage.specificationsHeading,
      ).toHaveText('Specifications');

      await expect(
        productDetailsPage.specificationsTable,
      ).toBeVisible();

      await expect(
        productDetailsPage.specificationRows,
      ).toHaveCount(product.specs.length);

      for (const specification of product.specs) {
        await expect(
          productDetailsPage.getSpecificationRow(
            specification.spec_name,
          ),
        ).toHaveCount(1);

        await expect(
          productDetailsPage.getSpecificationValue(
            specification.spec_name,
          ),
        ).toHaveText(specification.spec_value);

        const unit = productDetailsPage.getSpecificationUnit(
          specification.spec_name,
        );

        if (specification.spec_unit) {
          await expect(unit).toHaveText(specification.spec_unit);
        } else {
          await expect(unit).toHaveCount(0);
        }
      }
    });

    await test.step('Verify stock availability against the API response', async () => {
      expect(product.is_rental).toBe(false);

      await expect(productDetailsPage.addToCartButton).toBeVisible();

      if (product.in_stock) {
        await expect(
          productDetailsPage.addToCartButton,
        ).toBeEnabled();

        await expect(
          productDetailsPage.outOfStockMessage,
        ).toHaveCount(0);
      } else {
        await expect(
          productDetailsPage.addToCartButton,
        ).toBeDisabled();

        await expect(
          productDetailsPage.outOfStockMessage,
        ).toBeVisible();
      }
    });
  });
});