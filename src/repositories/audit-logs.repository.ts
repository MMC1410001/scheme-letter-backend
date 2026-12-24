import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface WriteAuditLogParams {
  schemeId?: string;
  schemeType?: 'master' | 'regional';
  actorId?: string;
  actorName: string;
  action: string;
  payload?: any;
}

@Injectable()
export class AuditLogsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async write(params: WriteAuditLogParams): Promise<void> {
    await this.knex('audit_logs').insert({
      scheme_id: params.schemeId || null,
      scheme_type: params.schemeType || null,
      actor_id: params.actorId || null,
      actor_name: params.actorName,
      action: params.action,
      payload: params.payload ? JSON.stringify(params.payload) : null,
    });
  }
}
