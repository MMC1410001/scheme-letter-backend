import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    CREATE TABLE IF NOT EXISTS regional_override_documents (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      master_scheme_id   UUID NOT NULL REFERENCES master_schemes(id) ON DELETE CASCADE,
      regional_scheme_id UUID NOT NULL REFERENCES regional_schemes(id) ON DELETE CASCADE,
      letter_template_id TEXT REFERENCES letter_templates(id) ON DELETE SET NULL,
      overrides          JSONB NOT NULL DEFAULT '[]',
      resolved_blocks    JSONB NOT NULL DEFAULT '[]',
      resolved_sections  JSONB NOT NULL DEFAULT '[]',
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_rod_regional_scheme
      ON regional_override_documents(regional_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_rod_master_scheme
      ON regional_override_documents(master_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_rod_template
      ON regional_override_documents(letter_template_id);
    CREATE INDEX IF NOT EXISTS idx_rod_overrides_gin
      ON regional_override_documents USING GIN (overrides);
    CREATE INDEX IF NOT EXISTS idx_rod_sections_gin
      ON regional_override_documents USING GIN (resolved_sections);

    DROP TRIGGER IF EXISTS trg_rod_updated ON regional_override_documents;
    CREATE TRIGGER trg_rod_updated
      BEFORE UPDATE ON regional_override_documents
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_rod_updated ON regional_override_documents;
    DROP TABLE IF EXISTS regional_override_documents;
  `);
}
