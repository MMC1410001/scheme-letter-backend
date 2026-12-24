import { Injectable } from '@nestjs/common';
import {
  Block,
  InBillConfig,
  MatrixConfig,
  BenefitCell,
  SlabConfig,
  MatrixRow,
} from '../types/block.types';

@Injectable()
export class ResolverService {
  resolveDocument(
    masterBlocks: Block[],
    overrides: any[],
    regionCode?: string,
    regionId?: string,
  ): Block[] {
    const blocks: Block[] = JSON.parse(JSON.stringify(masterBlocks));
    const sortedOverrides = [...overrides].sort(
      (a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime(),
    );

    // PASS 1 — Block-level overrides
    const blockLevelTypes = new Set([
      'BLOCK_REMOVED',
      'BLOCK_HIDDEN',
      'BLOCK_ADDED',
      'BLOCK_REORDERED',
      'BLOCK_REGIONS_CHANGED',
    ]);
    const blockOverrides = sortedOverrides.filter((o) => blockLevelTypes.has(o.override_type));

    for (const ov of blockOverrides) {
      switch (ov.override_type) {
        case 'BLOCK_REMOVED': {
          const block = blocks.find((b) => b.blockId === ov.block_id);
          if (block) block.visible = false;
          break;
        }
        case 'BLOCK_HIDDEN': {
          const block = blocks.find((b) => b.blockId === ov.block_id);
          if (block) block.visible = false;
          break;
        }
        case 'BLOCK_ADDED': {
          blocks.push(ov.curr_value as Block);
          break;
        }
        case 'BLOCK_REORDERED': {
          const order: string[] = ov.curr_value?.order ?? [];
          const orderMap: Record<string, number> = {};
          order.forEach((id, idx) => { orderMap[id] = idx; });
          blocks.sort(
            (a, b) =>
              (orderMap[a.blockId] ?? 999) - (orderMap[b.blockId] ?? 999),
          );
          break;
        }
        case 'BLOCK_REGIONS_CHANGED': {
          const block = blocks.find((b) => b.blockId === ov.block_id);
          if (block) block.applicableRegions = ov.curr_value.applicableRegions;
          break;
        }
      }
    }

    // PASS 2 — Row and column overrides per visible block
    const rowColTypes = new Set([
      'ROW_REMOVED', 'ROW_ADDED', 'ROW_REGIONS_CHANGED',
      'COL_REMOVED', 'COL_ADDED', 'COLUMN_ADDED',
    ]);

    for (const block of blocks) {
      if (!block.visible) continue;

      const blockOvs = sortedOverrides.filter(
        (o) => o.block_id === block.blockId && rowColTypes.has(o.override_type),
      );

      for (const ov of blockOvs) {
        if ((block.config as any)?.frontendSection) {
          this.applyFrontendOverride(block, ov);
          continue;
        }

        switch (ov.override_type) {
          case 'ROW_REMOVED': {
            const config = block.config as InBillConfig | SlabConfig | MatrixConfig;
            if ('rows' in config) {
              (config as any).rows = (config as any).rows.filter(
                (r: any) => r.rowId !== ov.row_id,
              );
            }
            break;
          }
          case 'ROW_ADDED': {
            const config = block.config as any;
            if ('rows' in config) {
              config.rows.push(ov.curr_value);
            }
            break;
          }
          case 'ROW_REGIONS_CHANGED': {
            const config = block.config as any;
            if ('rows' in config) {
              const row = config.rows.find((r: any) => r.rowId === ov.row_id);
              if (row) row.applicableRegions = ov.curr_value.applicableRegions;
            }
            break;
          }
          case 'COL_REMOVED': {
            const origBlock = masterBlocks.find((b) => b.blockId === block.blockId);
            const origConfig = origBlock?.config as MatrixConfig | undefined;
            const colIndex = origConfig?.productColumns?.findIndex(
              (c) => c.colId === ov.col_id,
            ) ?? -1;

            const config = block.config as MatrixConfig;
            if (config.productColumns) {
              config.productColumns = config.productColumns.filter(
                (c) => c.colId !== ov.col_id,
              );
              if (colIndex >= 0 && config.rows) {
                for (const row of config.rows as MatrixRow[]) {
                  if (row.benefits) {
                    row.benefits = row.benefits.filter((_, i) => i !== colIndex);
                  }
                }
              }
            }
            break;
          }
          case 'COL_ADDED': {
            const config = block.config as MatrixConfig;
            if (config.productColumns) {
              config.productColumns.push(ov.curr_value.column);
              if (config.rows) {
                for (const row of config.rows as MatrixRow[]) {
                  if (row.benefits) {
                    row.benefits.push(ov.curr_value.benefit);
                  }
                }
              }
            }
            break;
          }
        }
      }
    }

    // PASS 3 — Cell-level overrides
    const cellOverrides = sortedOverrides.filter((o) => o.override_type === 'CELL_CHANGED');

    for (const ov of cellOverrides) {
      const block = blocks.find((b) => b.blockId === ov.block_id);
      if (!block || !block.visible) continue;

      if ((block.config as any)?.frontendSection) {
        this.applyFrontendOverride(block, ov);
        continue;
      }

      const config = block.config as any;
      if (!('rows' in config)) continue;

      const row = config.rows.find((r: any) => r.rowId === ov.row_id);
      if (!row) continue;

      if (ov.cell_id) {
        // InBill cell change
        if (row.cells) {
          const cell = row.cells.find((c: any) => c.cellId === ov.cell_id);
          if (cell) Object.assign(cell, ov.curr_value);
        }
      } else {
        // Slab / row-level benefit override (no cellId)
        if (row.benefit !== undefined) {
          Object.assign(row.benefit, ov.curr_value);
        } else {
          Object.assign(row, ov.curr_value);
        }
      }
    }

    const frontendOnlyTypes = new Set([
      'CELL_REMOVED',
      'COMPONENT_CHANGED',
      'COMPONENT_ADDED',
    ]);
    for (const ov of sortedOverrides.filter((o) =>
      frontendOnlyTypes.has(o.override_type),
    )) {
      const block = blocks.find((b) => b.blockId === ov.block_id);
      if (!block || !block.visible || !(block.config as any)?.frontendSection)
        continue;
      this.applyFrontendOverride(block, ov);
    }

    // PASS 4 — Source tagging
    for (const block of blocks) {
      if (!block.visible) continue;
      const config = block.config as any;
      if (!('rows' in config)) continue;

      for (const row of config.rows ?? []) {
        // Tag InBill benefit cells
        if (row.cells) {
          for (const cell of row.cells) {
            if (cell.type === 'benefit') {
              cell._source = 'master';
            }
          }
        }
        // Tag slab rows
        if (row.benefit !== undefined) {
          row._source = row._source ?? 'master';
        }
      }
    }

    // Apply source from CELL_CHANGED overrides
    for (const ov of cellOverrides) {
      const block = blocks.find((b) => b.blockId === ov.block_id);
      if (!block || !block.visible) continue;

      const config = block.config as any;
      if (!('rows' in config)) continue;

      const row = config.rows.find((r: any) => r.rowId === ov.row_id);
      if (!row) continue;

      if (ov.cell_id && row.cells) {
        const cell = row.cells.find((c: any) => c.cellId === ov.cell_id);
        if (cell && cell.type === 'benefit') {
          (cell as BenefitCell)._source = ov.change_source;
        }
      } else if (!ov.cell_id) {
        row._source = ov.change_source;
      }
    }

    // Tag ROW_ADDED rows as regional
    const rowAddedOverrides = sortedOverrides.filter((o) => o.override_type === 'ROW_ADDED');
    for (const ov of rowAddedOverrides) {
      const block = blocks.find((b) => b.blockId === ov.block_id);
      if (!block || !block.visible) continue;

      const config = block.config as any;
      if (!('rows' in config)) continue;

      const row = config.rows.find((r: any) => r.rowId === ov.curr_value?.rowId);
      if (row) row._isRegional = true;
    }

    // PASS 5 — Region applicability filter (only when a region is provided)
    if (regionCode) {
      for (const block of blocks) {
        if (!block.visible) continue;

        const scopeIds = this.regionScopeAliases(regionCode, regionId);
        const blockRegions: string[] = (block.applicableRegions as string[]) ?? [
          'ALL',
        ];
        if (
          !(blockRegions.length === 1 && blockRegions[0] === 'ALL') &&
          !blockRegions.some((region) => scopeIds.includes(region))
        ) {
          block.visible = false;
          continue;
        }

        if ((block.config as any)?.frontendSection && scopeIds.length > 0) {
          this.filterFrontendRowsForRegion(
            (block.config as any).frontendSection,
            scopeIds,
            regionCode,
          );
        }

        const config = block.config as any;
        if (!('rows' in config)) continue;

        config.rows = config.rows.filter((row: any) => {
          const rowRegions: string[] = row.applicableRegions ?? ['ALL'];
          if (rowRegions.length === 1 && rowRegions[0] === 'ALL') return true;
          return rowRegions.some((region) => scopeIds.includes(region));
        });
      }
    }

    return blocks;
  }

  private filterFrontendRowsForRegion(section: any, regionIds: string[], regionCode: string): void {
    const regionSet = new Set(regionIds);
    this.forEachFrontendTable(section, (table) => {
      table.rows = (table.rows || []).filter((row: any) => {
        const scopeIds: string[] = row.scopeIds ?? [];
        if (scopeIds.length === 0) return false;
        const visible =
          scopeIds.includes('ALL') || scopeIds.some((scopeId) => regionSet.has(scopeId));
        if (
          visible &&
          !scopeIds.includes('ALL') &&
          !scopeIds.includes(regionCode)
        ) {
          row.scopeIds = [...scopeIds, regionCode];
        }
        return visible;
      });
    });
  }

  private regionScopeAliases(regionCode?: string, regionId?: string) {
    const aliases: Record<string, string[]> = {
      // The source PDFs group these regions with their nearest scheme scope.
      // Keep the target REG code in rendered rows so the frontend region filter
      // does not hide rows already accepted by the backend resolver.
      'REG07-GJS': ['REG06-GJN'],
      'REG20-KOL': ['REG21-WBK'],
    };

    return Array.from(
      new Set(
        [regionCode, regionId, ...(regionCode ? aliases[regionCode] ?? [] : [])]
          .filter(Boolean) as string[],
      ),
    );
  }

  private applyFrontendOverride(block: Block, ov: any): void {
    const section = (block.config as any)?.frontendSection;
    if (!section?.config) return;

    switch (ov.override_type) {
      case 'ROW_REMOVED':
        this.removeFrontendRow(section, ov.row_id);
        break;
      case 'ROW_ADDED':
        this.addFrontendRow(section, ov.curr_value, ov.change_source);
        break;
      case 'CELL_CHANGED':
        this.updateFrontendCell(section, ov.row_id, ov.cell_id, ov.curr_value, ov.change_source);
        break;
      case 'CELL_REMOVED':
        this.removeFrontendCell(section, ov.row_id, ov.cell_id);
        break;
      case 'COL_ADDED':
      case 'COLUMN_ADDED':
        this.addFrontendColumn(section, ov.curr_value, ov.row_id);
        break;
      case 'COMPONENT_CHANGED':
        this.changeFrontendComponent(section, ov.curr_value);
        break;
      case 'COMPONENT_ADDED':
        this.addFrontendComponent(section, ov.curr_value);
        break;
    }
  }

  private forEachFrontendTable(
    section: any,
    visitor: (tableConfig: any, block: any) => boolean | void,
  ): boolean {
    const visitBlock = (block: any): boolean => {
      if (!block?.config) return false;
      if (block.type === 'table' && Array.isArray(block.config.rows)) {
        if (visitor(block.config, block)) return true;
      }
      for (const child of block.config.children || []) {
        if (visitBlock(child)) return true;
      }
      return false;
    };

    for (const block of section.config.blocks || []) {
      if (visitBlock(block)) return true;
    }
    return false;
  }

  private removeFrontendRow(section: any, rowId?: string): void {
    if (!rowId) return;
    this.forEachFrontendTable(section, (table) => {
      const before = table.rows.length;
      table.rows = table.rows.filter((row: any) => row.id !== rowId);
      return table.rows.length !== before;
    });
  }

  private addFrontendRow(section: any, row: any, changeSource?: string): void {
    if (!row) return;
    this.forEachFrontendTable(section, (table) => {
      table.rows = Array.isArray(table.rows) ? table.rows : [];
      if (!table.rows.some((existing: any) => existing.id === row.id)) {
        const added = JSON.parse(JSON.stringify(row));
        added._meta = { isAdded: true, changeSource: changeSource ?? 'regional' };
        table.rows.push(added);
      }
      return true;
    });
  }

  private updateFrontendCell(
    section: any,
    rowId?: string,
    cellId?: string,
    value?: any,
    changeSource?: string,
  ): void {
    if (!rowId || !cellId) return;
    this.forEachFrontendTable(section, (table) => {
      const row = table.rows.find((item: any) => item.id === rowId);
      if (!row) return false;
      row.values = row.values || {};
      row.values[cellId] = value;
      row._meta = row._meta || {};
      row._meta.changedCells = row._meta.changedCells || {};
      row._meta.changedCells[cellId] = changeSource ?? 'regional';
      return true;
    });
  }

  private removeFrontendCell(section: any, rowId?: string, cellId?: string): void {
    if (!rowId || !cellId) return;
    this.forEachFrontendTable(section, (table) => {
      const row = table.rows.find((item: any) => item.id === rowId);
      if (!row?.values) return false;
      delete row.values[cellId];
      return true;
    });
  }

  private addFrontendColumn(section: any, payload: any, rowId?: string): void {
    const column = payload?.column || payload?.new_col || payload;
    if (!column?.id) return;

    this.forEachFrontendTable(section, (table) => {
      if (rowId && !table.rows?.some((row: any) => row.id === rowId)) {
        return false;
      }
      table.columns = Array.isArray(table.columns) ? table.columns : [];
      if (!table.columns.some((existing: any) => existing.id === column.id)) {
        table.columns.push(column);
      }
      for (const row of table.rows || []) {
        row.values = row.values || {};
        if (!(column.id in row.values)) row.values[column.id] = '';
      }
      if (rowId && payload?.value !== undefined) {
        const row = table.rows.find((item: any) => item.id === rowId);
        if (row) row.values[column.id] = payload.value;
      }
      return true;
    });
  }

  private findFrontendComponent(section: any, componentId?: string): any {
    if (!componentId) return null;
    const visit = (items: any[]): any => {
      for (const item of items || []) {
        if (item.id === componentId) return item;
        const found = visit(item.config?.children || []);
        if (found) return found;
      }
      return null;
    };
    return visit(section.config.blocks || []);
  }

  private changeFrontendComponent(section: any, payload: any): void {
    const component = this.findFrontendComponent(section, payload?.componentId);
    if (!component || !payload?.fieldPath) return;
    this.setByPath(component, payload.fieldPath, payload.value);
  }

  private addFrontendComponent(section: any, payload: any): void {
    const component = payload?.component;
    if (!component) return;
    const insertAfter = payload?.insertAfterComponentId;

    const insertInto = (items: any[]): boolean => {
      const index = items.findIndex((item: any) => item.id === insertAfter);
      if (index >= 0) {
        if (!items.some((item: any) => item.id === component.id)) {
          items.splice(index + 1, 0, component);
        }
        return true;
      }
      for (const item of items) {
        if (insertInto(item.config?.children || [])) return true;
      }
      return false;
    };

    if (!insertInto(section.config.blocks || [])) {
      section.config.blocks = section.config.blocks || [];
      if (!section.config.blocks.some((item: any) => item.id === component.id)) {
        section.config.blocks.push(component);
      }
    }
  }

  private setByPath(target: any, path: string, value: any): void {
    const parts = path.split('.').filter(Boolean);
    let cursor = target;
    for (const part of parts.slice(0, -1)) {
      cursor[part] = cursor[part] || {};
      cursor = cursor[part];
    }
    cursor[parts[parts.length - 1]] = value;
  }
}
