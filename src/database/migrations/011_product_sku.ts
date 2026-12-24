import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS sku          TEXT UNIQUE,
      ADD COLUMN IF NOT EXISTS product_code TEXT GENERATED ALWAYS AS (LEFT(sku, 6)) STORED;

    CREATE INDEX IF NOT EXISTS idx_products_sku
      ON products(sku) WHERE sku IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_products_product_code
      ON products(product_code) WHERE product_code IS NOT NULL;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_products_product_code;
    DROP INDEX IF EXISTS idx_products_sku;

    ALTER TABLE products
      DROP COLUMN IF EXISTS product_code,
      DROP COLUMN IF EXISTS sku;
  `);
}
