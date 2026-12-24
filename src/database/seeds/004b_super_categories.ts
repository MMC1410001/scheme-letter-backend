import type { Knex } from 'knex';

export async function seed(knex: Knex): Promise<void> {
  const superCats = [
    { name: 'Emulsions, Exterior Textures and Designer Finishes', display_order: 1 },
    { name: 'Enamels, Distempers and Undercoats',                 display_order: 2 },
    { name: 'Wood Finishes (Allwood) and Waterproofing (AllDry)', display_order: 3 },
  ];

  await knex('super_categories').insert(superCats).onConflict('name').ignore();

  const catRows = await knex('super_categories').select('id', 'name');
  const catMap: Record<string, string> = {};
  for (const c of catRows) {
    catMap[c.name] = c.id;
  }

  const EMU = 'Emulsions, Exterior Textures and Designer Finishes';
  const ENM = 'Enamels, Distempers and Undercoats';
  const WOD = 'Wood Finishes (Allwood) and Waterproofing (AllDry)';

  const catSuperCatMap: { categoryName: string; superCatName: string }[] = [
    { categoryName: 'Luxury Emulsions',                  superCatName: EMU },
    { categoryName: 'Premium Emulsions',                 superCatName: EMU },
    { categoryName: 'Economy Emulsions',                 superCatName: EMU },
    { categoryName: 'Stainers',                          superCatName: EMU },
    { categoryName: 'Designer Finish',                   superCatName: EMU },
    { categoryName: 'Exterior Textures',                 superCatName: EMU },
    { categoryName: 'Enamels',                           superCatName: ENM },
    { categoryName: 'Distempers',                        superCatName: ENM },
    { categoryName: 'Luxury Undercoats',                 superCatName: ENM },
    { categoryName: 'Premium Undercoats',                superCatName: ENM },
    { categoryName: 'Economy Undercoats',                superCatName: ENM },
    { categoryName: 'Enamel Undercoats',                 superCatName: ENM },
    { categoryName: 'Allwood Luxury range',              superCatName: WOD },
    { categoryName: 'Allwood- Economy and Premium range',superCatName: WOD },
    { categoryName: 'Allwood Melamine',                  superCatName: WOD },
    { categoryName: 'Allwood Softtouch',                 superCatName: WOD },
    { categoryName: 'Allwood Thinners',                  superCatName: WOD },
    { categoryName: 'Allwood Wood Fillers',              superCatName: WOD },
    { categoryName: 'Allwood Wood Stains',               superCatName: WOD },
    { categoryName: 'Allwood NC Sanding Sealer',         superCatName: WOD },
    { categoryName: 'AllDry Waterproofing',              superCatName: WOD },
    // 'Other / No Inbill Items' and 'Other / Excluded Items' intentionally left unmapped (super_cat_id stays NULL)
  ];

  for (const m of catSuperCatMap) {
    await knex('product_categories')
      .where({ name: m.categoryName })
      .update({ super_cat_id: catMap[m.superCatName] });
  }
}
