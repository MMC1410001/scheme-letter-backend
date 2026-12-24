export type BenefitType =
  | 'percentage'
  | 'fixed_inr'
  | 'per_unit_inr'
  | 'one_time_inr';

export type BlockType =
  | 'intro'
  | 'inbill_table'
  | 'slab_table'
  | 'matrix_table'
  | 'gift_table'
  | 'prose_note'
  | 'campaign'
  | 'footer';

// applicableRegions: ['ALL'] means all regions.
// Any other value is an explicit list of region codes.
export type RegionApplicability = ['ALL'] | string[];

export interface Benefit {
  value: number;
  benefitType: BenefitType;
  unit?: string; // 'per bag' | 'per kg' | 'per L' for per_unit_inr
}

export interface CategoryCell {
  cellId: string;
  type: 'category_ref';
  categoryId: string;
  value: string;
}
export interface TypeCell {
  cellId: string;
  type: 'type_ref';
  typeId: string;
  value: string;
}
export interface ProductCell {
  cellId: string;
  type: 'product_ref';
  productId: string;
  value: string;
}
export interface BenefitCell {
  cellId: string;
  type: 'benefit';
  value: number;
  benefitType: BenefitType;
  unit?: string;
  _source?: 'master' | 'regional' | 'master_propagated';
}
export type InBillCell = CategoryCell | TypeCell | ProductCell | BenefitCell;

export interface InBillRow {
  rowId: string;
  applicableRegions: RegionApplicability;
  cells: InBillCell[];
}

export interface SlabRow {
  rowId: string;
  applicableRegions: RegionApplicability;
  volMin: number;
  volMax: number | null;
  benefit: Benefit;
  _isRegional?: boolean;
  _source?: string;
}

export interface MatrixColumn {
  colId: string;
  label: string;
}
export interface MatrixRow {
  rowId: string;
  applicableRegions: RegionApplicability;
  volMin: number;
  volMax: number | null;
  benefits: Benefit[];
}

export interface GiftRow {
  rowId: string;
  applicableRegions: RegionApplicability;
  threshold: number;
  thresholdLabel: string;
  gift: string;
}

export interface Block {
  blockId: string;
  type: BlockType;
  title: string;
  visible: boolean;
  applicableRegions: RegionApplicability;
  dateRange?: { from: string; to: string };
  source: 'master' | 'regional';
  lastUpdatedAt: string;
  config: InBillConfig | SlabConfig | MatrixConfig |
          GiftConfig | TextConfig | FooterConfig | CampaignConfig;
}

export interface InBillConfig {
  columns: string[];
  rows: InBillRow[];
  notes?: string[];
}
export interface SlabConfig {
  groupName: string;
  volUnit: string;
  rows: SlabRow[];
  specialOffers?: Array<{ condition: string; reward: string; validTill?: string }>;
}
export interface MatrixConfig {
  volUnit: string;
  productColumns: MatrixColumn[];
  rows: MatrixRow[];
}
export interface GiftConfig {
  campaignName?: string;
  rows: GiftRow[];
}
export interface TextConfig { body: string; }
export interface FooterConfig {
  applicableRegions: string[];
  signatory: string;
  signatoryTitle: string;
  disclaimer: string;
}
export interface CampaignConfig {
  campaignName: string;
  desc: string;
  rows: SlabRow[];
}
