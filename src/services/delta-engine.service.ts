import { Injectable } from '@nestjs/common';
import {
  Block,
  InBillConfig,
  MatrixConfig,
  SlabConfig,
} from '../types/block.types';

export interface FieldChangeDiff {
  field: string;
  from: string;
  to: string;
}

export interface ChangeRecord {
  changeType:
    | 'CELL_CHANGED'
    | 'ROW_ADDED'
    | 'ROW_REMOVED'
    | 'BLOCK_ADDED'
    | 'BLOCK_REMOVED'
    | 'BLOCK_REORDERED'
    | 'COL_ADDED'
    | 'COL_REMOVED'
    | 'REGIONS_CHANGED';
  blockId: string;
  blockTitle: string;
  rowId?: string;
  colId?: string;
  cellId?: string;
  prev: any;
  curr: any;
  changeSource: 'regional' | 'master_propagated';
  fields?: FieldChangeDiff[];
  label?: string;
  scope?: string[];
  changedBy?: string;
  changedAt?: string;
  isUnsaved?: boolean;
}

@Injectable()
export class DeltaEngineService {
  computeDelta(
    resolvedBlocks: Block[],
    snapshotBlocks: Block[],
  ): ChangeRecord[] {
    const changes: ChangeRecord[] = [];

    const snapshotMap = new Map(snapshotBlocks.map((b) => [b.blockId, b]));
    const resolvedMap = new Map(
      resolvedBlocks.map((b, i) => [b.blockId, { block: b, index: i }]),
    );

    // Detect removed blocks
    for (const snapBlock of snapshotBlocks) {
      const resolved = resolvedMap.get(snapBlock.blockId);
      if (!resolved || !resolved.block.visible) {
        changes.push({
          changeType: 'BLOCK_REMOVED',
          blockId: snapBlock.blockId,
          blockTitle: snapBlock.title,
          prev: null,
          curr: null,
          changeSource: 'regional',
          label: 'Section removed',
        });
      }
    }

    // Detect added and modified blocks
    for (const resolvedBlock of resolvedBlocks) {
      if (!resolvedBlock.visible) continue;

      const snapEntry = snapshotMap.get(resolvedBlock.blockId);

      if (!snapEntry) {
        changes.push({
          changeType: 'BLOCK_ADDED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          prev: null,
          curr: null,
          changeSource: 'regional',
          label: 'Section added',
        });
        continue;
      }

      // Check block-level region applicability
      if (
        JSON.stringify(resolvedBlock.applicableRegions) !==
        JSON.stringify(snapEntry.applicableRegions)
      ) {
        changes.push({
          changeType: 'REGIONS_CHANGED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          prev: snapEntry.applicableRegions,
          curr: resolvedBlock.applicableRegions,
          changeSource: 'regional',
        });
      }

      // Compare rows
      this.compareRows(resolvedBlock, snapEntry, changes);
    }

    return changes;
  }

  private compareRows(
    resolvedBlock: Block,
    snapBlock: Block,
    changes: ChangeRecord[],
  ): void {
    const resolvedConfig = resolvedBlock.config as any;
    const snapConfig = snapBlock.config as any;

    if (!('rows' in resolvedConfig) || !('rows' in snapConfig)) return;

    const resolvedRows: any[] = resolvedConfig.rows ?? [];
    const snapRows: any[] = snapConfig.rows ?? [];
    const snapRowMap = new Map(snapRows.map((r: any) => [r.rowId, r]));
    const resolvedRowMap = new Map(resolvedRows.map((r: any) => [r.rowId, r]));

    // Detect removed rows
    for (const snapRow of snapRows) {
      if (!resolvedRowMap.has(snapRow.rowId)) {
        const fields = this.diffRowFields({}, snapRow, []);
        changes.push({
          changeType: 'ROW_REMOVED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          rowId: snapRow.rowId,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields: fields.length > 0 ? fields : undefined,
        });
      }
    }

    // Detect added and modified rows
    for (const resolvedRow of resolvedRows) {
      const snapRow = snapRowMap.get(resolvedRow.rowId);

      if (!snapRow) {
        const fields = this.diffRowFields(resolvedRow, {}, []);
        changes.push({
          changeType: 'ROW_ADDED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          rowId: resolvedRow.rowId,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields: fields.length > 0 ? fields : undefined,
        });
        continue;
      }

      // Check row-level region applicability
      if (
        JSON.stringify(resolvedRow.applicableRegions) !==
        JSON.stringify(snapRow.applicableRegions)
      ) {
        changes.push({
          changeType: 'REGIONS_CHANGED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          rowId: resolvedRow.rowId,
          prev: snapRow.applicableRegions,
          curr: resolvedRow.applicableRegions,
          changeSource: 'regional',
        });
      }

      // Compare InBill cells
      if (resolvedRow.cells && snapRow.cells) {
        this.compareCells(resolvedRow, snapRow, resolvedBlock, changes);
      }

      // Compare slab benefit
      if (resolvedRow.benefit !== undefined && snapRow.benefit !== undefined) {
        if (
          JSON.stringify(resolvedRow.benefit) !==
          JSON.stringify(snapRow.benefit)
        ) {
          const source = resolvedRow._source ?? 'regional';
          changes.push({
            changeType: 'CELL_CHANGED',
            blockId: resolvedBlock.blockId,
            blockTitle: resolvedBlock.title,
            rowId: resolvedRow.rowId,
            prev: snapRow.benefit,
            curr: resolvedRow.benefit,
            changeSource: source === 'master' ? 'regional' : source,
          });
        }
      }

      // Compare matrix benefits
      if (resolvedRow.benefits && snapRow.benefits) {
        if (
          JSON.stringify(resolvedRow.benefits) !==
          JSON.stringify(snapRow.benefits)
        ) {
          changes.push({
            changeType: 'CELL_CHANGED',
            blockId: resolvedBlock.blockId,
            blockTitle: resolvedBlock.title,
            rowId: resolvedRow.rowId,
            prev: snapRow.benefits,
            curr: resolvedRow.benefits,
            changeSource: 'regional',
          });
        }
      }
    }

    // Detect column changes for matrix blocks
    if (resolvedConfig.productColumns && snapConfig.productColumns) {
      const resolvedCols: any[] = resolvedConfig.productColumns;
      const snapCols: any[] = snapConfig.productColumns;
      const snapColIds = new Set(snapCols.map((c: any) => c.colId));
      const resolvedColIds = new Set(resolvedCols.map((c: any) => c.colId));

      for (const col of snapCols) {
        if (!resolvedColIds.has(col.colId)) {
          changes.push({
            changeType: 'COL_REMOVED',
            blockId: resolvedBlock.blockId,
            blockTitle: resolvedBlock.title,
            colId: col.colId,
            prev: col,
            curr: null,
            changeSource: 'regional',
          });
        }
      }

      for (const col of resolvedCols) {
        if (!snapColIds.has(col.colId)) {
          changes.push({
            changeType: 'COL_ADDED',
            blockId: resolvedBlock.blockId,
            blockTitle: resolvedBlock.title,
            colId: col.colId,
            prev: null,
            curr: col,
            changeSource: 'regional',
          });
        }
      }
    }
  }

  private compareCells(
    resolvedRow: any,
    snapRow: any,
    resolvedBlock: Block,
    changes: ChangeRecord[],
  ): void {
    const snapCellMap = new Map(
      (snapRow.cells ?? []).map((c: any) => [c.cellId, c]),
    );

    for (const resolvedCell of resolvedRow.cells ?? []) {
      const snapCell = snapCellMap.get(resolvedCell.cellId) as any;
      if (!snapCell) continue;

      if (resolvedCell.type !== 'benefit') continue;

      if (
        resolvedCell.value !== snapCell.value ||
        resolvedCell.benefitType !== snapCell.benefitType ||
        resolvedCell.unit !== snapCell.unit
      ) {
        const source = resolvedCell._source ?? 'regional';
        changes.push({
          changeType: 'CELL_CHANGED',
          blockId: resolvedBlock.blockId,
          blockTitle: resolvedBlock.title,
          rowId: resolvedRow.rowId,
          cellId: resolvedCell.cellId,
          prev: {
            value: snapCell.value,
            benefitType: snapCell.benefitType,
            unit: snapCell.unit,
          },
          curr: {
            value: resolvedCell.value,
            benefitType: resolvedCell.benefitType,
            unit: resolvedCell.unit,
          },
          changeSource: source === 'master' ? 'regional' : source,
        });
      }
    }
  }

  // ─── Frontend Section Delta ───────────────────────────────────────────────
  // Mirrors the frontend Builder's computeSectionDelta logic.
  // Used for master scheme delta where blocks wrap frontend sections.

  computeFrontendSectionDelta(
    blockId: string,
    blockTitle: string,
    curr: any,
    snap: any,
  ): ChangeRecord[] {
    const changes: ChangeRecord[] = [];
    if (JSON.stringify(curr.config) === JSON.stringify(snap.config))
      return changes;

    const type: string = curr.type || '';
    const cc = curr.config || {};
    const sc = snap.config || {};

    switch (type) {
      case 'grid-table':
        this.diffGridTable(blockId, blockTitle, cc, sc, changes);
        break;
      case 'composite-preset':
      case 'header':
        this.diffCompositeBlocks(blockId, blockTitle, cc, sc, changes);
        break;
      default:
        this.diffSingleBlockConfig(blockId, blockTitle, type, cc, sc, changes);
    }

    return changes;
  }

  private fmtVal(v: any): string {
    if (v == null || v === '') return '—';
    if (Array.isArray(v)) return v.length === 0 ? '—' : v.join(', ');
    return String(v);
  }

  private stripHtml(html: string): string {
    const text = (html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text.length > 80 ? text.slice(0, 80) + '…' : text || '—';
  }

  private diffGridTable(
    blockId: string,
    blockTitle: string,
    cc: any,
    sc: any,
    changes: ChangeRecord[],
  ): void {
    const fields: FieldChangeDiff[] = [];
    if ((cc.title || '') !== (sc.title || ''))
      fields.push({
        field: 'Title',
        from: this.fmtVal(sc.title),
        to: this.fmtVal(cc.title),
      });
    if ((cc.note || '') !== (sc.note || ''))
      fields.push({
        field: 'Note',
        from: this.fmtVal(sc.note),
        to: this.fmtVal(cc.note),
      });
    if (JSON.stringify(cc.headers || []) !== JSON.stringify(sc.headers || []))
      fields.push({
        field: 'Headers',
        from: this.fmtVal(sc.headers),
        to: this.fmtVal(cc.headers),
      });
    if (
      JSON.stringify(cc.columnTypes || []) !==
      JSON.stringify(sc.columnTypes || [])
    )
      fields.push({
        field: 'Column types',
        from: this.fmtVal(sc.columnTypes),
        to: this.fmtVal(cc.columnTypes),
      });
    if (JSON.stringify(cc.rows || []) !== JSON.stringify(sc.rows || []))
      fields.push({
        field: 'Cells',
        from: `${(sc.rows || []).length} row(s)`,
        to: `${(cc.rows || []).length} row(s)`,
      });
    if (fields.length > 0)
      changes.push({
        changeType: 'CELL_CHANGED',
        blockId,
        blockTitle,
        prev: null,
        curr: null,
        changeSource: 'regional',
        fields,
      });
  }

  private diffCompositeBlocks(
    blockId: string,
    blockTitle: string,
    cc: any,
    sc: any,
    changes: ChangeRecord[],
  ): void {
    const curBlocks: any[] = cc.blocks || [];
    const snapBlocks: any[] = sc.blocks || [];

    for (const sb of snapBlocks) {
      if (!curBlocks.find((b: any) => b.id === sb.id))
        changes.push({
          changeType: 'BLOCK_REMOVED',
          blockId,
          blockTitle: `${blockTitle} › ${sb.type}`,
          prev: null,
          curr: null,
          changeSource: 'regional',
          label: `Block removed: ${String(sb.type || 'block').replace(/-/g, ' ')}`,
        });
    }

    curBlocks.forEach((cb: any, idx: number) => {
      const sb = snapBlocks.find((b: any) => b.id === cb.id) ?? snapBlocks[idx];
      if (!sb) {
        changes.push({
          changeType: 'BLOCK_ADDED',
          blockId,
          blockTitle: `${blockTitle} › ${cb.type}`,
          prev: null,
          curr: null,
          changeSource: 'regional',
          label: `Block added: ${String(cb.type || 'block').replace(/-/g, ' ')}`,
        });
        return;
      }
      if (JSON.stringify(cb.config) !== JSON.stringify(sb.config))
        this.diffSingleBlockConfig(
          blockId,
          `${blockTitle} › ${cb.type.replace(/-/g, ' ')}`,
          cb.type,
          cb.config || {},
          sb.config || {},
          changes,
        );
    });
  }

  private diffSingleBlockConfig(
    blockId: string,
    blockTitle: string,
    btype: string,
    cc: any,
    sc: any,
    changes: ChangeRecord[],
  ): void {
    const push = (fields: FieldChangeDiff[]) => {
      if (fields.length > 0)
        changes.push({
          changeType: 'CELL_CHANGED',
          blockId,
          blockTitle,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields,
        });
    };

    switch (btype) {
      case 'section-title': {
        const fs: FieldChangeDiff[] = [];
        if ((cc.title || '') !== (sc.title || ''))
          fs.push({
            field: 'Title',
            from: this.fmtVal(sc.title),
            to: this.fmtVal(cc.title),
          });
        if ((cc.alignment || '') !== (sc.alignment || ''))
          fs.push({
            field: 'Alignment',
            from: this.fmtVal(sc.alignment),
            to: this.fmtVal(cc.alignment),
          });
        push(fs);
        break;
      }
      case 'rich-text':
      case 'note': {
        const fs: FieldChangeDiff[] = [];
        if ((cc.content || '') !== (sc.content || ''))
          fs.push({
            field: 'Content',
            from: this.stripHtml(sc.content || ''),
            to: this.stripHtml(cc.content || ''),
          });
        if ((cc.prefix || '') !== (sc.prefix || ''))
          fs.push({
            field: 'Prefix',
            from: this.fmtVal(sc.prefix),
            to: this.fmtVal(cc.prefix),
          });
        if (
          JSON.stringify(cc.bullets || []) !== JSON.stringify(sc.bullets || [])
        )
          fs.push({
            field: 'Bullets',
            from: (sc.bullets || []).join(' · ') || '—',
            to: (cc.bullets || []).join(' · ') || '—',
          });
        push(fs);
        break;
      }
      case 'image': {
        const fs: FieldChangeDiff[] = [];
        if ((cc.url || '') !== (sc.url || ''))
          fs.push({
            field: 'Image',
            from: sc.url ? 'Previous image' : '—',
            to: cc.url ? 'Updated image' : 'Removed',
          });
        push(fs);
        break;
      }
      case 'date-range': {
        const fs: FieldChangeDiff[] = [];
        if ((cc.label || '') !== (sc.label || ''))
          fs.push({
            field: 'Label',
            from: this.fmtVal(sc.label),
            to: this.fmtVal(cc.label),
          });
        if ((cc.startDate || '') !== (sc.startDate || ''))
          fs.push({
            field: 'Start date',
            from: this.fmtVal(sc.startDate),
            to: this.fmtVal(cc.startDate),
          });
        if ((cc.endDate || '') !== (sc.endDate || ''))
          fs.push({
            field: 'End date',
            from: this.fmtVal(sc.endDate),
            to: this.fmtVal(cc.endDate),
          });
        push(fs);
        break;
      }
      case 'footer': {
        const fs: FieldChangeDiff[] = [];
        if ((cc.closingText || '') !== (sc.closingText || ''))
          fs.push({
            field: 'Closing text',
            from: this.fmtVal(sc.closingText),
            to: this.fmtVal(cc.closingText),
          });
        if ((cc.signOff || '') !== (sc.signOff || ''))
          fs.push({
            field: 'Sign-off',
            from: this.fmtVal(sc.signOff),
            to: this.fmtVal(cc.signOff),
          });
        push(fs);
        break;
      }
      case 'table':
      case 'in-bill-table': {
        const cols: any[] = cc.columns || sc.columns || [];
        this.diffTableRows(
          blockId,
          blockTitle,
          cc.rows || [],
          sc.rows || [],
          cols,
          changes,
        );
        break;
      }
      case 'horizontal-row': {
        const curChildren: any[] = cc.children || [];
        const snapChildren: any[] = sc.children || [];

        for (const snapChild of snapChildren) {
          if (!curChildren.find((child: any) => child.id === snapChild.id)) {
            changes.push({
              changeType: 'BLOCK_REMOVED',
              blockId,
              blockTitle,
              prev: null,
              curr: null,
              changeSource: 'regional',
              label: `Block removed: ${String(snapChild.type || 'block').replace(/-/g, ' ')}`,
            });
          }
        }

        curChildren.forEach((child: any, childIndex: number) => {
          const snapChild =
            snapChildren.find((candidate: any) => candidate.id === child.id) ??
            snapChildren[childIndex];
          const childLabel =
            child.config?.title || child.config?.label || child.id || child.type;

          if (!snapChild) {
            changes.push({
              changeType: 'BLOCK_ADDED',
              blockId,
              blockTitle,
              prev: null,
              curr: null,
              changeSource: 'regional',
              label: `Block added: ${String(child.type || 'block').replace(/-/g, ' ')}`,
            });
            return;
          }

          if (
            JSON.stringify(child.config || {}) !==
            JSON.stringify(snapChild.config || {})
          ) {
            this.diffSingleBlockConfig(
              blockId,
              `${blockTitle} › ${childLabel}`,
              child.type,
              child.config || {},
              snapChild.config || {},
              changes,
            );
          }
        });
        break;
      }
      case 'value-slabs':
      case 'early-bird': {
        (cc.tables || []).forEach((tbl: any, ti: number) => {
          const it = (sc.tables || [])[ti];
          if (!it) return;
          if (Array.isArray(tbl.rows) && Array.isArray(it.rows))
            this.diffTableRows(
              blockId,
              blockTitle,
              tbl.rows,
              it.rows,
              [],
              changes,
            );
        });
        break;
      }
      case 'bonanza': {
        this.diffTableRows(
          blockId,
          blockTitle,
          cc.rows || [],
          sc.rows || [],
          [],
          changes,
        );
        break;
      }
      default: {
        const fs: FieldChangeDiff[] = [];
        ['title', 'label', 'prefix', 'closingText', 'signOff'].forEach((k) => {
          if ((cc[k] || '') !== (sc[k] || ''))
            fs.push({
              field:
                k.charAt(0).toUpperCase() +
                k.slice(1).replace(/([A-Z])/g, ' $1'),
              from: this.fmtVal(sc[k]),
              to: this.fmtVal(cc[k]),
            });
        });
        if ((cc.content || '') !== (sc.content || ''))
          fs.push({
            field: 'Content',
            from: this.stripHtml(sc.content || ''),
            to: this.stripHtml(cc.content || ''),
          });
        push(fs);
      }
    }
  }

  private diffTableRows(
    blockId: string,
    blockTitle: string,
    curRows: any[],
    snapRows: any[],
    columns: any[],
    changes: ChangeRecord[],
  ): void {
    const snapMap = new Map(snapRows.map((r: any) => [r.id, r]));
    const curMap = new Map(curRows.map((r: any) => [r.id, r]));

    for (const snapRow of snapRows) {
      if (!curMap.has(snapRow.id)) {
        const fields = this.diffRowFields({}, snapRow, columns).filter(
          (field) => field.from !== '—',
        );
        changes.push({
          changeType: 'ROW_REMOVED',
          blockId,
          blockTitle,
          rowId: snapRow.id,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields: fields.length > 0 ? fields : undefined,
        });
      }
    }

    for (const curRow of curRows) {
      const snapRow = snapMap.get(curRow.id);
      if (!snapRow) {
        const fields = this.diffRowFields(curRow, {}, columns).filter(
          (field) => field.to !== '—',
        );
        changes.push({
          changeType: 'ROW_ADDED',
          blockId,
          blockTitle,
          rowId: curRow.id,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields: fields.length > 0 ? fields : undefined,
        });
        continue;
      }
      if (JSON.stringify(curRow) !== JSON.stringify(snapRow)) {
        const fields = this.diffRowFields(curRow, snapRow, columns);
        changes.push({
          changeType: 'CELL_CHANGED',
          blockId,
          blockTitle,
          rowId: curRow.id,
          prev: null,
          curr: null,
          changeSource: 'regional',
          fields: fields.length > 0 ? fields : undefined,
        });
      }
    }
  }

  private diffRowFields(
    cur: any,
    snap: any,
    columns: any[],
  ): FieldChangeDiff[] {
    const fields: FieldChangeDiff[] = [];

    // InBill-specific
    if ((cur.categoryId || '') !== (snap.categoryId || ''))
      fields.push({
        field: 'Category',
        from: this.fmtVal(snap.categoryId),
        to: this.fmtVal(cur.categoryId),
      });
    if ((cur.subtype || '') !== (snap.subtype || ''))
      fields.push({
        field: 'Subtype',
        from: this.fmtVal(snap.subtype),
        to: this.fmtVal(cur.subtype),
      });
    if (
      JSON.stringify(cur.productIds || []) !==
      JSON.stringify(snap.productIds || [])
    )
      fields.push({
        field: 'Products',
        from: this.fmtVal(snap.productIds || []),
        to: this.fmtVal(cur.productIds || []),
      });
    if (cur.benefits || snap.benefits) {
      const cb = cur.benefits || {};
      const sb = snap.benefits || {};
      if (String(cb.percentage ?? '') !== String(sb.percentage ?? ''))
        fields.push({
          field: 'Benefit %',
          from: sb.percentage != null ? `${sb.percentage}%` : '—',
          to: cb.percentage != null ? `${cb.percentage}%` : '—',
        });
      if (JSON.stringify(cb.periods || []) !== JSON.stringify(sb.periods || []))
        fields.push({
          field: 'Periods',
          from: this.fmtVal(sb.periods || []),
          to: this.fmtVal(cb.periods || []),
        });
    }
    if (
      JSON.stringify(cur.applicability || []) !==
      JSON.stringify(snap.applicability || [])
    )
      fields.push({
        field: 'Applicability',
        from: this.fmtVal(snap.applicability || []),
        to: this.fmtVal(cur.applicability || []),
      });

    // Value-slabs / early-bird
    if ((cur.range || '') !== (snap.range || ''))
      fields.push({
        field: 'Range',
        from: this.fmtVal(snap.range),
        to: this.fmtVal(cur.range),
      });
    if ((cur.benefit || '') !== (snap.benefit || ''))
      fields.push({
        field: 'Benefit',
        from: this.fmtVal(snap.benefit),
        to: this.fmtVal(cur.benefit),
      });

    // Bonanza
    if ((cur.gsrValue || '') !== (snap.gsrValue || ''))
      fields.push({
        field: 'GSR Value',
        from: this.fmtVal(snap.gsrValue),
        to: this.fmtVal(cur.gsrValue),
      });

    // Generic grid table values object
    if (cur.values || snap.values) {
      const cv = cur.values || {};
      const sv = snap.values || {};
      const allColIds = new Set([...Object.keys(cv), ...Object.keys(sv)]);
      allColIds.forEach((colId) => {
        if (JSON.stringify(cv[colId]) !== JSON.stringify(sv[colId])) {
          const col = columns.find((c: any) => c.id === colId);
          fields.push({
            field: col?.label || colId,
            from: this.fmtVal(sv[colId]),
            to: this.fmtVal(cv[colId]),
          });
        }
      });
    }

    return fields;
  }
}
