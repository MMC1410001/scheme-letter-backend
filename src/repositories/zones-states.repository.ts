// Geography: zone → region → depot
// All three levels live in the `regions` table (level + parent_id self-ref).
// This repository provides hierarchy-aware queries on top of that structure.

import { Injectable, Inject } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../database/database.provider';

@Injectable()
export class ZonesStatesRepository {
  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  getZones(): Promise<any[]> {
    return this.knex('regions')
      .where({ level: 'zone', active: true })
      .orderBy('name')
      .select('*');
  }

  getRegions(zoneId?: string): Promise<any[]> {
    const q = this.knex('regions')
      .where({ level: 'region', active: true })
      .orderBy('name');
    if (zoneId) q.where({ parent_id: zoneId });
    return q.select('*');
  }

  getDepots(regionId?: string): Promise<any[]> {
    const q = this.knex('regions')
      .where({ level: 'depot', active: true })
      .orderBy('name');
    if (regionId) q.where({ parent_id: regionId });
    return q.select('*');
  }

  // Returns all region-level rows enriched with their parent zone name/code.
  getRegionsWithHierarchy(): Promise<any[]> {
    return this.knex('regions as r')
      .leftJoin('regions as zone', 'r.parent_id', 'zone.id')
      .where('r.level', 'region')
      .where('r.active', true)
      .select(
        'r.id',
        'r.code',
        'r.name',
        'r.level',
        'zone.id as zone_id',
        'zone.code as zone_code',
        'zone.name as zone_name',
      )
      .orderBy('zone.name')
      .orderBy('r.name');
  }

  // Returns the full zone → region → depot tree in one query.
  async getFullHierarchy(): Promise<any[]> {
    const rows = await this.knex('regions')
      .where({ active: true })
      .orderByRaw(`CASE level WHEN 'zone' THEN 0 WHEN 'region' THEN 1 ELSE 2 END, name ASC`)
      .select('id', 'code', 'name', 'level', 'parent_id');

    const byId = new Map<string, any>();
    for (const r of rows) {
      byId.set(r.id, { ...r, children: [] });
    }

    const roots: any[] = [];
    for (const r of byId.values()) {
      if (r.parent_id && byId.has(r.parent_id)) {
        byId.get(r.parent_id).children.push(r);
      } else if (r.level === 'zone') {
        roots.push(r);
      }
    }

    // Rename children arrays to match hierarchy level names
    const label = (node: any) => {
      if (node.level === 'zone') {
        node.regions = node.children.map((c: any) => label(c));
      } else if (node.level === 'region') {
        node.depots = node.children.map((c: any) => label(c));
      }
      delete node.children;
      delete node.parent_id;
      return node;
    };

    return roots.map(label);
  }
}
