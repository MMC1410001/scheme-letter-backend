import { Test, TestingModule } from '@nestjs/testing';
import { ResolverService } from './resolver.service';
import {
  Block,
  InBillConfig,
  SlabConfig,
  MatrixConfig,
  BenefitCell,
  SlabRow,
} from '../types/block.types';

function makeInBillBlock(overrides: Partial<Block> = {}): Block {
  return {
    blockId: 'block-1',
    type: 'inbill_table',
    title: 'Test InBill Block',
    visible: true,
    applicableRegions: ['ALL'],
    source: 'master',
    lastUpdatedAt: '2024-01-01T00:00:00Z',
    config: {
      columns: ['Category', 'Type', 'Product', 'Benefit'],
      rows: [
        {
          rowId: 'row-1',
          applicableRegions: ['ALL'],
          cells: [
            { cellId: 'cell-cat', type: 'category_ref', categoryId: 'cat-1', value: 'Luxury' },
            { cellId: 'cell-type', type: 'type_ref', typeId: 'type-1', value: 'Interior' },
            { cellId: 'cell-prod', type: 'product_ref', productId: 'prod-1', value: 'Product A' },
            { cellId: 'cell-benefit', type: 'benefit', value: 5, benefitType: 'percentage' },
          ],
        },
      ],
    } as InBillConfig,
    ...overrides,
  };
}

function makeSlabBlock(rows?: any[]): Block {
  return {
    blockId: 'block-slab',
    type: 'slab_table',
    title: 'Slab Block',
    visible: true,
    applicableRegions: ['ALL'],
    source: 'master',
    lastUpdatedAt: '2024-01-01T00:00:00Z',
    config: {
      groupName: 'Luxury Emulsions',
      volUnit: 'L',
      rows: rows ?? [
        { rowId: 'row-s1', applicableRegions: ['ALL'], volMin: 0, volMax: 200, benefit: { value: 200, benefitType: 'fixed_inr' } },
        { rowId: 'row-s2', applicableRegions: ['ALL'], volMin: 201, volMax: 500, benefit: { value: 400, benefitType: 'fixed_inr' } },
      ],
    } as SlabConfig,
  };
}

function makeMatrixBlock(): Block {
  return {
    blockId: 'block-matrix',
    type: 'matrix_table',
    title: 'Matrix Block',
    visible: true,
    applicableRegions: ['ALL'],
    source: 'master',
    lastUpdatedAt: '2024-01-01T00:00:00Z',
    config: {
      volUnit: 'L',
      productColumns: [
        { colId: 'col-1', label: 'Product A' },
        { colId: 'col-2', label: 'Product B' },
        { colId: 'col-3', label: 'Product C' },
      ],
      rows: [
        {
          rowId: 'row-m1',
          applicableRegions: ['ALL'],
          volMin: 0,
          volMax: 100,
          benefits: [
            { value: 5, benefitType: 'percentage' },
            { value: 10, benefitType: 'percentage' },
            { value: 15, benefitType: 'percentage' },
          ],
        },
      ],
    } as MatrixConfig,
  };
}

describe('ResolverService', () => {
  let service: ResolverService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ResolverService],
    }).compile();

    service = module.get<ResolverService>(ResolverService);
  });

  // Test 1 — Cell change
  it('applies CELL_CHANGED override to a BenefitCell', () => {
    const master = [makeInBillBlock()];
    const overrides = [
      {
        override_type: 'CELL_CHANGED',
        block_id: 'block-1',
        row_id: 'row-1',
        cell_id: 'cell-benefit',
        curr_value: { value: 10, benefitType: 'percentage' },
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    const row = (result[0].config as InBillConfig).rows[0];
    const cell = row.cells.find((c) => c.cellId === 'cell-benefit') as BenefitCell;
    expect(cell.value).toBe(10);
  });

  // Test 2 — Row add
  it('inserts a new row via ROW_ADDED override', () => {
    const master = [makeSlabBlock([
      { rowId: 'row-s1', applicableRegions: ['ALL'], volMin: 0, volMax: 200, benefit: { value: 200, benefitType: 'fixed_inr' } },
    ])];
    const newRow: SlabRow = {
      rowId: 'row-new',
      applicableRegions: ['ALL'],
      volMin: 201,
      volMax: 500,
      benefit: { value: 500, benefitType: 'fixed_inr' },
    };
    const overrides = [
      {
        override_type: 'ROW_ADDED',
        block_id: 'block-slab',
        row_id: 'row-new',
        curr_value: newRow,
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    const rows = (result[0].config as SlabConfig).rows;
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.rowId === 'row-new')).toBeDefined();
  });

  // Test 3 — Row remove
  it('removes a row via ROW_REMOVED override', () => {
    const master = [makeSlabBlock()];
    const overrides = [
      {
        override_type: 'ROW_REMOVED',
        block_id: 'block-slab',
        row_id: 'row-s1',
        curr_value: null,
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    const rows = (result[0].config as SlabConfig).rows;
    expect(rows).toHaveLength(1);
    expect(rows.find((r) => r.rowId === 'row-s1')).toBeUndefined();
  });

  // Test 4 — Block remove
  it('sets block.visible = false via BLOCK_REMOVED (never splices)', () => {
    const master = [makeInBillBlock()];
    const overrides = [
      {
        override_type: 'BLOCK_REMOVED',
        block_id: 'block-1',
        curr_value: null,
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    expect(result).toHaveLength(1);
    expect(result[0].visible).toBe(false);
  });

  // Test 5 — Block add
  it('appends a new block via BLOCK_ADDED override', () => {
    const master = [makeInBillBlock()];
    const newBlock: Block = {
      blockId: 'block-new',
      type: 'prose_note',
      title: 'New Block',
      visible: true,
      applicableRegions: ['ALL'],
      source: 'regional',
      lastUpdatedAt: '2024-01-02T00:00:00Z',
      config: { body: 'New note' },
    };
    const overrides = [
      {
        override_type: 'BLOCK_ADDED',
        block_id: 'block-new',
        curr_value: newBlock,
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    expect(result).toHaveLength(2);
    expect(result.find((b) => b.blockId === 'block-new')).toBeDefined();
  });

  // Test 6 — COL_REMOVED benefit sync
  it('removes the column and splices benefit at the original index for COL_REMOVED', () => {
    const master = [makeMatrixBlock()];
    const overrides = [
      {
        override_type: 'COL_REMOVED',
        block_id: 'block-matrix',
        col_id: 'col-2',
        curr_value: null,
        change_source: 'regional',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    const config = result[0].config as MatrixConfig;
    expect(config.productColumns).toHaveLength(2);
    expect(config.productColumns.find((c) => c.colId === 'col-2')).toBeUndefined();
    expect(config.rows[0].benefits).toHaveLength(2);
    expect(config.rows[0].benefits[0].value).toBe(5);
    expect(config.rows[0].benefits[1].value).toBe(15);
  });

  // Test 7 — Source tagging
  it('tags BenefitCell._source from CELL_CHANGED change_source', () => {
    const master = [makeInBillBlock()];
    const overrides = [
      {
        override_type: 'CELL_CHANGED',
        block_id: 'block-1',
        row_id: 'row-1',
        cell_id: 'cell-benefit',
        curr_value: { value: 12, benefitType: 'percentage' },
        change_source: 'master_propagated',
        updated_at: '2024-01-02T00:00:00Z',
      },
    ];

    const result = service.resolveDocument(master, overrides);
    const row = (result[0].config as InBillConfig).rows[0];
    const cell = row.cells.find((c) => c.cellId === 'cell-benefit') as BenefitCell;
    expect(cell._source).toBe('master_propagated');

    // Untouched cells default to master
    const catCell = row.cells.find((c) => c.cellId === 'cell-cat');
    expect((catCell as any)._source).toBeUndefined();
  });

  // Test 8 — Block region applicability filter
  it('hides blocks not applicable to the given regionCode (Pass 5)', () => {
    const blockA: Block = {
      ...makeInBillBlock(),
      blockId: 'block-a',
      title: 'Block A',
      applicableRegions: ['ALL'],
    };
    const blockB: Block = {
      ...makeInBillBlock(),
      blockId: 'block-b',
      title: 'Block B',
      applicableRegions: ['UP_CENTRAL', 'MAHARASHTRA'],
    };
    const blockC: Block = {
      ...makeInBillBlock(),
      blockId: 'block-c',
      title: 'Block C',
      applicableRegions: ['KARNATAKA'],
    };

    const result = service.resolveDocument([blockA, blockB, blockC], [], 'UP_CENTRAL');
    expect(result.find((b) => b.blockId === 'block-a')!.visible).toBe(true);
    expect(result.find((b) => b.blockId === 'block-b')!.visible).toBe(true);
    expect(result.find((b) => b.blockId === 'block-c')!.visible).toBe(false);
  });

  // Test 9 — Row region applicability filter
  it('filters out rows not applicable to the given regionCode (Pass 5)', () => {
    const master = [
      makeSlabBlock([
        { rowId: 'row-1', applicableRegions: ['ALL'], volMin: 0, volMax: 200, benefit: { value: 200, benefitType: 'fixed_inr' } },
        { rowId: 'row-2', applicableRegions: ['UP_CENTRAL'], volMin: 201, volMax: 500, benefit: { value: 400, benefitType: 'fixed_inr' } },
        { rowId: 'row-3', applicableRegions: ['MAHARASHTRA'], volMin: 501, volMax: null, benefit: { value: 700, benefitType: 'fixed_inr' } },
      ]),
    ];

    const result = service.resolveDocument(master, [], 'UP_CENTRAL');
    const block = result[0];
    expect(block.visible).toBe(true);
    const rows = (block.config as SlabConfig).rows;
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.rowId === 'row-1')).toBeDefined();
    expect(rows.find((r) => r.rowId === 'row-2')).toBeDefined();
    expect(rows.find((r) => r.rowId === 'row-3')).toBeUndefined();
  });
});
