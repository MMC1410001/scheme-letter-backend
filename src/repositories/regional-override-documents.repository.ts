import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

interface UpsertRegionalOverrideDocumentParams {
  masterSchemeId: string;
  regionalSchemeId: string;
  letterTemplateId?: string | null;
  overrides: any[];
  resolvedBlocks: any[];
  resolvedSections: any[];
}

@Injectable()
export class RegionalOverrideDocumentsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  findByRegionalSchemeId(regionalSchemeId: string) {
    return this.knex('regional_override_documents')
      .where({ regional_scheme_id: regionalSchemeId })
      .first();
  }

  async upsert(params: UpsertRegionalOverrideDocumentParams) {
    const payload = {
      master_scheme_id: params.masterSchemeId,
      regional_scheme_id: params.regionalSchemeId,
      letter_template_id: params.letterTemplateId ?? null,
      overrides: JSON.stringify(params.overrides ?? []),
      resolved_blocks: JSON.stringify(params.resolvedBlocks ?? []),
      resolved_sections: JSON.stringify(params.resolvedSections ?? []),
    };

    const [row] = await this.knex('regional_override_documents')
      .insert(payload)
      .onConflict('regional_scheme_id')
      .merge({
        master_scheme_id: payload.master_scheme_id,
        letter_template_id: payload.letter_template_id,
        overrides: payload.overrides,
        resolved_blocks: payload.resolved_blocks,
        resolved_sections: payload.resolved_sections,
        updated_at: this.knex.fn.now(),
      })
      .returning('*');

    return row;
  }

  async deleteByRegionalSchemeId(regionalSchemeId: string): Promise<void> {
    await this.knex('regional_override_documents')
      .where({ regional_scheme_id: regionalSchemeId })
      .del();
  }

  async deleteByMasterSchemeId(masterSchemeId: string): Promise<void> {
    await this.knex('regional_override_documents')
      .where({ master_scheme_id: masterSchemeId })
      .del();
  }
}
