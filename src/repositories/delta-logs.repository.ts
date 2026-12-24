import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface CreateDeltaLogParams {
  schemeId: string;
  schemeType: 'master' | 'regional';
  snapshotId: string;
  changes: any[];
  masterSchemeId?: string | null;
  regionalSchemeId?: string | null;
  source?: 'engine' | 'frontend';
}

@Injectable()
export class DeltaLogsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async create(params: CreateDeltaLogParams) {
    const insertPayload: Record<string, any> = {
      scheme_id: params.schemeId,
      scheme_type: params.schemeType,
      snapshot_id: params.snapshotId,
      changes: JSON.stringify(params.changes),
    };

    if (await this.knex.schema.hasColumn('delta_logs', 'master_scheme_id')) {
      insertPayload.master_scheme_id = params.masterSchemeId ?? (params.schemeType === 'master' ? params.schemeId : null);
    }
    if (await this.knex.schema.hasColumn('delta_logs', 'regional_scheme_id')) {
      insertPayload.regional_scheme_id = params.regionalSchemeId ?? (params.schemeType === 'regional' ? params.schemeId : null);
    }
    if (await this.knex.schema.hasColumn('delta_logs', 'source')) {
      insertPayload.source = params.source ?? 'engine';
    }

    const [row] = await this.knex('delta_logs')
      .insert(insertPayload)
      .returning('*');
    return row;
  }

  findLatestByScheme(schemeId: string) {
    return this.knex('delta_logs')
      .where({ scheme_id: schemeId })
      .orderBy('computed_at', 'desc')
      .first();
  }

  findHistoryByScheme(schemeId: string) {
    return this.knex('delta_logs')
      .where({ scheme_id: schemeId })
      .orderBy('computed_at', 'desc');
  }
}
