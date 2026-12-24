import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class ProductMasterRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  getTypes() {
    return this.knex('product_types').where({ active: true });
  }

  getCategories() {
    return this.knex('product_categories').where({ active: true });
  }

  getRegions() {
    return this.knex('regions')
      .where({ active: true })
      .orderByRaw(`CASE level WHEN 'zone' THEN 0 WHEN 'region' THEN 1 ELSE 2 END, name ASC`)
      .select('id', 'code', 'name', 'level', 'parent_id');
  }

  getRegionById(id: string) {
    return this.knex('regions').where({ id, active: true }).first();
  }

  getCategoryById(id: string) {
    return this.knex('product_categories').where({ id }).first();
  }

  getProductsByCategory(categoryId: string) {
    return this.knex('products').where({ category_id: categoryId, active: true });
  }

  getProducts() {
    return this.knex('products').where({ active: true });
  }

  getProductById(id: string) {
    return this.knex('products').where({ id }).first();
  }

  async createType(name: string) {
    const [row] = await this.knex('product_types').insert({ name }).returning('*');
    return row;
  }

  async createCategory(name: string) {
    const [row] = await this.knex('product_categories').insert({ name }).returning('*');
    return row;
  }

  async createProduct({ name, categoryId, sku }: { name: string; categoryId: string; sku?: string }) {
    const [row] = await this.knex('products')
      .insert({ name, category_id: categoryId, ...(sku ? { sku } : {}) })
      .returning('*');
    return row;
  }

  async updateSku(id: string, sku: string) {
    const [row] = await this.knex('products')
      .where({ id })
      .update({ sku })
      .returning('*');
    return row;
  }

  findBySku(sku: string) {
    return this.knex('products').where({ sku, active: true }).first();
  }

  findByProductCode(productCode: string) {
    return this.knex('products').where({ product_code: productCode, active: true });
  }

  async createRegion({
    name,
    code,
    level,
    parentId,
    createdBy,
  }: {
    name: string;
    code: string;
    level: 'zone' | 'region' | 'depot';
    parentId?: string;
    createdBy: string;
  }) {
    const [row] = await this.knex('regions')
      .insert({
        name,
        code,
        level,
        parent_id: parentId ?? null,
        created_by: createdBy,
      })
      .returning('*');
    return row;
  }

  async deactivateProduct(id: string) {
    const [row] = await this.knex('products')
      .where({ id })
      .update({ active: false })
      .returning('*');
    return row;
  }

  async updateRegion(id: string, data: { name?: string; code?: string; updated_by?: string }) {
    const [row] = await this.knex('regions').where({ id }).update(data).returning('*');
    return row;
  }

  async deactivateRegion(id: string) {
    const [row] = await this.knex('regions').where({ id }).update({ active: false }).returning('*');
    return row;
  }
}
