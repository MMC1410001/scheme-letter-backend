import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class SuperCategoriesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async findAll(): Promise<any[]> {
    return this.knex('super_categories')
      .where({ active: true })
      .orderBy('display_order')
      .select('*');
  }

  async getCategoriesWithSuperCat(): Promise<any[]> {
    return this.knex('product_categories as pc')
      .leftJoin('super_categories as sc', 'pc.super_cat_id', 'sc.id')
      .where('pc.active', true)
      .select(
        'pc.id',
        'pc.name',
        'sc.id as super_cat_id',
        'sc.name as super_cat_name',
        'sc.display_order as super_cat_order',
      )
      .orderBy('sc.display_order')
      .orderBy('pc.name');
  }
}
