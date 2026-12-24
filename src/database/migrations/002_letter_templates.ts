import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    CREATE TABLE IF NOT EXISTS letter_templates (
      id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name        TEXT NOT NULL,
      description TEXT,
      sections    JSONB NOT NULL DEFAULT '[]',
      active      BOOLEAN NOT NULL DEFAULT true,
      created_by  TEXT NOT NULL DEFAULT 'system',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_letter_templates_active
      ON letter_templates(active);

    CREATE TRIGGER trg_letter_templates_updated
      BEFORE UPDATE ON letter_templates
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_letter_templates_updated ON letter_templates;
    DROP TABLE IF EXISTS letter_templates CASCADE;
  `);
}
