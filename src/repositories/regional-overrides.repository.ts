import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface UpsertCellChangeParams {
  regionalSchemeId: string;
  blockId: string;
  rowId?: string;
  cellId?: string;
  prevValue: any;
  currValue: any;
  changeSource: 'regional' | 'master_propagated';
  changedBy: string;
  changedAt: string;
}

interface InsertBlockOverrideParams {
  regionalSchemeId: string;
  blockId: string;
  overrideType: string;
  currValue: any;
  changedBy: string;
  changedAt: string;
}

interface InsertRowOverrideParams {
  regionalSchemeId: string;
  blockId: string;
  rowId: string;
  overrideType: string;
  currValue: any;
  changedBy: string;
  changedAt: string;
}

interface UpsertRegionApplicabilityParams {
  regionalSchemeId: string;
  blockId: string;
  rowId?: string;
  level: 'block' | 'row';
  prevValue: any;
  currValue: any;
  changedBy: string;
  changedAt: string;
}

@Injectable()
export class RegionalOverridesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findByScheme(regionalSchemeId: string) {
    return this.knex('regional_overrides')
      .where({ regional_scheme_id: regionalSchemeId })
      .orderBy('updated_at', 'asc');
  }

  findBySchemeAndBlock(regionalSchemeId: string, blockId: string) {
    return this.knex('regional_overrides')
      .where({ regional_scheme_id: regionalSchemeId, block_id: blockId })
      .orderBy('updated_at', 'asc');
  }

  async upsertCellChange(params: UpsertCellChangeParams, trx?: Knex.Transaction): Promise<void> {
    const db = trx ?? this.knex;
    await db.raw(
      `
      INSERT INTO regional_overrides
        (id, regional_scheme_id, override_type, block_id, row_id, cell_id,
         prev_value, curr_value, change_source, changed_by, changed_at)
      VALUES
        (gen_random_uuid(), :regionalSchemeId, 'CELL_CHANGED', :blockId,
         :rowId, :cellId, :prevValue::jsonb, :currValue::jsonb, :changeSource,
         :changedBy, :changedAt::timestamptz)
      ON CONFLICT (regional_scheme_id, block_id, row_id, cell_id)
        WHERE override_type = 'CELL_CHANGED'
      DO UPDATE SET
        curr_value    = EXCLUDED.curr_value,
        change_source = EXCLUDED.change_source,
        changed_by    = EXCLUDED.changed_by,
        changed_at    = EXCLUDED.changed_at,
        updated_at    = now()
      WHERE regional_overrides.change_source <> 'regional'
      `,
      {
        regionalSchemeId: params.regionalSchemeId,
        blockId: params.blockId,
        rowId: params.rowId || null,
        cellId: params.cellId || null,
        prevValue: JSON.stringify(params.prevValue),
        currValue: JSON.stringify(params.currValue),
        changeSource: params.changeSource,
        changedBy: params.changedBy,
        changedAt: params.changedAt,
      },
    );
  }

  async insertBlockOverride(params: InsertBlockOverrideParams, trx?: Knex.Transaction): Promise<void> {
    const db = trx ?? this.knex;
    await db('regional_overrides').insert({
      regional_scheme_id: params.regionalSchemeId,
      override_type: params.overrideType,
      block_id: params.blockId,
      curr_value: JSON.stringify(params.currValue),
      changed_by: params.changedBy,
      changed_at: params.changedAt,
    });
  }

  async insertRowOverride(params: InsertRowOverrideParams, trx?: Knex.Transaction): Promise<void> {
    const db = trx ?? this.knex;
    await db('regional_overrides').insert({
      regional_scheme_id: params.regionalSchemeId,
      override_type: params.overrideType,
      block_id: params.blockId,
      row_id: params.rowId,
      curr_value: JSON.stringify(params.currValue),
      changed_by: params.changedBy,
      changed_at: params.changedAt,
    });
  }

  async upsertRegionApplicability(params: UpsertRegionApplicabilityParams, trx?: Knex.Transaction): Promise<void> {
    const db = trx ?? this.knex;
    if (params.level === 'block') {
      await db.raw(
        `
        INSERT INTO regional_overrides
          (id, regional_scheme_id, override_type, block_id,
           prev_value, curr_value, change_source, changed_by, changed_at)
        VALUES
          (gen_random_uuid(), :regionalSchemeId, 'BLOCK_REGIONS_CHANGED', :blockId,
           :prevValue::jsonb, :currValue::jsonb, 'regional', :changedBy, :changedAt::timestamptz)
        ON CONFLICT (regional_scheme_id, block_id)
          WHERE override_type = 'BLOCK_REGIONS_CHANGED'
        DO UPDATE SET
          curr_value = EXCLUDED.curr_value,
          changed_by = EXCLUDED.changed_by,
          changed_at = EXCLUDED.changed_at,
          updated_at = now()
        `,
        {
          regionalSchemeId: params.regionalSchemeId,
          blockId: params.blockId,
          prevValue: JSON.stringify(params.prevValue),
          currValue: JSON.stringify(params.currValue),
          changedBy: params.changedBy,
          changedAt: params.changedAt,
        },
      );
    } else {
      await db.raw(
        `
        INSERT INTO regional_overrides
          (id, regional_scheme_id, override_type, block_id, row_id,
           prev_value, curr_value, change_source, changed_by, changed_at)
        VALUES
          (gen_random_uuid(), :regionalSchemeId, 'ROW_REGIONS_CHANGED', :blockId, :rowId,
           :prevValue::jsonb, :currValue::jsonb, 'regional', :changedBy, :changedAt::timestamptz)
        ON CONFLICT (regional_scheme_id, block_id, row_id)
          WHERE override_type = 'ROW_REGIONS_CHANGED'
        DO UPDATE SET
          curr_value = EXCLUDED.curr_value,
          changed_by = EXCLUDED.changed_by,
          changed_at = EXCLUDED.changed_at,
          updated_at = now()
        `,
        {
          regionalSchemeId: params.regionalSchemeId,
          blockId: params.blockId,
          rowId: params.rowId || null,
          prevValue: JSON.stringify(params.prevValue),
          currValue: JSON.stringify(params.currValue),
          changedBy: params.changedBy,
          changedAt: params.changedAt,
        },
      );
    }
  }

  async deleteByScheme(regionalSchemeId: string): Promise<void> {
    await this.knex('regional_overrides')
      .where({ regional_scheme_id: regionalSchemeId })
      .del();
  }

  // ATOMIC: deletes any existing regional override for the cell,
  // then inserts a master_forced override — in one transaction.
  async masterForceOverride(data: {
    regionalSchemeId: string;
    blockId: string;
    rowId?: string;
    cellId?: string;
    prevValue: any;
    currValue: any;
    changedBy?: string;
    changedAt?: string;
  }): Promise<void> {
    await this.knex.transaction(async (trx) => {
      // Step 1: delete existing regional override for this cell if present
      await trx('regional_overrides')
        .where({
          regional_scheme_id: data.regionalSchemeId,
          block_id:           data.blockId,
          row_id:             data.rowId || null,
          cell_id:            data.cellId || null,
          change_source:      'regional',
        })
        .delete();

      // Step 2: insert master_forced override
      await trx('regional_overrides').insert({
        regional_scheme_id: data.regionalSchemeId,
        block_id:           data.blockId,
        row_id:             data.rowId || null,
        cell_id:            data.cellId || null,
        override_type:      'CELL_CHANGED',
        prev_value:         JSON.stringify(data.prevValue),
        curr_value:         JSON.stringify(data.currValue),
        change_source:      'master_forced',
        changed_by:         data.changedBy || 'maker',
        changed_at:         data.changedAt || new Date().toISOString(),
      });
    });
  }
}
