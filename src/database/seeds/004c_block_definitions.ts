import type { Knex } from 'knex';

const blockDefinitions = [
  {
    block_type: 'inbill_table',
    label: 'In-Bill Table',
    description: 'In-bill discount table with category, subtype, products and benefit',
    schema_config: {
      volUnit: null,
      supportsModes: ['overall', 'date-wise'],
      columns: [
        { key: 'category', label: 'Category',  type: 'category_ref', required: true  },
        { key: 'subtype',  label: 'Subtype',   type: 'type_ref',     required: false },
        { key: 'products', label: 'Product(s)', type: 'product_ref', required: true  },
        { key: 'benefit',  label: 'In-bill',   type: 'benefit',      required: true  },
      ],
    },
  },
  {
    block_type: 'slab_table',
    label: 'Slab Table',
    description: 'Volume or value range to benefit mapping',
    schema_config: {
      volUnit: 'L',
      supportsModes: ['single'],
      columns: [
        { key: 'vol_min', label: 'Vol Min', type: 'number',  required: true  },
        { key: 'vol_max', label: 'Vol Max', type: 'number',  required: false },
        { key: 'benefit', label: 'Benefit', type: 'benefit', required: true  },
      ],
    },
  },
  {
    block_type: 'matrix_table',
    label: 'Matrix Table',
    description: 'Volume range against multiple product columns',
    schema_config: {
      volUnit: 'L',
      supportsModes: ['single'],
      columns: [
        { key: 'vol_min', label: 'Vol Min', type: 'number', required: true  },
        { key: 'vol_max', label: 'Vol Max', type: 'number', required: false },
      ],
      dynamicColumns: true,
      dynamicColumnType: 'benefit',
    },
  },
  {
    block_type: 'early_bird_table',
    label: 'Early Bird Table',
    description: 'Early bird scheme with date windows and GSR slabs',
    schema_config: {
      volUnit: '₹',
      supportsModes: ['single'],
      supportsMultipleTables: true,
      columns: [
        { key: 'gsr_min', label: 'GSR Min', type: 'number',  required: true  },
        { key: 'gsr_max', label: 'GSR Max', type: 'number',  required: false },
        { key: 'benefit', label: 'CN%',     type: 'benefit', required: true  },
      ],
    },
  },
  {
    block_type: 'gift_table',
    label: 'Gift Table',
    description: 'Billing threshold to gift or reward mapping',
    schema_config: {
      volUnit: null,
      supportsModes: ['single'],
      columns: [
        { key: 'threshold', label: 'Threshold',       type: 'number', required: true  },
        { key: 'label',     label: 'Threshold label', type: 'text',   required: false },
        { key: 'gift',      label: 'Gift / Reward',   type: 'text',   required: true  },
      ],
    },
  },
  {
    block_type: 'volume_slab_table',
    label: 'Volume Slab Table',
    description: 'Volume-based CN slab for specific product groups',
    schema_config: {
      volUnit: 'L',
      supportsModes: ['single'],
      supportsApplicableProducts: true,
      columns: [
        { key: 'vol_min', label: 'Vol Min', type: 'number',  required: true  },
        { key: 'vol_max', label: 'Vol Max', type: 'number',  required: false },
        { key: 'benefit', label: 'CN%',     type: 'benefit', required: true  },
      ],
    },
  },
  {
    block_type: 'text',
    label: 'Rich Text / Note',
    description: 'Free text block for T&C, notes, disclaimers',
    schema_config: {
      volUnit: null,
      supportsModes: ['single'],
      columns: [
        { key: 'body', label: 'Content', type: 'rich_text', required: true },
      ],
    },
  },
  {
    block_type: 'image',
    label: 'Image',
    description: 'Image or banner block',
    schema_config: {
      volUnit: null,
      supportsModes: ['single'],
      columns: [
        { key: 'url',     label: 'Image URL', type: 'text', required: true  },
        { key: 'width',   label: 'Width',     type: 'text', required: false },
        { key: 'caption', label: 'Caption',   type: 'text', required: false },
      ],
    },
  },
  {
    block_type: 'note',
    label: 'Note',
    description: 'Short callout or highlight note',
    schema_config: {
      volUnit: null,
      supportsModes: ['single'],
      columns: [
        { key: 'prefix',  label: 'Prefix',  type: 'text',      required: false },
        { key: 'content', label: 'Content', type: 'rich_text', required: true  },
      ],
    },
  },
];

export async function seed(knex: Knex): Promise<void> {
  for (const bd of blockDefinitions) {
    await knex('block_definitions')
      .insert({
        block_type:    bd.block_type,
        label:         bd.label,
        description:   bd.description,
        schema_config: JSON.stringify(bd.schema_config),
        is_system:     true,
      })
      .onConflict('block_type')
      .ignore();
  }
}
