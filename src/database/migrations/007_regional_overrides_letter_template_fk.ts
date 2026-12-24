import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'regional_overrides_letter_template_id_fkey'
      ) THEN
        ALTER TABLE regional_overrides
          ADD CONSTRAINT regional_overrides_letter_template_id_fkey
          FOREIGN KEY (letter_template_id)
          REFERENCES letter_templates(id)
          ON DELETE SET NULL;
      END IF;
    END $$;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE regional_overrides
      DROP CONSTRAINT IF EXISTS regional_overrides_letter_template_id_fkey;
  `);
}
