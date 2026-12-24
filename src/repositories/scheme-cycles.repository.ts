import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class SchemeCyclesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async findAll(): Promise<any[]> {
    return this.knex('scheme_cycles')
      .orderBy('year', 'desc')
      .orderBy('month', 'desc')
      .select('*');
  }

  async findById(id: string): Promise<any | null> {
    return this.knex('scheme_cycles').where({ id }).first();
  }

  async findByCycleMonth(cycleMonth: string): Promise<any | null> {
    return this.knex('scheme_cycles').where({ cycle_month: cycleMonth }).first();
  }

  async create(data: {
    cycleMonth: string;
    month: number;
    year: number;
    startDate: string;
    endDate: string;
  }): Promise<any> {
    const [row] = await this.knex('scheme_cycles')
      .insert({
        cycle_month: data.cycleMonth,
        month:       data.month,
        year:        data.year,
        start_date:  data.startDate,
        end_date:    data.endDate,
        status:      'draft',
      })
      .returning('*');
    return row;
  }

  async updateStatus(
    id: string,
    status: 'draft' | 'in_progress' | 'finalised',
  ): Promise<any> {
    const [row] = await this.knex('scheme_cycles')
      .where({ id })
      .update({ status })
      .returning('*');
    return row;
  }

  // Returns false for any error condition — never throws
  async isFinalisable(id: string): Promise<boolean> {
    try {
      const cycle = await this.findById(id);
      if (!cycle) return false;

      const masterScheme = await this.knex('master_schemes')
        .where({ cycle_id: id })
        .first();
      if (!masterScheme) return false;

      const regionals = await this.knex('regional_schemes')
        .where({ master_scheme_id: masterScheme.id })
        .select('id', 'status', 'snapshot_id');

      if (!regionals.length) return false;

      return regionals.every(
        (r) => r.status === 'locked' && r.snapshot_id !== null,
      );
    } catch {
      return false;
    }
  }
}
