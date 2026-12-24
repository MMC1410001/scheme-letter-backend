import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';
import { Block } from '../types/block.types';

interface CreateMasterSchemeParams {
  cycleMonth: string;
  createdBy: string;
  blocks?: Block[];
  displayName?: string;
  templateId?: string | null;
  geographyScope?: string[];
}

interface CloneWithSnapshotParams {
  sourceId: string;
  newCycleMonth: string;
  createdBy: string;
}

@Injectable()
export class MasterSchemesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findById(id: string) {
    return this.knex('master_schemes').where({ id, active: true }).first();
  }

  findByCycleMonth(cycleMonth: string) {
    return this.knex('master_schemes').where({ cycle_month: cycleMonth, active: true }).first();
  }

  findLatestByTemplateId(templateId: string) {
    return this.knex('master_schemes')
      .where({ template_id: templateId, active: true })
      .orderBy('updated_at', 'desc')
      .orderBy('created_at', 'desc')
      .first();
  }

  findSnapshotByMaster(masterSchemeId: string) {
    return this.knex('master_snapshots').where({ master_scheme_id: masterSchemeId }).first();
  }

  async create(params: CreateMasterSchemeParams) {
    return this.knex.transaction(async (trx) => {
      const seqResult = await trx('letter_sequences')
        .where({ cycle_month: params.cycleMonth })
        .whereNull('region_id')
        .first();

      let seq: number;
      if (seqResult) {
        seq = seqResult.sequence + 1;
        await trx('letter_sequences')
          .where({ cycle_month: params.cycleMonth })
          .whereNull('region_id')
          .update({ sequence: seq });
      } else {
        seq = 1;
        await trx('letter_sequences').insert({
          cycle_month: params.cycleMonth,
          region_id: null,
          sequence: seq,
        });
      }

      const letterNumber = `BO/MASTER/${params.cycleMonth}/${String(seq).padStart(4, '0')}`;

      const [row] = await trx('master_schemes')
        .insert({
          cycle_month: params.cycleMonth,
          letter_number: letterNumber,
          display_name: params.displayName ?? letterNumber,
          template_id: params.templateId ?? null,
          geography_scope: JSON.stringify(params.geographyScope ?? []),
          created_by: params.createdBy,
          blocks: JSON.stringify(params.blocks ?? []),
        })
        .returning('*');

      const [snapshot] = await trx('master_snapshots')
        .insert({
          master_scheme_id: row.id,
          blocks: JSON.stringify(params.blocks ?? []),
        })
        .returning('*');

      const [updated] = await trx('master_schemes')
        .where({ id: row.id })
        .update({ snapshot_id: snapshot.id })
        .returning('*');

      return updated;
    });
  }

  async updateBlocks(id: string, blocks: Block[]) {
    const [row] = await this.knex('master_schemes')
      .where({ id })
      .update({ blocks: JSON.stringify(blocks) })
      .returning('*');
    return row;
  }

  async updateFrontendState(
    id: string,
    params: {
      blocks: Block[];
      displayName?: string;
      templateId?: string | null;
      geographyScope?: string[];
    },
  ) {
    const updatePayload: Record<string, any> = {
      blocks: JSON.stringify(params.blocks),
    };

    if (params.displayName !== undefined) updatePayload.display_name = params.displayName;
    if (params.templateId !== undefined) updatePayload.template_id = params.templateId;
    if (params.geographyScope !== undefined) {
      updatePayload.geography_scope = JSON.stringify(params.geographyScope);
    }

    const [row] = await this.knex('master_schemes')
      .where({ id })
      .update(updatePayload)
      .returning('*');
    return row;
  }

  async deactivate(id: string) {
    await this.knex('master_schemes')
      .where({ id })
      .update({ active: false });
  }

  async cloneWithSnapshot(params: CloneWithSnapshotParams) {
    return this.knex.transaction(async (trx) => {
      const source = await trx('master_schemes').where({ id: params.sourceId }).first();
      if (!source) throw new Error(`Source master scheme ${params.sourceId} not found`);

      // Deep clone blocks
      const clonedBlocks: Block[] = JSON.parse(JSON.stringify(source.blocks));

      // Generate letter number
      const seqResult = await trx('letter_sequences')
        .where({ cycle_month: params.newCycleMonth })
        .whereNull('region_id')
        .first();

      let seq: number;
      if (seqResult) {
        seq = seqResult.sequence + 1;
        await trx('letter_sequences')
          .where({ cycle_month: params.newCycleMonth })
          .whereNull('region_id')
          .update({ sequence: seq });
      } else {
        seq = 1;
        await trx('letter_sequences').insert({
          cycle_month: params.newCycleMonth,
          region_id: null,
          sequence: seq,
        });
      }

      const letterNumber = `BO/MASTER/${params.newCycleMonth}/${String(seq).padStart(4, '0')}`;

      // Insert new master scheme
      const [newScheme] = await trx('master_schemes')
        .insert({
          cycle_month: params.newCycleMonth,
          letter_number: letterNumber,
          display_name: letterNumber,
          cloned_from_id: params.sourceId,
          blocks: JSON.stringify(clonedBlocks),
          created_by: params.createdBy,
        })
        .returning('*');

      // Insert master snapshot
      const [snapshot] = await trx('master_snapshots')
        .insert({
          master_scheme_id: newScheme.id,
          blocks: JSON.stringify(clonedBlocks),
        })
        .returning('*');

      // Update snapshot_id back on the master scheme
      const [updated] = await trx('master_schemes')
        .where({ id: newScheme.id })
        .update({ snapshot_id: snapshot.id })
        .returning('*');

      return updated;
    });
  }

  // ── Added for reconciliation migration (010) ──────────────────────────────

  findByCycleId(cycleId: string) {
    return this.knex('master_schemes').where({ cycle_id: cycleId }).first();
  }

  async linkToCycle(id: string, cycleId: string): Promise<void> {
    await this.knex('master_schemes')
      .where({ id })
      .update({ cycle_id: cycleId });
  }

  // Returns all master schemes enriched with cycle data (replaces plain findAll)
  findAll() {
    return this.knex('master_schemes as ms')
      .leftJoin('scheme_cycles as sc', 'ms.cycle_id', 'sc.id')
      .orderBy('ms.created_at', 'desc')
      .select(
        'ms.*',
        'sc.month as cycle_month_num',
        'sc.year as cycle_year',
        'sc.status as cycle_status',
        'sc.start_date as cycle_start_date',
        'sc.end_date as cycle_end_date',
      );
  }

  // Creates a master_snapshot and links it back to the master scheme atomically.
  // Only call when snapshot_id is null — unique index enforces one snapshot per master.
  async createSnapshot(masterSchemeId: string, blocks: any): Promise<void> {
    const blocksJson = typeof blocks === 'string' ? blocks : JSON.stringify(blocks);
    const [snapshot] = await this.knex('master_snapshots')
      .insert({ master_scheme_id: masterSchemeId, blocks: blocksJson })
      .returning('*');
    await this.knex('master_schemes')
      .where({ id: masterSchemeId })
      .update({ snapshot_id: snapshot.id });
  }
}
