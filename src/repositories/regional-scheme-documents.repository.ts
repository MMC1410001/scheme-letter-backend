import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface UpsertRegionalSchemeDocumentParams {
  masterSchemeId: string;
  regionalSchemeId: string;
  regionId: string;
  letterTemplateId?: string | null;
  document: any;
  sections: any[];
  blocks: any[];
  sourcePayload?: any;
}

@Injectable()
export class RegionalSchemeDocumentsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findByRegionalSchemeId(regionalSchemeId: string) {
    return this.knex('regional_scheme_documents')
      .where({ regional_scheme_id: regionalSchemeId })
      .first();
  }

  findByMasterSchemeId(masterSchemeId: string) {
    return this.knex('regional_scheme_documents')
      .join('regions', 'regions.id', 'regional_scheme_documents.region_id')
      .where({ master_scheme_id: masterSchemeId })
      .select(
        'regional_scheme_documents.*',
        'regions.name as region_name',
        'regions.code as region_code',
      )
      .orderBy('regions.name', 'asc');
  }

  async upsert(params: UpsertRegionalSchemeDocumentParams) {
    const payload = {
      master_scheme_id: params.masterSchemeId,
      regional_scheme_id: params.regionalSchemeId,
      region_id: params.regionId,
      letter_template_id: params.letterTemplateId ?? null,
      document: JSON.stringify(params.document ?? {}),
      sections: JSON.stringify(params.sections ?? []),
      blocks: JSON.stringify(params.blocks ?? []),
      source_payload: JSON.stringify(params.sourcePayload ?? {}),
    };

    const [row] = await this.knex('regional_scheme_documents')
      .insert(payload)
      .onConflict('regional_scheme_id')
      .merge({
        master_scheme_id: payload.master_scheme_id,
        region_id: payload.region_id,
        letter_template_id: payload.letter_template_id,
        document: payload.document,
        sections: payload.sections,
        blocks: payload.blocks,
        source_payload: payload.source_payload,
        updated_at: this.knex.fn.now(),
      })
      .returning('*');

    return row;
  }

  async deleteByRegionalSchemeId(regionalSchemeId: string): Promise<void> {
    await this.knex('regional_scheme_documents')
      .where({ regional_scheme_id: regionalSchemeId })
      .del();
  }

  async deleteByMasterSchemeId(masterSchemeId: string): Promise<void> {
    await this.knex('regional_scheme_documents')
      .where({ master_scheme_id: masterSchemeId })
      .del();
  }
}
