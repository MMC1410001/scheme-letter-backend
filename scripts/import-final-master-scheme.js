const fs = require('fs');
const { Client } = require('pg');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://jyotipanda@localhost:5432/scheme_gen';
const INPUT_JSON =
  process.env.FINAL_MASTER_JSON ||
  '/Users/jyotipanda/Downloads/master_scheme_final_v12.json';
const MASTER_SCHEME_ID =
  process.env.MASTER_SCHEME_ID || 'a1541b3b-d880-4a6d-8809-1eb1fdd29884';

const client = new Client({ connectionString: DATABASE_URL });

const normalizeKey = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const unique = (items) => Array.from(new Set(items.filter(Boolean)));

const aliasGroups = {
  'tamil nadu ns': ['Tamil Nadu - North & South (Ex Chennai Depots)'],
  'tamil nadu chennai': ['All Chennai Depots'],
  gujarat: ['Gujarat North', 'Gujarat South'],
  'west bengal ex kolkata': ['West Bengal (Ex Kolkata)'],
  'punjab cpz': ['Punjab CPZ'],
  'punjab cpz': ['Punjab CPZ'],
  'j k and hp': ['J&K & HP'],
  kolkata: ['Kolkata'],
};

function buildRegionResolver(regions) {
  const byName = new Map();
  const byCode = new Map();

  regions.forEach((region) => {
    byName.set(normalizeKey(region.name), region);
    byCode.set(normalizeKey(region.code), region);
  });

  return (rawName) => {
    if (rawName === 'ALL') return [{ id: 'ALL', code: 'ALL', name: 'All Regions' }];

    const normalized = normalizeKey(rawName);
    const aliasTargets = aliasGroups[normalized];
    if (aliasTargets) {
      return aliasTargets.map((target) => {
        const found = byName.get(normalizeKey(target));
        if (!found) throw new Error(`Alias "${rawName}" points to missing region "${target}"`);
        return found;
      });
    }

    const direct = byName.get(normalized) || byCode.get(normalized);
    if (!direct) throw new Error(`Could not resolve region scope "${rawName}"`);
    return [direct];
  };
}

function walk(value, visit) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item) => walk(item, visit));
    return;
  }
  visit(value);
  Object.values(value).forEach((child) => walk(child, visit));
}

function normalizeScopes(blocks, resolveRegions) {
  let rowCount = 0;

  walk(blocks, (node) => {
    if (Array.isArray(node.scopeIds)) {
      node.scopeIds = unique(
        node.scopeIds.flatMap((scope) => resolveRegions(scope).map((r) => r.id)),
      );
      rowCount += 1;
    }

    if (Array.isArray(node.applicableRegions)) {
      node.applicableRegions = unique(
        node.applicableRegions.flatMap((scope) =>
          resolveRegions(scope).map((r) => r.code),
        ),
      );
    }
  });

  return rowCount;
}

async function ensureRegionalScheme(master, region) {
  const existing = await client.query(
    'select id from regional_schemes where master_scheme_id = $1 and region_id = $2',
    [master.id, region.id],
  );
  if (existing.rowCount > 0) return existing.rows[0].id;

  const seq = await client.query(
    `insert into letter_sequences (cycle_month, region_id, sequence)
     values ($1, $2, 1)
     on conflict (cycle_month, region_id)
     do update set sequence = letter_sequences.sequence + 1
     returning sequence`,
    [master.cycle_month, region.id],
  );

  const letterNumber = `BO/${region.code}/${master.cycle_month}/${String(seq.rows[0].sequence).padStart(4, '0')}`;
  const inserted = await client.query(
    `insert into regional_schemes (master_scheme_id, region_id, letter_number, created_by)
     values ($1, $2, $3, $4)
     returning id`,
    [master.id, region.id, letterNumber, 'import'],
  );
  return inserted.rows[0].id;
}

async function upsertMasterSnapshot(masterId, blocks) {
  const existing = await client.query(
    'select id from master_snapshots where master_scheme_id = $1',
    [masterId],
  );

  if (existing.rowCount > 0) {
    const updated = await client.query(
      `update master_snapshots
       set blocks = $1::jsonb, frozen_at = now()
       where master_scheme_id = $2
       returning id`,
      [JSON.stringify(blocks), masterId],
    );
    return updated.rows[0].id;
  }

  const inserted = await client.query(
    `insert into master_snapshots (master_scheme_id, blocks)
     values ($1, $2::jsonb)
     returning id`,
    [masterId, JSON.stringify(blocks)],
  );
  return inserted.rows[0].id;
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(INPUT_JSON, 'utf8'));
  const incoming = Array.isArray(raw) ? raw[0] : raw;
  if (!incoming?.blocks?.length) throw new Error('Input JSON does not contain master blocks');

  await client.connect();
  try {
    await client.query('begin');

    const masterResult = await client.query(
      'select * from master_schemes where id = $1 for update',
      [MASTER_SCHEME_ID],
    );
    if (masterResult.rowCount === 0) {
      throw new Error(`Master scheme ${MASTER_SCHEME_ID} not found`);
    }
    const master = masterResult.rows[0];

    const regionsResult = await client.query(
      "select id, code, name from regions where level = 'region'",
    );
    const resolveRegions = buildRegionResolver(regionsResult.rows);

    const blocks = JSON.parse(JSON.stringify(incoming.blocks));
    const scopedRows = normalizeScopes(blocks, resolveRegions);

    const geographyScope = unique(
      (incoming.geography_scope || []).flatMap((scope) =>
        resolveRegions(scope)
          .filter((region) => region.id !== 'ALL')
          .map((region) => region.id),
      ),
    );
    const scopedRegions = geographyScope.map((id) =>
      regionsResult.rows.find((region) => region.id === id),
    );

    const snapshotId = await upsertMasterSnapshot(master.id, blocks);

    await client.query(
      `update master_schemes
       set blocks = $1::jsonb,
           geography_scope = $2::jsonb,
           display_name = $3,
           template_id = $4,
           template_version = $5,
           snapshot_id = $6,
           status = 'draft'
       where id = $7`,
      [
        JSON.stringify(blocks),
        JSON.stringify(geographyScope),
        incoming.display_name || master.display_name,
        incoming.scheme_id || incoming.id || master.template_id,
        incoming.template_version || master.template_version || 'v1',
        snapshotId,
        master.id,
      ],
    );

    for (const region of scopedRegions) {
      await ensureRegionalScheme(master, region);
    }

    await client.query('commit');
    console.log(`Imported final master template into ${master.id}`);
    console.log(`Blocks: ${blocks.length}`);
    console.log(`Scoped rows normalized: ${scopedRows}`);
    console.log(`Geography scope regions: ${geographyScope.length}`);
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
