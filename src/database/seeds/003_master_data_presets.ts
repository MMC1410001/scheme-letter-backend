import type { Knex } from 'knex';

export async function seed(knex: Knex): Promise<void> {
  await knex('master_data')
    .whereIn('key', ['preset-inbill-emulsions', 'preset-inbill-enamels', 'preset-luxury-slab'])
    .del();

  const luxuryCat = await knex('product_categories').where({ name: 'Luxury Emulsions' }).first();
  const premiumCat = await knex('product_categories').where({ name: 'Premium Emulsions' }).first();
  const enamelCat = await knex('product_categories').where({ name: 'Enamels' }).first();
  const interiorType = await knex('product_types').where({ name: 'Interior' }).first();
  const exteriorType = await knex('product_types').where({ name: 'Exterior' }).first();
  const dashType = await knex('product_types').where({ name: '—' }).first();

  if (!interiorType || !exteriorType || !dashType) {
    console.warn('[seed:003] product_types not populated — skipping master_data presets');
    return;
  }

  const luxuryProducts = await knex('products')
    .where({ category_id: luxuryCat.id, active: true })
    .orderBy('created_at', 'asc');
  const premiumProducts = await knex('products')
    .where({ category_id: premiumCat.id, active: true })
    .orderBy('created_at', 'asc');
  const enamelProducts = await knex('products')
    .where({ category_id: enamelCat.id, active: true })
    .orderBy('created_at', 'asc');

  const rId = () => crypto.randomUUID();

  // preset-inbill-emulsions: rows for luxury and premium emulsions
  const inbillEmulsionRows = [
    ...luxuryProducts.map((p) => ({
      rowId: rId(),
      applicableRegions: ['ALL'],
      cells: [
        { cellId: rId(), type: 'category_ref', categoryId: luxuryCat.id, value: 'Luxury Emulsions' },
        { cellId: rId(), type: 'type_ref', typeId: interiorType.id, value: 'Interior' },
        { cellId: rId(), type: 'product_ref', productId: p.id, value: p.name },
        { cellId: rId(), type: 'benefit', value: 8, benefitType: 'percentage' },
      ],
    })),
    ...premiumProducts.map((p) => ({
      rowId: rId(),
      applicableRegions: ['ALL'],
      cells: [
        { cellId: rId(), type: 'category_ref', categoryId: premiumCat.id, value: 'Premium Emulsions' },
        { cellId: rId(), type: 'type_ref', typeId: interiorType.id, value: 'Interior' },
        { cellId: rId(), type: 'product_ref', productId: p.id, value: p.name },
        { cellId: rId(), type: 'benefit', value: 6, benefitType: 'percentage' },
      ],
    })),
  ];

  // preset-inbill-enamels: rows for enamel products
  const inbillEnamelRows = enamelProducts.map((p) => ({
    rowId: rId(),
    applicableRegions: ['ALL'],
    cells: [
      { cellId: rId(), type: 'category_ref', categoryId: enamelCat.id, value: 'Enamels' },
      { cellId: rId(), type: 'type_ref', typeId: dashType.id, value: '—' },
      { cellId: rId(), type: 'product_ref', productId: p.id, value: p.name },
      { cellId: rId(), type: 'benefit', value: 5, benefitType: 'percentage' },
    ],
  }));

  // preset-luxury-slab: slab table for luxury emulsions
  const luxurySlabRows = [
    { rowId: rId(), applicableRegions: ['ALL'], volMin: 0,   volMax: 200,  benefit: { value: 200, benefitType: 'fixed_inr' } },
    { rowId: rId(), applicableRegions: ['ALL'], volMin: 201, volMax: 500,  benefit: { value: 400, benefitType: 'fixed_inr' } },
    { rowId: rId(), applicableRegions: ['ALL'], volMin: 501, volMax: 1000, benefit: { value: 700, benefitType: 'fixed_inr' } },
    { rowId: rId(), applicableRegions: ['ALL'], volMin: 1001, volMax: null, benefit: { value: 1000, benefitType: 'fixed_inr' } },
  ];

  await knex('master_data').insert([
    {
      type: 'block_preset',
      key: 'preset-inbill-emulsions',
      value: JSON.stringify({
        blockType: 'inbill_table',
        title: 'In-Bill Scheme — Emulsions',
        applicableRegions: ['ALL'],
        config: {
          columns: ['Category', 'Type', 'Product', 'Benefit (%)'],
          rows: inbillEmulsionRows,
        },
      }),
    },
    {
      type: 'block_preset',
      key: 'preset-inbill-enamels',
      value: JSON.stringify({
        blockType: 'inbill_table',
        title: 'In-Bill Scheme — Enamels',
        applicableRegions: ['ALL'],
        config: {
          columns: ['Category', 'Type', 'Product', 'Benefit (%)'],
          rows: inbillEnamelRows,
        },
      }),
    },
    {
      type: 'block_preset',
      key: 'preset-luxury-slab',
      value: JSON.stringify({
        blockType: 'slab_table',
        title: 'Luxury Volume Slab Scheme',
        applicableRegions: ['ALL'],
        config: {
          groupName: 'Luxury Emulsions',
          volUnit: 'L',
          rows: luxurySlabRows,
        },
      }),
    },
  ]);
}
