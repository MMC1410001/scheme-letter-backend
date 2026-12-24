import { Injectable } from '@nestjs/common';
import { ChangeRecord } from './delta-engine.service';

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface DeltaItem {
  kind: 'added' | 'removed' | 'modified' | 'new';
  label: string;
  scope: string[];
  exceptRegions?: string[];
  fields?: FieldChange[];
  sectionTitle: string;
  changedBy: string;
  changedAt: string;
  changeSource: 'regional' | 'master_propagated';
  isUnsaved?: boolean;
}

@Injectable()
export class DeltaTransformerService {
  transform(
    changes: ChangeRecord[],
    overrides: any[],
    isUnsaved = false,
    allRegions: string[] = [],
  ): DeltaItem[] {
    return changes.map((change) => {
      const override = this.findMatchingOverride(change, overrides);
      const changedBy = change.changedBy || override?.changed_by || 'maker';
      const changedAt =
        change.changedAt || override?.changed_at || new Date().toISOString();
      const changeSource = change.changeSource || 'regional';

      const kind = this.resolveKind(change.changeType);
      const label = change.label || this.resolveLabel(change);
      const fields = this.resolveFields(change);
      const scope = change.scope || [];
      const exceptRegions = this.computeExceptRegions(scope, allRegions);

      return {
        kind,
        label,
        sectionTitle: change.blockTitle || change.blockId,
        scope,
        ...(exceptRegions.length > 0 && { exceptRegions }),
        fields,
        changedBy,
        changedAt,
        changeSource,
        isUnsaved: change.isUnsaved ?? isUnsaved,
      };
    });
  }

  private computeExceptRegions(scope: string[], allRegions: string[]): string[] {
    if (scope.length === 0 || scope.includes('ALL') || allRegions.length === 0) return [];
    return allRegions.filter((r) => !scope.includes(r));
  }

  private findMatchingOverride(change: ChangeRecord, overrides: any[]) {
    return overrides.find(
      (o) =>
        o.block_id === change.blockId &&
        (o.row_id === change.rowId || (!o.row_id && !change.rowId)) &&
        (o.cell_id === change.cellId || (!o.cell_id && !change.cellId)),
    );
  }

  private resolveKind(
    changeType: string,
  ): 'added' | 'removed' | 'modified' | 'new' {
    if (changeType.endsWith('_ADDED')) return 'added';
    if (changeType.endsWith('_REMOVED')) return 'removed';
    if (changeType === 'BLOCK_REORDERED') return 'modified';
    return 'modified';
  }

  private resolveLabel(change: ChangeRecord): string {
    const map: Record<string, string> = {
      CELL_CHANGED: 'Value changed',
      ROW_ADDED: 'Row added',
      ROW_REMOVED: 'Row removed',
      BLOCK_ADDED: 'Section added',
      BLOCK_REMOVED: 'Section removed',
      BLOCK_REORDERED: 'Section reordered',
      COL_ADDED: 'Column added',
      COL_REMOVED: 'Column removed',
      REGIONS_CHANGED: 'Region applicability changed',
    };
    return map[change.changeType] || change.changeType;
  }

  private resolveFields(change: ChangeRecord): FieldChange[] | undefined {
    // Pre-computed field diffs (e.g. from master frontend section delta)
    if (change.fields && change.fields.length > 0) return change.fields;
    if (change.changeType !== 'CELL_CHANGED') return undefined;
    if (change.prev === undefined && change.curr === undefined)
      return undefined;

    const fmt = (v: any): string => {
      if (v === null || v === undefined) return '—';
      if (typeof v === 'object' && 'value' in v) {
        const b = v as { value: number; benefitType: string; unit?: string };
        if (b.benefitType === 'percentage') return `${b.value}%`;
        if (b.benefitType === 'fixed_inr') return `₹${b.value}`;
        if (b.benefitType === 'per_unit_inr')
          return `₹${b.value} ${b.unit || ''}`;
        if (b.benefitType === 'one_time_inr') return `₹${b.value} (One Time)`;
      }
      return String(v);
    };

    return [
      {
        field: 'Value',
        from: fmt(change.prev),
        to: fmt(change.curr),
      },
    ];
  }
}
