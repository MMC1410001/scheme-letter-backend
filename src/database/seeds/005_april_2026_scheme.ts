import type { Knex } from 'knex';
import { readFileSync } from 'fs';
import { join } from 'path';

const CYCLE_MONTH = '2026-04';
const CREATED_BY  = 'system';
// IN0 = India national/master level; 310326 = issue date 31-Mar-2026 (DDMMYY); V01 = version; 001 = seq
const MASTER_LETTER_NUMBER = 'IN0-310326-V01-001';

// REG01-KER → IN01-310326-V01-001
function regionalLetterNumber(regionCode: string): string {
  const seq = regionCode.match(/REG(\d+)/)?.[1] ?? '00';
  return `IN${seq}-310326-V01-001`;
}

const OVERRIDE_TYPE_MAP: Record<string, string> = {
  BLOCK_CONFIG_CHANGED: 'COMPONENT_CHANGED',
  NOTE_CHANGED:         'COMPONENT_CHANGED',
};

const VALID_CHANGE_SOURCES = new Set(['regional', 'master_propagated', 'master_forced']);

function normalizeChangeSource(value: string | undefined | null): string {
  if (value && VALID_CHANGE_SOURCES.has(value)) return value;
  return 'regional';
}

// Strip extraction-only metadata keys from block row objects before DB insert
function stripMeta(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(stripMeta);
  if (typeof obj === 'object' && obj !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (k === 'source_summary' || k === 'mappingNotes') continue;
      out[k] = stripMeta(v);
    }
    return out;
  }
  return obj;
}

export async function seed(knex: Knex): Promise<void> {
  const masterJson = JSON.parse(
    readFileSync(join(__dirname, '..', '..', '..', 'docs', 'master_scheme_april_2026_regions_only.json'), 'utf-8'),
  ) as {
    blocks: unknown[];
  };

  const overridesJson = JSON.parse(
    readFileSync(join(__dirname, '..', '..', '..', 'docs', 'regional_overrides_april_2026_regions_only.json'), 'utf-8'),
  ) as {
    regionalOverrides: Array<{
      region: string;
      operations: Array<{
        override_type: string;
        blockId: string;
        rowId?: string | null;
        colId?: string | null;
        cellId?: string | null;
        prevValue?: unknown;
        currValue?: unknown;
        change_source?: string;
      }>;
    }>;
  };

  // ── Cleanup: delete any prior April 2026 seed data ───────────────────────
  const existingMaster = await knex('master_schemes')
    .where('cycle_month', CYCLE_MONTH)
    .first('id');

  if (existingMaster) {
    const rsIds = await knex('regional_schemes')
      .where('master_scheme_id', existingMaster.id)
      .pluck('id') as string[];

    if (rsIds.length > 0) {
      await knex('regional_overrides').whereIn('regional_scheme_id', rsIds).del();
    }
    await knex('regional_schemes').where('master_scheme_id', existingMaster.id).del();
    await knex('master_snapshots').where('master_scheme_id', existingMaster.id).del();
  }
  await knex('master_schemes').where('cycle_month', CYCLE_MONTH).del();
  await knex('scheme_cycles').where('cycle_month', CYCLE_MONTH).del();

  // ── 1. scheme_cycles ──────────────────────────────────────────────────────
  const [cycle] = await knex('scheme_cycles')
    .insert({
      cycle_month: CYCLE_MONTH,
      month:       4,
      year:        2026,
      start_date:  '2026-04-01',
      end_date:    '2026-04-30',
      status:      'finalised',
    })
    .returning('*') as Array<{ id: string }>;

  // ── 2. master_schemes ─────────────────────────────────────────────────────
  const cleanBlocks = stripMeta(masterJson.blocks);

  const [master] = await knex('master_schemes')
    .insert({
      cycle_month:   CYCLE_MONTH,
      letter_number: MASTER_LETTER_NUMBER,
      status:        'published',
      blocks:        JSON.stringify(cleanBlocks),
      cycle_id:      cycle.id,
      created_by:    CREATED_BY,
    })
    .returning('*') as Array<{ id: string }>;

  // ── 3. master_snapshots ───────────────────────────────────────────────────
  await knex('master_snapshots').insert({
    master_scheme_id: master.id,
    blocks:           JSON.stringify(cleanBlocks),
  });

  // ── 4. Build region name → { id, code } lookup ───────────────────────────
  const regionRows = await knex('regions')
    .where('level', 'region')
    .select('id', 'code', 'name') as Array<{ id: string; code: string; name: string }>;

  const regionByName: Record<string, { id: string; code: string }> = {};
  for (const r of regionRows) regionByName[r.name] = { id: r.id, code: r.code };

  // ── 5. regional_schemes ───────────────────────────────────────────────────
  const regionalSchemeIdByRegion: Record<string, string> = {};

  for (const group of overridesJson.regionalOverrides) {
    const region = regionByName[group.region];
    if (!region) {
      console.warn(`[seed:005] Region not found: "${group.region}" — skipping`);
      continue;
    }

    const [rs] = await knex('regional_schemes')
      .insert({
        master_scheme_id: master.id,
        region_id:        region.id,
        letter_number:    regionalLetterNumber(region.code),
        status:           'approved',
        created_by:       CREATED_BY,
      })
      .returning('*') as Array<{ id: string }>;

    regionalSchemeIdByRegion[group.region] = rs.id;
  }

  // ── 6. regional_overrides ─────────────────────────────────────────────────
  const overrideRows: Record<string, unknown>[] = [];
  let remappedCount = 0;

  for (const group of overridesJson.regionalOverrides) {
    const rsId = regionalSchemeIdByRegion[group.region];
    if (!rsId) continue;

    for (const op of group.operations) {
      const overrideType = OVERRIDE_TYPE_MAP[op.override_type] ?? op.override_type;
      if (overrideType !== op.override_type) remappedCount++;

      overrideRows.push({
        regional_scheme_id: rsId,
        override_type:      overrideType,
        block_id:           op.blockId,
        row_id:             op.rowId  ?? null,
        col_id:             op.colId  ?? null,
        cell_id:            op.cellId ?? null,
        prev_value:         op.prevValue  != null ? JSON.stringify(op.prevValue)  : null,
        curr_value:         op.currValue  != null ? JSON.stringify(op.currValue)  : null,
        change_source:      normalizeChangeSource(op.change_source),
        changed_by:         CREATED_BY,
      });
    }
  }

  if (overrideRows.length > 0) {
    await knex.batchInsert('regional_overrides', overrideRows, 200);
  }

  console.log(
    `[seed:005] Done — cycle: ${cycle.id}, master: ${master.id}, ` +
    `regional_schemes: ${Object.keys(regionalSchemeIdByRegion).length}, ` +
    `overrides: ${overrideRows.length} (${remappedCount} remapped to COMPONENT_CHANGED)`,
  );
}
