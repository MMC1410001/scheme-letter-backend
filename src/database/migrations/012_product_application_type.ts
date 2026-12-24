import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE products
      ADD COLUMN IF NOT EXISTS application_type TEXT;

    CREATE INDEX IF NOT EXISTS idx_products_application_type
      ON products(application_type) WHERE application_type IS NOT NULL;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_products_application_type;

    ALTER TABLE products
      DROP COLUMN IF EXISTS application_type;
  `);
}
