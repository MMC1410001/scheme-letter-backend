import type { Knex } from 'knex';

type ProductSeed = {
  name: string;
  category: string;
  applicationType: 'Interior' | 'Exterior' | 'Stainer' | null;
  active?: boolean;
};

const productSeedRows: ProductSeed[] = [
  // Luxury Emulsions
  { name: 'One Pure Legend',            category: 'Luxury Emulsions', applicationType: 'Interior' },
  { name: 'One Pure Elegance',          category: 'Luxury Emulsions', applicationType: 'Interior' },
  { name: 'One Pure Elegance Soft',     category: 'Luxury Emulsions', applicationType: 'Interior' },
  { name: 'One Pure Elegance Matte',    category: 'Luxury Emulsions', applicationType: 'Interior' },
  { name: 'One Pure Elegance Shine',    category: 'Luxury Emulsions', applicationType: 'Interior' },
  { name: 'One True Vision',            category: 'Luxury Emulsions', applicationType: 'Exterior' },
  { name: 'One True Look',              category: 'Luxury Emulsions', applicationType: 'Exterior' },
  { name: 'One True Flex',              category: 'Luxury Emulsions', applicationType: 'Exterior' },
  { name: 'One True Life',              category: 'Luxury Emulsions', applicationType: 'Exterior' },
  { name: 'One Inspire Clear Coat',     category: 'Luxury Emulsions', applicationType: 'Exterior' },

  // Premium Emulsions
  { name: 'Calista Ever Stay',          category: 'Premium Emulsions', applicationType: 'Interior' },
  { name: 'Calista Ever Wash',          category: 'Premium Emulsions', applicationType: 'Interior' },
  { name: 'Calista Ever Wash Shine',    category: 'Premium Emulsions', applicationType: 'Interior' },
  { name: 'Calista Ever Clear',         category: 'Premium Emulsions', applicationType: 'Interior' },
  { name: 'Calista Ever Clear Matte',   category: 'Premium Emulsions', applicationType: 'Interior' },
  { name: 'Calista Neo Star',           category: 'Premium Emulsions', applicationType: 'Exterior' },
  { name: 'Calista Neo Star Shine',     category: 'Premium Emulsions', applicationType: 'Exterior' },
  { name: 'Calista Neo Tile Shade',     category: 'Premium Emulsions', applicationType: 'Exterior' },
  { name: 'Calista Neo Floor Shade',    category: 'Premium Emulsions', applicationType: 'Exterior' },
  { name: 'Calista Lustre Finish',      category: 'Premium Emulsions', applicationType: null },

  // Economy Emulsions
  { name: 'Style Color Fresh',          category: 'Economy Emulsions', applicationType: 'Interior' },
  { name: 'Style Color Smart',          category: 'Economy Emulsions', applicationType: 'Interior' },
  { name: 'Style Color Smart Shine',    category: 'Economy Emulsions', applicationType: 'Interior' },
  { name: 'Style Power Fit',            category: 'Economy Emulsions', applicationType: 'Exterior' },
  { name: 'Style Power Bright',         category: 'Economy Emulsions', applicationType: 'Exterior' },
  { name: 'Style Power Bright Shine',   category: 'Economy Emulsions', applicationType: 'Exterior' },
  { name: 'Style Universal Stainers',   category: 'Stainers',          applicationType: 'Stainer' },

  // Designer Finish / Exterior Textures
  { name: 'One Dream Range',            category: 'Designer Finish',   applicationType: null },
  { name: 'One Timeless Range',         category: 'Designer Finish',   applicationType: null },
  { name: 'One Explore 15',             category: 'Exterior Textures', applicationType: null },
  { name: 'One Inspire Concrete',       category: 'Exterior Textures', applicationType: null },
  { name: 'One Explore Roller',         category: 'Exterior Textures', applicationType: null },

  // Enamels
  { name: 'One Aerosol',                       category: 'Enamels', applicationType: null },
  { name: 'Calista Sparkle Gloss',             category: 'Enamels', applicationType: null },
  { name: 'Sparkle Gloss',                     category: 'Enamels', applicationType: null },
  { name: 'Calista Sparkle Satin',             category: 'Enamels', applicationType: null },
  { name: 'Sparkle Satin',                     category: 'Enamels', applicationType: null },
  { name: 'Calista Sparkle PU',                category: 'Enamels', applicationType: null },
  { name: 'Sparkle PU',                        category: 'Enamels', applicationType: null },
  { name: 'Style Cover Max Gloss',             category: 'Enamels', applicationType: null },
  { name: 'Cover Max Gloss',                   category: 'Enamels', applicationType: null },
  { name: 'Calista Aluminum Paint',            category: 'Enamels', applicationType: null },
  { name: 'Calista Clear Synthetic Varnish',   category: 'Enamels', applicationType: null },

  // Undercoats / Primers
  { name: 'One Pro Smooth Primer',              category: 'Luxury Undercoats',  applicationType: 'Interior' },
  { name: 'Pro Smooth Primer',                  category: 'Luxury Undercoats',  applicationType: 'Interior' },
  { name: 'One Pro Primer And Putty',           category: 'Luxury Undercoats',  applicationType: 'Interior' },
  { name: 'Pro Primer and Putty',               category: 'Luxury Undercoats',  applicationType: 'Interior' },
  { name: 'One Pro Smooth Putty',               category: 'Luxury Undercoats',  applicationType: 'Interior' },
  { name: 'Calista Pro White Primer',           category: 'Premium Undercoats', applicationType: 'Interior' },
  { name: 'Pro White Primer',                   category: 'Premium Undercoats', applicationType: 'Interior' },
  { name: 'Calista Perfect Choice Primer',      category: 'Premium Undercoats', applicationType: 'Exterior' },
  { name: 'Perfect Choice Primer',              category: 'Premium Undercoats', applicationType: 'Exterior' },
  { name: 'Style Pro Hide Primer',              category: 'Economy Undercoats', applicationType: 'Interior' },
  { name: 'Pro Hide Primer',                    category: 'Economy Undercoats', applicationType: 'Interior' },
  { name: 'Style Pro Fresh Primer',             category: 'Economy Undercoats', applicationType: 'Interior' },
  { name: 'Pro Fresh Primer',                   category: 'Economy Undercoats', applicationType: 'Interior' },
  { name: 'Style Perfect Start Primer',         category: 'Economy Undercoats', applicationType: 'Exterior' },
  { name: 'Perfect Start Primer',               category: 'Economy Undercoats', applicationType: 'Exterior' },
  { name: 'Style Pro Hide Cement ST Primer',    category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Pro Hide Cement ST Primer',          category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Calista Pro White Cement ST Primer', category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Pro White Cement ST Primer',         category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Calista Sparkle RO Primer',          category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Sparkle RO Primer',                  category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Calista Sparkle Wood Primer',        category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Sparkle Wood Primer',                category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Calista Sparkle YO Primer',          category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Sparkle YO Primer',                  category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Style Cover Max RO Primer',          category: 'Enamel Undercoats',  applicationType: null },
  { name: 'Cover Max RO Primer',                category: 'Enamel Undercoats',  applicationType: null },

  // Distempers
  { name: 'Style Super Bright', category: 'Distempers', applicationType: null },
  { name: 'Style Super Smooth', category: 'Distempers', applicationType: null },

  // AllDry Waterproofing
  { name: 'AllDry WallnRoof 10',           category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallnRoof 10',                  category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry WallnRoof 12',           category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallnRoof 12',                  category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry WallnRoof 14',           category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallnRoof 14',                  category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry WallnRoof 7',            category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallnRoof 7',                   category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry WallFix 4',              category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallFix4',                      category: 'AllDry Waterproofing', applicationType: null },
  { name: 'WallFix 4',                     category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Repair Master',          category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Repair Master',                 category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Crack Master Paste',     category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Crack Master',                  category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Total Stop',             category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Total Stop',                    category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Total Win',              category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Total Win',                     category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Total 2K',              category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Total 2K',                      category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Total 2K Flex',         category: 'AllDry Waterproofing', applicationType: null },
  { name: 'AllDry Salt Seal',              category: 'AllDry Waterproofing', applicationType: null },
  { name: 'Salt Seal',                     category: 'AllDry Waterproofing', applicationType: null },

  // Allwood / Wood Finishes
  { name: 'Allwood Softtouch Gloss',           category: 'Allwood Softtouch',          applicationType: null },
  { name: 'Allwood Softtouch Matte',           category: 'Allwood Softtouch',          applicationType: null },
  { name: 'Allwood Melamine',                  category: 'Allwood Melamine',           applicationType: null },
  { name: 'Allwood Melamine Ultra Clear',      category: 'Allwood Melamine',           applicationType: null },
  { name: 'Allwood Melamine Ultra',            category: 'Allwood Melamine',           applicationType: null },
  { name: 'Allwood NC Sanding Sealer',         category: 'Allwood NC Sanding Sealer',  applicationType: null },
  { name: 'NC Sanding Sealer',                 category: 'Allwood NC Sanding Sealer',  applicationType: null },
  { name: 'Allwood Wood Fillers',              category: 'Allwood Wood Fillers',       applicationType: null },
  { name: 'Allwood Wood Stains',               category: 'Allwood Wood Stains',        applicationType: null },
  { name: 'Allwood Melamine Thinner',          category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood Excel One',                 category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood Excel One Thinner',         category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood Excel One Smooth Thinner',  category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood PU Thinner',                category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood Slow Drying PU Thinner',    category: 'Allwood Thinners',           applicationType: null },
  { name: 'Allwood PU Exterior Gloss',         category: 'Allwood Luxury range',       applicationType: 'Exterior' },
  { name: 'Allwood PU Exterior Matte',         category: 'Allwood Luxury range',       applicationType: 'Exterior' },
  { name: 'Allwood PU Exterior Sealer',        category: 'Allwood Luxury range',       applicationType: 'Exterior' },
  { name: 'Allwood PU Interior Gloss',         category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Interior Matte',         category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Interior Sealer',        category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Color Exterior Gloss',   category: 'Allwood Luxury range',       applicationType: 'Exterior' },
  { name: 'Allwood PU Color Interior Gloss',   category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Color Interior Metallic',category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Color Interior Metalic', category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Color Interior Satin',   category: 'Allwood Luxury range',       applicationType: 'Interior' },
  { name: 'Allwood PU Color Sealer',           category: 'Allwood Luxury range',       applicationType: null },

  // Non-scheme / exclusion items
  { name: 'Calista Knifing Paste Filler',                                    category: 'Other / No Inbill Items',  applicationType: null, active: false },
  { name: '4L SKUs of emulsions',                                             category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: '4L SKUs of primers (WT)',                                          category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: '4L SKUs of All Dry Waterproofing products with 10P benefits',      category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: '5kg Acrylic putty',                                                category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Tinting machine Colorants',                                        category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Allwood Italian PU',                                               category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Italian PU',                                                       category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Indian PU',                                                        category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Indian PU Color',                                                  category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Wallpapers',                                                       category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Wallpapers Catalogues',                                            category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Catalogues',                                                       category: 'Other / Excluded Items',   applicationType: null, active: false },
  { name: 'Fable Adhesives',                                                  category: 'Other / Excluded Items',   applicationType: null, active: false },
];

const allowedApplicationTypes = new Set(['Interior', 'Exterior', 'Stainer']);

function uniqueByName(rows: ProductSeed[]): ProductSeed[] {
  const seen = new Set<string>();
  const result: ProductSeed[] = [];

  for (const row of rows) {
    const normalized = row.name.trim().toLowerCase();
    if (row.applicationType !== null && !allowedApplicationTypes.has(row.applicationType)) {
      throw new Error(`Unsupported applicationType '${row.applicationType}' for product '${row.name}'`);
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push({ name: row.name.trim(), category: row.category.trim(), applicationType: row.applicationType, active: row.active ?? true });
    }
  }

  return result;
}

function getInsertedId(insertResult: unknown): string | number {
  if (Array.isArray(insertResult)) {
    const first = insertResult[0] as unknown;
    if (typeof first === 'object' && first !== null && 'id' in first) {
      return (first as { id: string | number }).id;
    }
    return first as string | number;
  }
  if (typeof insertResult === 'object' && insertResult !== null && 'id' in insertResult) {
    return (insertResult as { id: string | number }).id;
  }
  return insertResult as string | number;
}

export async function seed(knex: Knex): Promise<void> {
  await knex.transaction(async (trx) => {
    const hasApplicationType = await trx.schema.hasColumn('products', 'application_type');
    if (!hasApplicationType) {
      throw new Error("Missing 'application_type' column on products. Run migrations before seeding.");
    }

    await trx('products').del();
    await trx('product_categories').del();

    const products = uniqueByName(productSeedRows);
    const categories = Array.from(new Set(products.map((p) => p.category))).sort();
    const categoryMap = new Map<string, string | number>();

    for (const categoryName of categories) {
      const inserted = await trx('product_categories').insert({ name: categoryName }).returning('id');
      categoryMap.set(categoryName, getInsertedId(inserted));
    }

    const productRows = products.map((p) => {
      const categoryId = categoryMap.get(p.category);
      if (!categoryId) throw new Error(`Missing category '${p.category}' for product '${p.name}'`);
      return { name: p.name, category_id: categoryId, application_type: p.applicationType, active: p.active ?? true };
    });

    if (productRows.length > 0) {
      await trx.batchInsert('products', productRows, 100);
    }
  });
}
