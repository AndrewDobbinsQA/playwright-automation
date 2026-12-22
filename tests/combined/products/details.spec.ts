import { test, expect } from '../../../fixtures/combined.fixture';
import { expectJsonResponse } from '../../../api/assertions/api.assertions';
import type {
  PaginatedResponse,
  SearchProduct,
  ProductDetail,
} from '../../../api/types/product.types';
import type {
  ProductDetailsRecord,
  ProductSpecificationRecord,
} from '../../../database/types/product.types';
import { ProductsPage } from '../../../pages/ProductsPage';
import { ProductDetailsPage } from '../../../pages/ProductDetailsPage';

test.describe('Combined product details', () => {
  test('should display product details consistent with the REST API and database', { tag: '@combined-ui-api-database' }, async ({
    page,
    productsApi,
    databaseClient,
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

    const databaseProduct = await test.step('Retrieve product details from the database', async () => {
      const records = await databaseClient.query<ProductDetailsRecord>(
        `SELECT
          p.id,
          p.name,
          p.description,
          p.price,
          p.stock,
          p.is_rental,
          p.is_location_offer,
          p.co2_rating,
          b.name AS brand_name,
          c.name AS category_name,
          pi.file_name AS image_file_name,
          pi.by_name,
          pi.by_url,
          pi.source_name,
          pi.source_url
        FROM products AS p
        INNER JOIN brands AS b ON p.brand_id = b.id
        INNER JOIN categories AS c ON p.category_id = c.id
        LEFT JOIN product_images AS pi ON p.product_image_id = pi.id
        WHERE p.id = ?`,
        [product.id],
      );

      expect(records, 'Matching database product records').toHaveLength(1);

      return records[0];
    });

    await test.step('Verify API product details against the database', async () => {
      expect(product.id, 'Product ID').toBe(databaseProduct.id);

      expect(product.name, 'Product name').toBe(databaseProduct.name);

      expect(product.description, 'Product description').toBe(
        databaseProduct.description,
      );

      expect(product.price, 'Product price').toBe(
        Number(databaseProduct.price),
      );

      expect(product.category.name, 'Category name').toBe(
        databaseProduct.category_name,
      );

      expect(product.brand.name, 'Brand name').toBe(
        databaseProduct.brand_name,
      );

      expect(product.co2_rating, 'CO2 rating').toBe(
        databaseProduct.co2_rating,
      );

      expect(product.product_image.file_name, 'Image filename').toBe(
        databaseProduct.image_file_name,
      );

      expect(product.product_image.by_name, 'Photographer name').toBe(
        databaseProduct.by_name,
      );

      expect(product.product_image.by_url, 'Photographer URL').toBe(
        databaseProduct.by_url,
      );

      expect(product.product_image.source_name, 'Image source name').toBe(
        databaseProduct.source_name,
      );

      expect(product.product_image.source_url, 'Image source URL').toBe(
        databaseProduct.source_url,
      );
    });

    await test.step('Verify computed API attributes against the database', async () => {
      expect(product.in_stock, 'Stock availability').toBe(
        (databaseProduct.stock ?? 0n) > 0n,
      );

      expect(product.is_rental, 'Rental status').toBe(
        databaseProduct.is_rental === 1,
      );

      expect(product.is_location_offer, 'Location offer status').toBe(
        databaseProduct.is_location_offer === 1,
      );

      expect(product.is_eco_friendly, 'Environmental classification').toBe(
        ['A', 'B'].includes(
          databaseProduct.co2_rating?.toUpperCase() ?? '',
        ),
      );
    });

    await test.step('Verify API product specifications against the database', async () => {
      const databaseSpecifications =
        await databaseClient.query<ProductSpecificationRecord>(
          `SELECT
            spec_name,
            spec_value,
            spec_unit
          FROM product_specs
          WHERE product_id = ?`,
          [product.id],
        );

      expect(
        databaseSpecifications.length,
        'Database specification count',
      ).toBeGreaterThan(0);

      expect(
        product.specs,
        'API specification count',
      ).toHaveLength(databaseSpecifications.length);

      const apiSpecifications = product.specs.map(specification => ({
        spec_name: specification.spec_name,
        spec_value: specification.spec_value,
        spec_unit: specification.spec_unit,
      }));

      expect(
        apiSpecifications,
        'Product specification records',
      ).toEqual(expect.arrayContaining(databaseSpecifications));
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
