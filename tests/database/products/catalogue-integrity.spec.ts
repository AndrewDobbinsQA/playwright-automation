import { test, expect } from '../../../fixtures/database.fixture';
import type {
  ProductCount,
  InvalidProductName,
  InvalidProductDescription,
  InvalidProductFlags,
  ProductWithoutImage,
} from '../../../database/types/product.types';

test.describe('Product catalogue integrity', () => {
  test('Product catalogue contains products', async ({ databaseClient }) => {
    const rows = await databaseClient.query<ProductCount>(`
      SELECT COUNT(*) AS product_count
      FROM products
    `);

    expect(rows).toHaveLength(1);
    expect(rows[0].product_count).toBeGreaterThan(0n);
  });

  test('Product names are valid', async ({ databaseClient }) => {
    const rows = await databaseClient.query<InvalidProductName>(`
      SELECT id, name, CHAR_LENGTH(name) AS name_length
      FROM products
      WHERE TRIM(name) = ''
         OR CHAR_LENGTH(name) > 120
    `);

    expect(rows, 'Products with invalid names').toHaveLength(0);
  });

  test('Product descriptions respect maximum length', async ({ databaseClient }) => {
    const rows = await databaseClient.query<InvalidProductDescription>(`
      SELECT id, name, CHAR_LENGTH(description) AS description_length
      FROM products
      WHERE CHAR_LENGTH(description) > 1250
    `);

    expect(rows, 'Products with excessively long descriptions').toHaveLength(0);
  });

  test('Product boolean flags contain valid values', async ({ databaseClient }) => {
    const rows = await databaseClient.query<InvalidProductFlags>(`
      SELECT id, name, is_location_offer, is_rental
      FROM products
      WHERE is_location_offer NOT IN (0, 1)
         OR is_rental NOT IN (0, 1)
    `);

    expect(rows, 'Products with invalid boolean flags').toHaveLength(0);
  });

  test('Products have an assigned image', async ({ databaseClient }) => {
    const rows = await databaseClient.query<ProductWithoutImage>(`
      SELECT id, name, product_image_id
      FROM products
      WHERE product_image_id IS NULL
    `);

    expect(rows, 'Products without an assigned image').toHaveLength(0);
  });
});
