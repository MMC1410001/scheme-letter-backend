import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface SaveTemplateParams {
  id?: string;
  name: string;
  description?: string;
  sections: any[];
  createdBy?: string;
}

@Injectable()
export class LetterTemplatesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findAll() {
    return this.knex('letter_templates')
      .where({ active: true })
      .orderBy('updated_at', 'desc')
      .select('*');
  }

  findById(id: string) {
    return this.knex('letter_templates')
      .where({ id, active: true })
      .first();
  }

  async save(params: SaveTemplateParams) {
    const payload = {
      name: params.name,
      description: params.description ?? null,
      sections: JSON.stringify(params.sections ?? []),
    };

    if (params.id) {
      const [updated] = await this.knex('letter_templates')
        .where({ id: params.id, active: true })
        .update(payload)
        .returning('*');

      if (updated) return updated;
    }

    const [created] = await this.knex('letter_templates')
      .insert({
        id: params.id,
        ...payload,
        created_by: params.createdBy ?? 'current-user',
      })
      .returning('*');

    return created;
  }

  async rename(id: string, name: string) {
    const [updated] = await this.knex('letter_templates')
      .where({ id, active: true })
      .update({ name })
      .returning('*');
    return updated;
  }

  async clone(id: string, name?: string, createdBy = 'current-user') {
    const source = await this.findById(id);
    if (!source) return null;

    const [created] = await this.knex('letter_templates')
      .insert({
        name: name?.trim() || `${source.name} (Copy)`,
        description: source.description,
        sections: JSON.stringify(source.sections ?? []),
        created_by: createdBy,
      })
      .returning('*');

    return created;
  }

  async delete(id: string) {
    await this.knex('letter_templates')
      .where({ id })
      .update({ active: false });
  }
}
