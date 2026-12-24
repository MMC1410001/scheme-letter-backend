const { Client } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://jyotipanda@localhost:5432/scheme_gen';
const MASTER_ID = process.env.MASTER_SCHEME_ID || 'a1541b3b-d880-4a6d-8809-1eb1fdd29884';
const REGION_CODES = ['JHARKHAND', 'GUJARAT', 'UP_CENTRAL'];

const client = new Client({ connectionString: DATABASE_URL });

const unique = (items) => Array.from(new Set(items.filter(Boolean)));

const retagRows = (value, pattern, stats) => {
  if (!value || typeof value !== 'object') return;

  if (Array.isArray(value)) {
    value.forEach((item) => retagRows(item, pattern, stats));
    return;
  }

  if (Array.isArray(value.rows)) {
    value.rows.forEach((row, index) => {
      if (!row || typeof row !== 'object') return;
      row.scopeIds = [...pattern[index % pattern.length]];
      stats.rows += 1;
    });
  }

  Object.values(value).forEach((child) => retagRows(child, pattern, stats));
};

async function ensureRegionalScheme(master, region) {
  const existing = await client.query(
    'select id from regional_schemes where master_scheme_id = $1 and region_id = $2',
    [master.id, region.id],
  );
  if (existing.rowCount > 0) return existing.rows[0].id;

  const seqResult = await client.query(
    'select sequence from letter_sequences where cycle_month = $1 and region_id = $2',
    [master.cycle_month, region.id],
  );
  const sequence = seqResult.rowCount > 0 ? seqResult.rows[0].sequence + 1 : 1;

  if (seqResult.rowCount > 0) {
    await client.query(
      'update letter_sequences set sequence = $1 where cycle_month = $2 and region_id = $3',
      [sequence, master.cycle_month, region.id],
    );
  } else {
    await client.query(
      'insert into letter_sequences (cycle_month, region_id, sequence) values ($1, $2, $3)',
      [master.cycle_month, region.id, sequence],
    );
  }

  const letterNumber = `BO/${region.code}/${master.cycle_month}/${String(sequence).padStart(4, '0')}`;
  const inserted = await client.query(
    `insert into regional_schemes (master_scheme_id, region_id, letter_number, created_by)
     values ($1, $2, $3, $4)
     returning id`,
    [master.id, region.id, letterNumber, 'seed'],
  );
  return inserted.rows[0].id;
}

async function main() {
  await client.connect();
  try {
    await client.query('begin');

    const masterResult = await client.query(
      'select * from master_schemes where id = $1 and active = true for update',
      [MASTER_ID],
    );
    if (masterResult.rowCount === 0) throw new Error(`Master scheme ${MASTER_ID} not found`);
    const master = masterResult.rows[0];

    const regionResult = await client.query(
      'select id, name, code from regions where code = any($1::text[]) order by code',
      [REGION_CODES],
    );
    const byCode = new Map(regionResult.rows.map((row) => [row.code, row]));
    const missing = REGION_CODES.filter((code) => !byCode.has(code));
    if (missing.length > 0) throw new Error(`Missing regions: ${missing.join(', ')}`);

    const regions = REGION_CODES.map((code) => byCode.get(code));
    const pattern = [
      ['ALL'],
      [byCode.get('JHARKHAND').id],
      [byCode.get('GUJARAT').id],
      [byCode.get('UP_CENTRAL').id],
      [byCode.get('JHARKHAND').id, byCode.get('GUJARAT').id],
      [byCode.get('GUJARAT').id, byCode.get('UP_CENTRAL').id],
      [byCode.get('JHARKHAND').id, byCode.get('UP_CENTRAL').id],
    ];

    const blocks = JSON.parse(JSON.stringify(master.blocks || []));
    const stats = { rows: 0 };
    retagRows(blocks, pattern, stats);

    const geographyScope = unique([...(master.geography_scope || []), ...regions.map((region) => region.id)]);

    await client.query(
      'update master_schemes set blocks = $1::jsonb, geography_scope = $2::jsonb where id = $3',
      [JSON.stringify(blocks), JSON.stringify(geographyScope), master.id],
    );

    for (const region of regions) {
      await ensureRegionalScheme(master, region);
    }

    await client.query('commit');
    console.log(`Seeded ${stats.rows} rows with explicit ALL/Jharkhand/Gujarat/UP Central badges.`);
    console.log(`Master geography_scope now has ${geographyScope.length} region(s).`);
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
