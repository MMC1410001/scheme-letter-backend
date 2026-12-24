import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    CREATE TABLE IF NOT EXISTS scheme_scoped_data (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      master_scheme_id   UUID NOT NULL REFERENCES master_schemes(id) ON DELETE CASCADE,
      regional_scheme_id UUID REFERENCES regional_schemes(id) ON DELETE CASCADE,
      region_id          UUID REFERENCES regions(id) ON DELETE CASCADE,
      letter_template_id TEXT REFERENCES letter_templates(id) ON DELETE SET NULL,
      scope_type         TEXT NOT NULL CHECK (scope_type IN ('GLOBAL', 'REGION', 'REGION_GROUP')),
      scope_ids          JSONB NOT NULL DEFAULT '[]',
      data_kind          TEXT NOT NULL,
      source_type        TEXT NOT NULL DEFAULT 'seed',
      block_id           TEXT,
      component_id       TEXT,
      row_id             TEXT,
      col_id             TEXT,
      cell_id            TEXT,
      field_path         TEXT,
      value              JSONB NOT NULL DEFAULT '{}',
      source_payload     JSONB NOT NULL DEFAULT '{}',
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_ssd_master
      ON scheme_scoped_data(master_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_ssd_regional_scheme
      ON scheme_scoped_data(regional_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_ssd_region
      ON scheme_scoped_data(region_id);
    CREATE INDEX IF NOT EXISTS idx_ssd_scope_type
      ON scheme_scoped_data(scope_type);
    CREATE INDEX IF NOT EXISTS idx_ssd_block
      ON scheme_scoped_data(master_scheme_id, block_id);
    CREATE INDEX IF NOT EXISTS idx_ssd_scope_ids_gin
      ON scheme_scoped_data USING GIN (scope_ids);
    CREATE INDEX IF NOT EXISTS idx_ssd_value_gin
      ON scheme_scoped_data USING GIN (value);

    DROP TRIGGER IF EXISTS trg_ssd_updated ON scheme_scoped_data;
    CREATE TRIGGER trg_ssd_updated
      BEFORE UPDATE ON scheme_scoped_data
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();

    CREATE TABLE IF NOT EXISTS regional_scheme_documents (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      master_scheme_id   UUID NOT NULL REFERENCES master_schemes(id) ON DELETE CASCADE,
      regional_scheme_id UUID NOT NULL REFERENCES regional_schemes(id) ON DELETE CASCADE,
      region_id          UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
      letter_template_id TEXT REFERENCES letter_templates(id) ON DELETE SET NULL,
      document           JSONB NOT NULL DEFAULT '{}',
      sections           JSONB NOT NULL DEFAULT '[]',
      blocks             JSONB NOT NULL DEFAULT '[]',
      source_payload     JSONB NOT NULL DEFAULT '{}',
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_rsd_regional_scheme
      ON regional_scheme_documents(regional_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_rsd_master
      ON regional_scheme_documents(master_scheme_id);
    CREATE INDEX IF NOT EXISTS idx_rsd_region
      ON regional_scheme_documents(region_id);
    CREATE INDEX IF NOT EXISTS idx_rsd_template
      ON regional_scheme_documents(letter_template_id);
    CREATE INDEX IF NOT EXISTS idx_rsd_document_gin
      ON regional_scheme_documents USING GIN (document);
    CREATE INDEX IF NOT EXISTS idx_rsd_sections_gin
      ON regional_scheme_documents USING GIN (sections);

    DROP TRIGGER IF EXISTS trg_rsd_updated ON regional_scheme_documents;
    CREATE TRIGGER trg_rsd_updated
      BEFORE UPDATE ON regional_scheme_documents
      FOR EACH ROW
      EXECUTE FUNCTION set_updated_at();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_rsd_updated ON regional_scheme_documents;
    DROP TABLE IF EXISTS regional_scheme_documents;
    DROP TRIGGER IF EXISTS trg_ssd_updated ON scheme_scoped_data;
    DROP TABLE IF EXISTS scheme_scoped_data;
  `);
}
