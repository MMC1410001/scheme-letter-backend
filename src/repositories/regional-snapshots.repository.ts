import { Injectable, Inject, ConflictException } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';
import { Block } from '../types/block.types';

interface CreateSnapshotParams {
  regionalSchemeId: string;
  resolvedBlocks: Block[];
}

@Injectable()
export class RegionalSnapshotsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async create(params: CreateSnapshotParams) {
    const existing = await this.knex('regional_snapshots')
      .where({ regional_scheme_id: params.regionalSchemeId })
      .first();

    if (existing) {
      throw new ConflictException(
        `Snapshot already exists for regional scheme ${params.regionalSchemeId}`,
      );
    }

    const [row] = await this.knex('regional_snapshots')
      .insert({
        regional_scheme_id: params.regionalSchemeId,
        resolved_blocks: JSON.stringify(params.resolvedBlocks),
      })
      .returning('*');
    return row;
  }

  findByScheme(regionalSchemeId: string) {
    return this.knex('regional_snapshots')
      .where({ regional_scheme_id: regionalSchemeId })
      .first();
  }
}
