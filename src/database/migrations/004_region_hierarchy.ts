import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE regions DROP CONSTRAINT IF EXISTS regions_level_check;
    ALTER TABLE regions
      ADD CONSTRAINT regions_level_check
      CHECK (level IN ('zone','region','depot'));
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE regions DROP CONSTRAINT IF EXISTS regions_level_check;
    ALTER TABLE regions
      ADD CONSTRAINT regions_level_check
      CHECK (level IN ('region','depot'));
  `);
}
