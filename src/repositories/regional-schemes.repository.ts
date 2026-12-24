import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface CreateRegionalSchemeParams {
  masterSchemeId: string;
  regionId: string;
  createdBy: string;
}

@Injectable()
export class RegionalSchemesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findById(id: string) {
    return this.knex('regional_schemes').where({ id }).first();
  }

  findByMasterAndRegion(masterSchemeId: string, regionId: string) {
    return this.knex('regional_schemes')
      .where({ master_scheme_id: masterSchemeId, region_id: regionId })
      .first();
  }

  findAllByMaster(masterSchemeId: string) {
    return this.knex('regional_schemes').where({ master_scheme_id: masterSchemeId });
  }

  findByMaster(masterSchemeId: string) {
    return this.knex('regional_schemes')
      .join('regions', 'regions.id', 'regional_schemes.region_id')
      .where({ master_scheme_id: masterSchemeId })
      .select(
        'regional_schemes.*',
        'regions.code as region_code',
        'regions.name as region_name',
      );
  }

  async create(params: CreateRegionalSchemeParams) {
    return this.knex.transaction(async (trx) => {
      const master = await trx('master_schemes')
        .where({ id: params.masterSchemeId })
        .first();
      const region = await trx('regions').where({ id: params.regionId }).first();

      const existing = await trx('regional_schemes')
        .where({ master_scheme_id: params.masterSchemeId, region_id: params.regionId })
        .first();
      if (existing) return existing;

      const seqResult = await trx('letter_sequences')
        .where({ cycle_month: master.cycle_month, region_id: params.regionId })
        .first();

      let seq: number;
      if (seqResult) {
        seq = seqResult.sequence + 1;
        await trx('letter_sequences')
          .where({ cycle_month: master.cycle_month, region_id: params.regionId })
          .update({ sequence: seq });
      } else {
        seq = 1;
        await trx('letter_sequences').insert({
          cycle_month: master.cycle_month,
          region_id: params.regionId,
          sequence: seq,
        });
      }

      const letterNumber = `BO/${region.code}/${master.cycle_month}/${String(seq).padStart(4, '0')}`;

      const [row] = await trx('regional_schemes')
        .insert({
          master_scheme_id: params.masterSchemeId,
          region_id: params.regionId,
          letter_number: letterNumber,
          created_by: params.createdBy,
        })
        .returning('*');

      return row;
    });
  }

  findRegionById(id: string) {
    return this.knex('regions').where({ id }).first();
  }

  findRegionByIdentifier(identifier: string) {
    return this.knex('regions')
      .where({ id: identifier })
      .orWhere({ code: identifier })
      .first();
  }

  async updateStatus(id: string, status: string) {
    const [row] = await this.knex('regional_schemes')
      .where({ id })
      .update({ status })
      .returning('*');
    return row;
  }
}
