import type { Knex } from 'knex';

// Fixed UUID for the special "ALL" sentinel — must never change
export const ALL_REGION_ID = '00000000-0000-0000-0000-000000000001';

export async function seed(knex: Knex): Promise<void> {
  await knex.raw('TRUNCATE TABLE regional_schemes, regions RESTART IDENTITY CASCADE');

  await knex.raw(`
    INSERT INTO regions (id, code, name, level, parent_id)
    VALUES ('${ALL_REGION_ID}', 'ALL', 'All Regions', 'zone', NULL)
    ON CONFLICT (id) DO NOTHING
  `);

  const zones = [
    { code: 'ZN01-SOU', name: 'South' },
    { code: 'ZN02-WES', name: 'West' },
    { code: 'ZN03-CEN', name: 'Central' },
    { code: 'ZN04-EAS', name: 'East' },
    { code: 'ZN05-NOR', name: 'North' },
  ];

  const insertedZones = await knex('regions')
    .insert(zones.map((z) => ({ code: z.code, name: z.name, level: 'zone' })))
    .returning(['id', 'code']);

  const zoneIdByCode: Record<string, string> = {};
  for (const z of insertedZones) zoneIdByCode[z.code] = z.id;

  // Region names match exactly the names used in regional_overrides_april_2026_regions_only.json
  const regions: { code: string; name: string; zone: string }[] = [
    // South
    { code: 'REG01-KER',  name: 'Kerala',                                                   zone: 'ZN01-SOU' },
    { code: 'REG02-KAE',  name: 'Karnataka East',                                            zone: 'ZN01-SOU' },
    { code: 'REG03-KAW',  name: 'Karnataka West',                                            zone: 'ZN01-SOU' },
    { code: 'REG04-TNNS', name: "Tamil Nadu - North & South region (EX Chennai Depot's)",    zone: 'ZN01-SOU' },
    // West
    { code: 'REG05-GJT',  name: 'Gujarat (North & South)',                                   zone: 'ZN02-WES' },
    { code: 'REG06-MHS',  name: 'Maharashtra (South)',                                       zone: 'ZN02-WES' },
    { code: 'REG07-MHM',  name: 'Mumbai',                                                    zone: 'ZN02-WES' },
    { code: 'REG08-MHN',  name: 'Maharashtra (North)',                                       zone: 'ZN02-WES' },
    { code: 'REG09-CGH',  name: 'Chhattisgarh',                                              zone: 'ZN02-WES' },
    // Central
    { code: 'REG10-UPE',  name: 'UP East',                                                   zone: 'ZN03-CEN' },
    { code: 'REG11-UPC',  name: 'UP Central',                                                zone: 'ZN03-CEN' },
    { code: 'REG12-UPW',  name: 'UP West',                                                   zone: 'ZN03-CEN' },
    { code: 'REG13-MPW',  name: 'MP West',                                                   zone: 'ZN03-CEN' },
    { code: 'REG14-MPE',  name: 'MP East',                                                   zone: 'ZN03-CEN' },
    { code: 'REG15-JHK',  name: 'Jharkhand',                                                 zone: 'ZN03-CEN' },
    { code: 'REG16-BRN',  name: 'Bihar (North & South)',                                     zone: 'ZN03-CEN' },
    // East
    { code: 'REG17-WBX',  name: 'West Bengal Ex Kolkata',                                    zone: 'ZN04-EAS' },
    { code: 'REG18-NES',  name: 'North East',                                                zone: 'ZN04-EAS' },
    { code: 'REG19-ODI',  name: 'Odisha',                                                    zone: 'ZN04-EAS' },
    { code: 'REG20-ANP',  name: 'Andhra Pradesh',                                            zone: 'ZN04-EAS' },
    { code: 'REG21-TEL',  name: 'Telangana',                                                 zone: 'ZN04-EAS' },
    // North
    { code: 'REG22-DEL',  name: 'Delhi',                                                     zone: 'ZN05-NOR' },
    { code: 'REG23-HAR',  name: 'Haryana',                                                   zone: 'ZN05-NOR' },
    { code: 'REG24-RAJ',  name: 'Rajasthan',                                                 zone: 'ZN05-NOR' },
    { code: 'REG25-PBC',  name: 'Punjab-cpz',                                                zone: 'ZN05-NOR' },
    { code: 'REG26-JKH',  name: 'J&K & HP',                                                 zone: 'ZN05-NOR' },
  ];

  await knex('regions').insert(
    regions.map((r) => ({
      code: r.code,
      name: r.name,
      level: 'region',
      parent_id: zoneIdByCode[r.zone],
    })),
  );

}
