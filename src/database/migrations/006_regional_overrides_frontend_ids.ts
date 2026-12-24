import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_ro_cell_upsert;
    DROP INDEX IF EXISTS idx_ro_block_regions_upsert;
    DROP INDEX IF EXISTS idx_ro_row_regions_upsert;

    ALTER TABLE regional_overrides
      DROP CONSTRAINT IF EXISTS regional_overrides_override_type_check;

    ALTER TABLE regional_overrides
      ALTER COLUMN block_id TYPE text USING block_id::text,
      ALTER COLUMN row_id TYPE text USING row_id::text,
      ALTER COLUMN col_id TYPE text USING col_id::text,
      ALTER COLUMN cell_id TYPE text USING cell_id::text;

    ALTER TABLE regional_overrides
      ADD CONSTRAINT regional_overrides_override_type_check
      CHECK (override_type IN (
        'BLOCK_REMOVED','BLOCK_ADDED','BLOCK_REORDERED','BLOCK_HIDDEN',
        'ROW_ADDED','ROW_REMOVED',
        'COL_ADDED','COL_REMOVED','COLUMN_ADDED',
        'CELL_CHANGED','CELL_REMOVED',
        'COMPONENT_CHANGED','COMPONENT_ADDED',
        'BLOCK_REGIONS_CHANGED',
        'ROW_REGIONS_CHANGED'
      ));
  `);

  const hasLetterTemplateId = await knex.schema.hasColumn(
    'regional_overrides',
    'letter_template_id',
  );
  if (!hasLetterTemplateId) {
    await knex.schema.alterTable('regional_overrides', (table) => {
      table.text('letter_template_id').nullable();
    });
  }

  await knex.schema.raw(`
    CREATE INDEX IF NOT EXISTS idx_ro_letter_template
      ON regional_overrides(letter_template_id);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_ro_cell_upsert
      ON regional_overrides(regional_scheme_id, block_id, row_id, cell_id)
      NULLS NOT DISTINCT
      WHERE override_type = 'CELL_CHANGED';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_ro_block_regions_upsert
      ON regional_overrides(regional_scheme_id, block_id)
      WHERE override_type = 'BLOCK_REGIONS_CHANGED';

    CREATE UNIQUE INDEX IF NOT EXISTS idx_ro_row_regions_upsert
      ON regional_overrides(regional_scheme_id, block_id, row_id)
      NULLS NOT DISTINCT
      WHERE override_type = 'ROW_REGIONS_CHANGED';
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_ro_letter_template;
    DROP INDEX IF EXISTS idx_ro_cell_upsert;
    DROP INDEX IF EXISTS idx_ro_block_regions_upsert;
    DROP INDEX IF EXISTS idx_ro_row_regions_upsert;

    ALTER TABLE regional_overrides
      DROP CONSTRAINT IF EXISTS regional_overrides_override_type_check;

    ALTER TABLE regional_overrides
      ADD CONSTRAINT regional_overrides_override_type_check
      CHECK (override_type IN (
        'BLOCK_REMOVED','BLOCK_ADDED','BLOCK_REORDERED',
        'ROW_ADDED','ROW_REMOVED',
        'COL_ADDED','COL_REMOVED',
        'CELL_CHANGED',
        'BLOCK_REGIONS_CHANGED',
        'ROW_REGIONS_CHANGED'
      ));
  `);

  if (await knex.schema.hasColumn('regional_overrides', 'letter_template_id')) {
    await knex.schema.alterTable('regional_overrides', (table) => {
      table.dropColumn('letter_template_id');
    });
  }
}
