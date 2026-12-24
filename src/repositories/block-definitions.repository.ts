import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class BlockDefinitionsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async findAll(): Promise<any[]> {
    return this.knex('block_definitions')
      .where({ active: true })
      .orderBy('block_type')
      .select('*');
  }

  async findByType(blockType: string): Promise<any | null> {
    return this.knex('block_definitions')
      .where({ block_type: blockType, active: true })
      .first();
  }

  async findById(id: string): Promise<any | null> {
    return this.knex('block_definitions').where({ id }).first();
  }

  async create(data: {
    blockType: string;
    label: string;
    description?: string;
    schemaConfig: any;
    isSystem?: boolean;
  }): Promise<any> {
    const [row] = await this.knex('block_definitions')
      .insert({
        block_type:    data.blockType,
        label:         data.label,
        description:   data.description || null,
        schema_config: JSON.stringify(data.schemaConfig),
        is_system:     data.isSystem ?? false,
      })
      .returning('*');
    return row;
  }

  // System blocks (is_system = true) cannot be updated
  async update(id: string, schemaConfig: any): Promise<any> {
    const [row] = await this.knex('block_definitions')
      .where({ id, is_system: false })
      .update({ schema_config: JSON.stringify(schemaConfig) })
      .returning('*');
    return row;
  }

  // System blocks (is_system = true) cannot be deactivated
  async deactivate(id: string): Promise<void> {
    await this.knex('block_definitions')
      .where({ id, is_system: false })
      .update({ active: false });
  }
}
