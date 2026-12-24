import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";

    -- Product master tables
    CREATE TABLE product_types (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name       TEXT NOT NULL UNIQUE,
      active     BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE product_categories (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name       TEXT NOT NULL UNIQUE,
      active     BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE products (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name        TEXT NOT NULL,
      category_id UUID NOT NULL REFERENCES product_categories(id),
      active      BOOLEAN NOT NULL DEFAULT true,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_products_category ON products(category_id);

    -- Regions
    CREATE TABLE regions (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code        TEXT NOT NULL UNIQUE,
      name        TEXT NOT NULL,
      level       TEXT NOT NULL CHECK (level IN ('region','depot')),
      parent_id   UUID REFERENCES regions(id),
      active      BOOLEAN NOT NULL DEFAULT true,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_regions_parent ON regions(parent_id);

    -- Users (Phase 2 — scaffold now)
    CREATE TABLE users (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name        TEXT NOT NULL,
      email       TEXT NOT NULL UNIQUE,
      role        TEXT NOT NULL CHECK (role IN ('maker','checker','admin')),
      active      BOOLEAN NOT NULL DEFAULT true,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE region_permissions (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     UUID NOT NULL REFERENCES users(id),
      region_id   UUID NOT NULL REFERENCES regions(id),
      permission  TEXT NOT NULL CHECK (permission IN ('make','check','admin')),
      UNIQUE (user_id, region_id, permission)
    );
    CREATE INDEX idx_rp_user   ON region_permissions(user_id);
    CREATE INDEX idx_rp_region ON region_permissions(region_id);

    CREATE TABLE approval_chain_templates (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      region_id        UUID NOT NULL REFERENCES regions(id),
      step_order       INT  NOT NULL,
      approver_user_id UUID NOT NULL REFERENCES users(id),
      label            TEXT NOT NULL,
      active           BOOLEAN NOT NULL DEFAULT true,
      UNIQUE (region_id, step_order)
    );
    CREATE INDEX idx_act_region ON approval_chain_templates(region_id);

    -- Master schemes
    CREATE TABLE master_schemes (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cycle_month      TEXT NOT NULL UNIQUE,
      letter_number    TEXT NOT NULL UNIQUE,
      status           TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','published')),
      cloned_from_id   UUID REFERENCES master_schemes(id),
      snapshot_id      UUID,
      blocks           JSONB NOT NULL DEFAULT '[]',
      template_version TEXT NOT NULL DEFAULT 'v1',
      created_by       TEXT NOT NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_ms_cycle      ON master_schemes(cycle_month);
    CREATE INDEX idx_ms_blocks_gin ON master_schemes USING GIN (blocks);

    CREATE TABLE master_snapshots (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      master_scheme_id UUID NOT NULL REFERENCES master_schemes(id),
      blocks           JSONB NOT NULL,
      frozen_at        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX idx_msnap_master ON master_snapshots(master_scheme_id);

    -- Regional schemes
    CREATE TABLE regional_schemes (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      master_scheme_id UUID NOT NULL REFERENCES master_schemes(id),
      region_id        UUID NOT NULL REFERENCES regions(id),
      letter_number    TEXT NOT NULL UNIQUE,
      status           TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN (
                         'draft','submitted','in_review',
                         'approved','rejected','locked','skipped'
                       )),
      snapshot_id      UUID,
      template_version TEXT NOT NULL DEFAULT 'v1',
      created_by       TEXT NOT NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (master_scheme_id, region_id)
    );
    CREATE INDEX idx_rs_master ON regional_schemes(master_scheme_id);
    CREATE INDEX idx_rs_region ON regional_schemes(region_id);
    CREATE INDEX idx_rs_status ON regional_schemes(status);

    CREATE TABLE regional_overrides (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      regional_scheme_id  UUID NOT NULL REFERENCES regional_schemes(id)
                          ON DELETE CASCADE,
      override_type       TEXT NOT NULL CHECK (override_type IN (
                            'BLOCK_REMOVED','BLOCK_ADDED','BLOCK_REORDERED',
                            'ROW_ADDED','ROW_REMOVED',
                            'COL_ADDED','COL_REMOVED',
                            'CELL_CHANGED',
                            'BLOCK_REGIONS_CHANGED',
                            'ROW_REGIONS_CHANGED'
                          )),
      block_id            UUID NOT NULL,
      row_id              UUID,
      col_id              UUID,
      cell_id             UUID,
      prev_value          JSONB,
      curr_value          JSONB,
      change_source       TEXT NOT NULL DEFAULT 'regional'
                          CHECK (change_source IN ('regional','master_propagated')),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_ro_scheme ON regional_overrides(regional_scheme_id);
    CREATE INDEX idx_ro_block  ON regional_overrides(regional_scheme_id, block_id);
    CREATE INDEX idx_ro_type   ON regional_overrides(override_type);

    CREATE TABLE regional_snapshots (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      regional_scheme_id  UUID NOT NULL REFERENCES regional_schemes(id),
      resolved_blocks     JSONB NOT NULL,
      frozen_at           TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX idx_rsnap_scheme ON regional_snapshots(regional_scheme_id);

    CREATE TABLE delta_logs (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      scheme_id    UUID NOT NULL,
      scheme_type  TEXT NOT NULL CHECK (scheme_type IN ('master','regional')),
      snapshot_id  UUID NOT NULL,
      changes      JSONB NOT NULL,
      computed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_dl_scheme   ON delta_logs(scheme_id);
    CREATE INDEX idx_dl_computed ON delta_logs(computed_at DESC);

    CREATE TABLE approval_requests (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      regional_scheme_id  UUID NOT NULL REFERENCES regional_schemes(id),
      current_step        INT  NOT NULL DEFAULT 1,
      total_steps         INT  NOT NULL,
      status              TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','approved','rejected')),
      submitted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      resolved_at         TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX idx_ar_active ON approval_requests(regional_scheme_id)
      WHERE status = 'pending';
    CREATE INDEX idx_ar_scheme ON approval_requests(regional_scheme_id);

    CREATE TABLE approval_events (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      approval_request_id UUID NOT NULL REFERENCES approval_requests(id),
      actor_id            UUID NOT NULL REFERENCES users(id),
      step_order          INT  NOT NULL,
      action              TEXT NOT NULL CHECK (action IN ('approved','rejected')),
      comment             TEXT CHECK (
                            (action = 'rejected' AND comment IS NOT NULL)
                            OR action = 'approved'
                          ),
      created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_ae_request ON approval_events(approval_request_id);
    CREATE INDEX idx_ae_actor   ON approval_events(actor_id);

    CREATE TABLE audit_logs (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      scheme_id    UUID,
      scheme_type  TEXT CHECK (scheme_type IN ('master','regional')),
      actor_id     UUID REFERENCES users(id),
      actor_name   TEXT NOT NULL,
      action       TEXT NOT NULL,
      payload      JSONB,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_al_scheme  ON audit_logs(scheme_id);
    CREATE INDEX idx_al_created ON audit_logs(created_at DESC);

    CREATE TABLE letter_sequences (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cycle_month TEXT NOT NULL,
      region_id   UUID REFERENCES regions(id),
      sequence    INT  NOT NULL DEFAULT 0,
      UNIQUE (cycle_month, region_id)
    );

    CREATE TABLE master_data (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      type       TEXT NOT NULL,
      key        TEXT NOT NULL UNIQUE,
      value      JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE OR REPLACE FUNCTION set_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN NEW.updated_at = now(); RETURN NEW; END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_ms_updated BEFORE UPDATE ON master_schemes
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    CREATE TRIGGER trg_rs_updated BEFORE UPDATE ON regional_schemes
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);

  // Unique partial indexes required for upsert operations
  await knex.schema.raw(`
    CREATE UNIQUE INDEX idx_ro_cell_upsert
      ON regional_overrides(regional_scheme_id, block_id, row_id, cell_id)
      NULLS NOT DISTINCT
      WHERE override_type = 'CELL_CHANGED';

    CREATE UNIQUE INDEX idx_ro_block_regions_upsert
      ON regional_overrides(regional_scheme_id, block_id)
      WHERE override_type = 'BLOCK_REGIONS_CHANGED';

    CREATE UNIQUE INDEX idx_ro_row_regions_upsert
      ON regional_overrides(regional_scheme_id, block_id, row_id)
      NULLS NOT DISTINCT
      WHERE override_type = 'ROW_REGIONS_CHANGED';
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP TABLE IF EXISTS delta_logs CASCADE;
    DROP TABLE IF EXISTS audit_logs CASCADE;
    DROP TABLE IF EXISTS approval_events CASCADE;
    DROP TABLE IF EXISTS approval_requests CASCADE;
    DROP TABLE IF EXISTS regional_snapshots CASCADE;
    DROP TABLE IF EXISTS regional_overrides CASCADE;
    DROP TABLE IF EXISTS regional_schemes CASCADE;
    DROP TABLE IF EXISTS master_snapshots CASCADE;
    DROP TABLE IF EXISTS master_schemes CASCADE;
    DROP TABLE IF EXISTS letter_sequences CASCADE;
    DROP TABLE IF EXISTS master_data CASCADE;
    DROP TABLE IF EXISTS approval_chain_templates CASCADE;
    DROP TABLE IF EXISTS region_permissions CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TABLE IF EXISTS products CASCADE;
    DROP TABLE IF EXISTS product_categories CASCADE;
    DROP TABLE IF EXISTS product_types CASCADE;
    DROP TABLE IF EXISTS regions CASCADE;
    DROP FUNCTION IF EXISTS set_updated_at CASCADE;
  `);
}
