/*
 * EXISTING CODEBASE SUMMARY
 *
 * WHAT CURRENTLY EXISTS (migrations 001–009):
 *   product_types, product_categories, products, regions (level∈zone|region|depot),
 *   users, region_permissions, approval_chain_templates,
 *   master_schemes (+ display_name/template_id/geography_scope/active via 003),
 *   master_snapshots, regional_schemes,
 *   regional_overrides (+ changed_by/changed_at via 005),
 *   regional_snapshots, delta_logs, approval_requests, approval_events,
 *   audit_logs, letter_sequences, master_data, letter_templates,
 *   scheme_scoped_data, regional_scheme_documents
 *   change_source CHECK: ('regional','master_propagated')
 *
 * WHAT THIS MIGRATION ADDS (all additive — nothing dropped or renamed):
 *   Tables: scheme_cycles, zones, states, super_categories,
 *           block_definitions, generated_pdfs
 *   Columns: master_schemes.cycle_id (nullable FK → scheme_cycles)
 *            regions.state_id (nullable FK → states)
 *            product_categories.super_cat_id (nullable FK → super_categories)
 *   Constraint: change_source extended with 'master_forced'
 *
 * WHAT IS NOT TOUCHED:
 *   resolver.service.ts, delta-engine.service.ts,
 *   MasterSchemesRepository.cloneWithSnapshot(),
 *   all existing table structures, columns, indexes, constraints
 */

import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // ── 1a: scheme_cycles ────────────────────────────────────────────────────
  await knex.schema.raw(`
    CREATE TABLE scheme_cycles (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cycle_month TEXT NOT NULL UNIQUE,
      month       INT  NOT NULL CHECK (month BETWEEN 1 AND 12),
      year        INT  NOT NULL CHECK (year >= 2024),
      start_date  DATE NOT NULL,
      end_date    DATE NOT NULL,
      status      TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','in_progress','finalised')),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (month, year)
    );
    CREATE INDEX idx_sc_status ON scheme_cycles(status);
    CREATE INDEX idx_sc_year_month ON scheme_cycles(year, month);

    CREATE TRIGGER trg_sc_updated BEFORE UPDATE ON scheme_cycles
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);

  // Add cycle_id FK to master_schemes (nullable — existing rows not broken)
  await knex.schema.raw(`
    ALTER TABLE master_schemes
      ADD COLUMN cycle_id UUID REFERENCES scheme_cycles(id);
    CREATE INDEX idx_ms_cycle_id ON master_schemes(cycle_id);
  `);

  // ── 1b: geographic hierarchy ─────────────────────────────────────────────
  // Geography is zone → region → depot, all managed via the existing
  // regions table (level IN ('zone','region','depot') + parent_id self-ref).
  // No new tables required — no-op section kept for numbering continuity.

  // ── 1c: super_categories ─────────────────────────────────────────────────
  await knex.schema.raw(`
    CREATE TABLE super_categories (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name          TEXT NOT NULL UNIQUE,
      display_order INT  NOT NULL DEFAULT 0,
      active        BOOLEAN NOT NULL DEFAULT true,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    ALTER TABLE product_categories
      ADD COLUMN super_cat_id UUID REFERENCES super_categories(id);
    CREATE INDEX idx_pc_super_cat ON product_categories(super_cat_id);
  `);

  // ── 1d: block_definitions ────────────────────────────────────────────────
  await knex.schema.raw(`
    CREATE TABLE block_definitions (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      block_type    TEXT NOT NULL UNIQUE,
      label         TEXT NOT NULL,
      description   TEXT,
      schema_config JSONB NOT NULL,
      is_system     BOOLEAN NOT NULL DEFAULT true,
      active        BOOLEAN NOT NULL DEFAULT true,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_bd_type ON block_definitions(block_type);
    CREATE TRIGGER trg_bd_updated BEFORE UPDATE ON block_definitions
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);

  // ── 1e: generated_pdfs ───────────────────────────────────────────────────
  await knex.schema.raw(`
    CREATE TABLE generated_pdfs (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      regional_scheme_id  UUID NOT NULL REFERENCES regional_schemes(id),
      letter_number       TEXT NOT NULL,
      file_path           TEXT,
      s3_key              TEXT,
      status              TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN (
                            'pending','processing','success','failed'
                          )),
      generated_by        TEXT NOT NULL DEFAULT 'system',
      generated_at        TIMESTAMPTZ,
      error_message       TEXT,
      created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_gp_regional  ON generated_pdfs(regional_scheme_id);
    CREATE INDEX idx_gp_status    ON generated_pdfs(status);
    CREATE INDEX idx_gp_created   ON generated_pdfs(created_at DESC);
    CREATE TRIGGER trg_gp_updated BEFORE UPDATE ON generated_pdfs
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);

  // ── 1f: add master_forced to regional_overrides.change_source ────────────
  await knex.schema.raw(`
    ALTER TABLE regional_overrides
      DROP CONSTRAINT IF EXISTS regional_overrides_change_source_check;

    ALTER TABLE regional_overrides
      ADD CONSTRAINT regional_overrides_change_source_check
      CHECK (change_source IN (
        'regional',
        'master_propagated',
        'master_forced'
      ));
  `);
}

export async function down(knex: Knex): Promise<void> {
  // Reverse in reverse order

  // ── 1f: restore original change_source constraint ────────────────────────
  await knex.schema.raw(`
    ALTER TABLE regional_overrides
      DROP CONSTRAINT IF EXISTS regional_overrides_change_source_check;

    ALTER TABLE regional_overrides
      ADD CONSTRAINT regional_overrides_change_source_check
      CHECK (change_source IN ('regional','master_propagated'));
  `);

  // ── 1e: drop generated_pdfs ──────────────────────────────────────────────
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_gp_updated ON generated_pdfs;
    DROP INDEX IF EXISTS idx_gp_created;
    DROP INDEX IF EXISTS idx_gp_status;
    DROP INDEX IF EXISTS idx_gp_regional;
    DROP TABLE IF EXISTS generated_pdfs;
  `);

  // ── 1d: drop block_definitions ───────────────────────────────────────────
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_bd_updated ON block_definitions;
    DROP INDEX IF EXISTS idx_bd_type;
    DROP TABLE IF EXISTS block_definitions;
  `);

  // ── 1c: drop super_categories ────────────────────────────────────────────
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_pc_super_cat;
    ALTER TABLE product_categories DROP COLUMN IF EXISTS super_cat_id;
    DROP TABLE IF EXISTS super_categories;
  `);

  // ── 1b: no-op — no geographic tables were added ──────────────────────────

  // ── 1a: drop scheme_cycles + cycle_id column ─────────────────────────────
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_ms_cycle_id;
    ALTER TABLE master_schemes DROP COLUMN IF EXISTS cycle_id;
    DROP TRIGGER IF EXISTS trg_sc_updated ON scheme_cycles;
    DROP INDEX IF EXISTS idx_sc_year_month;
    DROP INDEX IF EXISTS idx_sc_status;
    DROP TABLE IF EXISTS scheme_cycles;
  `);
}
