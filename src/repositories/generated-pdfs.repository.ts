import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class GeneratedPdfsRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async findByRegionalScheme(regionalSchemeId: string): Promise<any[]> {
    return this.knex('generated_pdfs')
      .where({ regional_scheme_id: regionalSchemeId })
      .orderBy('created_at', 'desc')
      .select('*');
  }

  async findById(id: string): Promise<any | null> {
    return this.knex('generated_pdfs').where({ id }).first();
  }

  async findLatestSuccess(regionalSchemeId: string): Promise<any | null> {
    return this.knex('generated_pdfs')
      .where({ regional_scheme_id: regionalSchemeId, status: 'success' })
      .orderBy('created_at', 'desc')
      .first();
  }

  async create(data: {
    regionalSchemeId: string;
    letterNumber: string;
    generatedBy?: string;
  }): Promise<any> {
    const [row] = await this.knex('generated_pdfs')
      .insert({
        regional_scheme_id: data.regionalSchemeId,
        letter_number:      data.letterNumber,
        status:             'pending',
        generated_by:       data.generatedBy || 'system',
      })
      .returning('*');
    return row;
  }

  async markProcessing(id: string): Promise<void> {
    await this.knex('generated_pdfs')
      .where({ id })
      .update({ status: 'processing' });
  }

  async markSuccess(id: string, data: {
    filePath?: string;
    s3Key?: string;
  }): Promise<void> {
    await this.knex('generated_pdfs')
      .where({ id })
      .update({
        status:       'success',
        file_path:    data.filePath || null,
        s3_key:       data.s3Key || null,
        generated_at: new Date().toISOString(),
      });
  }

  async markFailed(id: string, errorMessage: string): Promise<void> {
    await this.knex('generated_pdfs')
      .where({ id })
      .update({
        status:        'failed',
        error_message: errorMessage,
      });
  }

  async countSuccessForMaster(masterSchemeId: string): Promise<number> {
    const result = await this.knex('generated_pdfs as gp')
      .join('regional_schemes as rs', 'gp.regional_scheme_id', 'rs.id')
      .where('rs.master_scheme_id', masterSchemeId)
      .where('gp.status', 'success')
      .count('gp.id as count')
      .first();
    return parseInt(String(result?.count || 0));
  }

  async countRegionalsForMaster(masterSchemeId: string): Promise<number> {
    const result = await this.knex('regional_schemes')
      .where({ master_scheme_id: masterSchemeId })
      .whereNot({ status: 'skipped' })
      .count('id as count')
      .first();
    return parseInt(String(result?.count || 0));
  }
}
