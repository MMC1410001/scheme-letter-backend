const fs = require('fs');
const { Client } = require('pg');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://jyotipanda@localhost:5432/scheme_gen';
const INPUT_JSON =
  process.env.REGIONAL_OVERRIDES_JSON ||
  '/Users/jyotipanda/Downloads/regional_overrides_final_v12.json';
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

const aliasGroups = {
  'tamil nadu ns': ['Tamil Nadu - North & South (Ex Chennai Depots)'],
  'tamil nadu chennai': ['All Chennai Depots'],
  gujarat: ['Gujarat North', 'Gujarat South'],
  'west bengal ex kolkata': ['West Bengal (Ex Kolkata)'],
  'punjab cpz': ['Punjab CPZ'],
  'j k and hp': ['J&K & HP'],
};

function buildRegionResolver(regions) {
  const byName = new Map(regions.map((region) => [normalizeKey(region.name), region]));
  const byCode = new Map(regions.map((region) => [normalizeKey(region.code), region]));

  return (rawName) => {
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
    if (!direct) throw new Error(`Could not resolve override region "${rawName}"`);
    return [direct];
  };
}

function normalizeScopeIds(value, resolveRegions) {
  if (!value || typeof value !== 'object') return value;
  const copy = JSON.parse(JSON.stringify(value));
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (Array.isArray(node.scopeIds)) {
      node.scopeIds = Array.from(
        new Set(
          node.scopeIds.flatMap((scope) =>
            scope === 'ALL' ? ['ALL'] : resolveRegions(scope).map((r) => r.id),
          ),
        ),
      );
    }
    Object.values(node).forEach(walk);
  };
  walk(copy);
  return copy;
}

function toStoredOverride(raw, resolveRegions) {
  if (!raw || raw._comment || !raw.region_id || !raw.block_id || !raw.override_type) {
    return null;
  }

  const base = {
    override_type: raw.override_type,
    block_id: raw.block_id,
    row_id: raw.row_id || null,
    col_id: raw.col_id || raw.new_col?.id || null,
    cell_id: raw.cell_id || raw.field || null,
    prev_value: raw.prev_value ?? null,
    curr_value: raw.curr_value ?? null,
  };

  switch (raw.override_type) {
    case 'ROW_ADDED':
      base.curr_value = normalizeScopeIds(raw.new_row, resolveRegions);
      break;
    case 'ROW_REMOVED':
      base.curr_value = null;
      break;
    case 'CELL_REMOVED':
      base.curr_value = null;
      break;
    case 'BLOCK_HIDDEN':
      base.curr_value = { visible: false, description: raw.description || null };
      break;
    case 'COLUMN_ADDED':
      base.col_id = raw.new_col?.id || raw.col_id || null;
      base.curr_value = {
        column: raw.new_col,
        value: raw.value ?? '',
      };
      break;
    case 'COMPONENT_CHANGED':
      base.row_id = null;
      base.cell_id = raw.component_id || null;
      base.prev_value = {
        componentId: raw.component_id,
        fieldPath: raw.field_path,
        value: raw.prev_value ?? null,
      };
      base.curr_value = {
        componentId: raw.component_id,
        fieldPath: raw.field_path,
        value: raw.curr_value ?? null,
      };
      break;
    case 'COMPONENT_ADDED':
      base.row_id = null;
      base.cell_id = raw.component_id || raw.new_component?.id || null;
      base.curr_value = {
        componentId: raw.component_id || raw.new_component?.id,
        insertAfterComponentId: raw.insert_after_component_id || null,
        component: raw.new_component,
      };
      break;
  }

  return base;
}

async function ensureLetterTemplate(master) {
  const templateId = master.template_id || master.id;
  const existing = await client.query(
    'select id from letter_templates where id = $1',
    [templateId],
  );
  if (existing.rowCount > 0) return templateId;

  const sections = (master.blocks || [])
    .map((block) => block?.config?.frontendSection)
    .filter(Boolean);

  await client.query(
    `insert into letter_templates (id, name, description, sections, created_by)
     values ($1, $2, $3, $4::jsonb, $5)`,
    [
      templateId,
      master.display_name || templateId,
      'Imported final master template for regional overrides',
      JSON.stringify(sections),
      'import',
    ],
  );
  return templateId;
}

async function main() {
  const payload = JSON.parse(fs.readFileSync(INPUT_JSON, 'utf8'));
  const overrides = payload.overrides || [];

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
    const letterTemplateId = await ensureLetterTemplate(master);

    const regionsResult = await client.query(
      "select id, code, name from regions where level = 'region'",
    );
    const resolveRegions = buildRegionResolver(regionsResult.rows);

    const regionalResult = await client.query(
      `select rs.id, rs.region_id, r.name, r.code
       from regional_schemes rs
       join regions r on r.id = rs.region_id
       where rs.master_scheme_id = $1`,
      [master.id],
    );
    const regionalByRegionId = new Map(
      regionalResult.rows.map((row) => [row.region_id, row]),
    );

    await client.query(
      `delete from regional_overrides
       where regional_scheme_id in (
         select id from regional_schemes where master_scheme_id = $1
       )`,
      [master.id],
    );
    await client.query(
      'delete from regional_override_documents where master_scheme_id = $1',
      [master.id],
    );
    await client.query(
      'delete from regional_scheme_documents where master_scheme_id = $1',
      [master.id],
    );
    await client.query(
      'delete from scheme_scoped_data where master_scheme_id = $1',
      [master.id],
    );

    let inserted = 0;
    let skipped = 0;
    const byType = new Map();

    for (const raw of overrides) {
      const stored = toStoredOverride(raw, resolveRegions);
      if (!stored) {
        skipped += 1;
        continue;
      }

      const regions = resolveRegions(raw.region_id);
      for (const region of regions) {
        const regionalScheme = regionalByRegionId.get(region.id);
        if (!regionalScheme) {
          throw new Error(`Missing regional scheme for ${region.name}`);
        }

        await client.query(
          `insert into regional_overrides
            (regional_scheme_id, override_type, block_id, row_id, col_id, cell_id,
             prev_value, curr_value, change_source, changed_by, changed_at,
             letter_template_id)
           values
            ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, 'regional',
             'import', now(), $9)
           on conflict do nothing`,
          [
            regionalScheme.id,
            stored.override_type,
            stored.block_id,
            stored.row_id,
            stored.col_id,
            stored.cell_id,
            JSON.stringify(stored.prev_value),
            JSON.stringify(stored.curr_value),
            letterTemplateId,
          ],
        );
        inserted += 1;
        byType.set(stored.override_type, (byType.get(stored.override_type) || 0) + 1);
      }
    }

    await client.query('commit');
    console.log(`Imported regional overrides for master ${master.id}`);
    console.log(`Letter template id: ${letterTemplateId}`);
    console.log(`Input overrides: ${overrides.length}`);
    console.log(`Inserted rows: ${inserted}`);
    console.log(`Skipped comments/invalid rows: ${skipped}`);
    console.log(`By type: ${JSON.stringify(Object.fromEntries(byType), null, 2)}`);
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
