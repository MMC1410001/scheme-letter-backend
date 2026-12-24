require('ts-node/register');
require('tsconfig-paths/register');

const fs = require('fs');
const { Client } = require('pg');
const { ResolverService } = require('../src/services/resolver.service');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://jyotipanda@localhost:5432/scheme_gen';
const MASTER_SCHEME_ID =
  process.env.MASTER_SCHEME_ID || 'a1541b3b-d880-4a6d-8809-1eb1fdd29884';
const MASTER_JSON =
  process.env.MASTER_JSON ||
  '/Users/jyotipanda/Downloads/master_scheme_final_v12.json';
const REGIONAL_OVERRIDES_JSON =
  process.env.REGIONAL_OVERRIDES_JSON ||
  '/Users/jyotipanda/Downloads/regional_overrides_final_v12.json';

const client = new Client({ connectionString: DATABASE_URL });
const resolver = new ResolverService();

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
  const byId = new Map(regions.map((region) => [region.id, region]));
  const byCode = new Map(regions.map((region) => [normalizeKey(region.code), region]));
  const byName = new Map(regions.map((region) => [normalizeKey(region.name), region]));

  return (rawScope) => {
    if (!rawScope || rawScope === 'ALL') return [];
    if (byId.has(rawScope)) return [byId.get(rawScope)];

    const normalized = normalizeKey(rawScope);
    const aliasTargets = aliasGroups[normalized];
    if (aliasTargets) {
      return aliasTargets.map((target) => {
        const found = byName.get(normalizeKey(target));
        if (!found) throw new Error(`Alias "${rawScope}" points to missing region "${target}"`);
        return found;
      });
    }

    const direct = byName.get(normalized) || byCode.get(normalized);
    if (!direct) throw new Error(`Could not resolve region scope "${rawScope}"`);
    return [direct];
  };
}

function unwrapFrontendSections(blocks) {
  return (blocks || []).map((block, index) => {
    const rawSection = block?.config?.frontendSection;
    if (rawSection) {
      const section = JSON.parse(JSON.stringify(rawSection));
      section.order = section.order ?? index;
      section.config = section.config || {};
      section.config.blocks = Array.isArray(section.config.blocks)
        ? section.config.blocks
        : [];
      return section;
    }

    if (block?.id && block?.type && block?.config) return block;
    return {
      id: block.blockId || block.id,
      type: 'note',
      title: block.title,
      order: 0,
      config: { prefix: '', content: block.title || '' },
    };
  });
}

function applyRegionalPlaceholders(sections, replacements) {
  const json = JSON.stringify(sections || []);
  return JSON.parse(
    json
      .replace(/\[REGION_NAME\]/g, replacements.regionName)
      .replace(/\[Region\]/g, replacements.regionName)
      .replace(/\[LETTER_NUMBER\]/g, replacements.letterNumber),
  );
}

function forEachFrontendTable(section, visitor) {
  const visitBlock = (block) => {
    if (!block?.config) return;
    if (block.type === 'table' && Array.isArray(block.config.rows)) {
      visitor(block, block.config);
    }
    for (const child of block.config.children || []) visitBlock(child);
  };
  for (const block of section?.config?.blocks || []) visitBlock(block);
}

function deriveScope(block, row, resolveRegions) {
  const rowScopes = Array.isArray(row?.scopeIds) ? row.scopeIds : [];
  if (rowScopes.length > 0 && !rowScopes.includes('ALL')) {
    const regionIds = Array.from(
      new Set(rowScopes.flatMap((scope) => resolveRegions(scope).map((region) => region.id))),
    );
    return {
      scopeType: regionIds.length === 1 ? 'REGION' : 'REGION_GROUP',
      scopeIds: regionIds,
    };
  }

  const blockScopes = Array.isArray(block?.applicableRegions)
    ? block.applicableRegions
    : ['ALL'];
  if (blockScopes.length > 0 && !blockScopes.includes('ALL')) {
    const regionIds = Array.from(
      new Set(blockScopes.flatMap((scope) => resolveRegions(scope).map((region) => region.id))),
    );
    return {
      scopeType: regionIds.length === 1 ? 'REGION' : 'REGION_GROUP',
      scopeIds: regionIds,
    };
  }

  return { scopeType: 'GLOBAL', scopeIds: ['ALL'] };
}

async function insertScopedData(item) {
  await client.query(
    `insert into scheme_scoped_data
      (master_scheme_id, regional_scheme_id, region_id, letter_template_id,
       scope_type, scope_ids, data_kind, source_type, block_id, component_id,
       row_id, col_id, cell_id, field_path, value, source_payload)
     values
      ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14,
       $15::jsonb, $16::jsonb)`,
    [
      item.masterSchemeId,
      item.regionalSchemeId || null,
      item.regionId || null,
      item.letterTemplateId || null,
      item.scopeType,
      JSON.stringify(item.scopeIds || []),
      item.dataKind,
      item.sourceType,
      item.blockId || null,
      item.componentId || null,
      item.rowId || null,
      item.colId || null,
      item.cellId || null,
      item.fieldPath || null,
      JSON.stringify(item.value ?? {}),
      JSON.stringify(item.sourcePayload ?? {}),
    ],
  );
}

async function seedMasterScopedData(master, regions, regionalByRegionId, resolveRegions, masterJson) {
  let inserted = 0;

  for (const [index, block] of (master.blocks || []).entries()) {
    const section = block?.config?.frontendSection;
    if (!section) continue;

    const sectionScope = deriveScope(block, null, resolveRegions);
    const sectionRegionId =
      sectionScope.scopeType === 'REGION' ? sectionScope.scopeIds[0] : null;
    const sectionRegionalScheme = sectionRegionId
      ? regionalByRegionId.get(sectionRegionId)
      : null;

    await insertScopedData({
      masterSchemeId: master.id,
      regionalSchemeId: sectionRegionalScheme?.id,
      regionId: sectionRegionId,
      letterTemplateId: master.template_id,
      scopeType: sectionScope.scopeType,
      scopeIds: sectionScope.scopeIds,
      dataKind: 'SECTION',
      sourceType: 'MASTER_BASE',
      blockId: block.blockId || section.id,
      componentId: section.id,
      value: {
        order: section.order ?? index,
        title: section.title || block.title,
        type: section.type,
      },
      sourcePayload: {
        sourceFile: MASTER_JSON,
        masterJsonId: masterJson?.id,
        applicableRegions: block.applicableRegions || ['ALL'],
      },
    });
    inserted += 1;

    forEachFrontendTable(section, async () => {});
    const tableRows = [];
    forEachFrontendTable(section, (tableBlock, tableConfig) => {
      for (const row of tableConfig.rows || []) {
        tableRows.push({ tableBlock, tableConfig, row });
      }
    });

    for (const { tableBlock, tableConfig, row } of tableRows) {
      const rowScope = deriveScope(block, row, resolveRegions);
      const regionId = rowScope.scopeType === 'REGION' ? rowScope.scopeIds[0] : null;
      const regionalScheme = regionId ? regionalByRegionId.get(regionId) : null;

      await insertScopedData({
        masterSchemeId: master.id,
        regionalSchemeId: regionalScheme?.id,
        regionId,
        letterTemplateId: master.template_id,
        scopeType: rowScope.scopeType,
        scopeIds: rowScope.scopeIds,
        dataKind: 'ROW',
        sourceType: 'MASTER_BASE',
        blockId: block.blockId || section.id,
        componentId: tableBlock.id,
        rowId: row.id,
        value: {
          sectionId: section.id,
          sectionTitle: section.title || block.title,
          tableId: tableBlock.id,
          tableTitle: tableConfig.title || null,
          row,
        },
        sourcePayload: {
          sourceFile: MASTER_JSON,
          masterJsonId: masterJson?.id,
        },
      });
      inserted += 1;
    }
  }

  return inserted;
}

async function seedRegionalScopedData(master, overrides, resolveRegions, regionalByRegionId) {
  let inserted = 0;
  let skipped = 0;

  for (const raw of overrides) {
    if (!raw || raw._comment || !raw.region_id || !raw.block_id || !raw.override_type) {
      skipped += 1;
      continue;
    }

    const regions = resolveRegions(raw.region_id);
    for (const region of regions) {
      const regionalScheme = regionalByRegionId.get(region.id);
      if (!regionalScheme) {
        throw new Error(`Missing regional scheme for ${region.name}`);
      }

      await insertScopedData({
        masterSchemeId: master.id,
        regionalSchemeId: regionalScheme.id,
        regionId: region.id,
        letterTemplateId: master.template_id,
        scopeType: 'REGION',
        scopeIds: [region.id],
        dataKind: raw.override_type,
        sourceType: 'REGIONAL_SOURCE_JSON',
        blockId: raw.block_id,
        componentId: raw.component_id || raw.new_component?.id || null,
        rowId: raw.row_id || null,
        colId: raw.col_id || raw.new_col?.id || null,
        cellId: raw.cell_id || raw.field || raw.component_id || null,
        fieldPath: raw.field_path || null,
        value:
          raw.curr_value ??
          raw.new_row ??
          raw.new_col ??
          raw.new_component ??
          raw.value ??
          null,
        sourcePayload: {
          sourceFile: REGIONAL_OVERRIDES_JSON,
          raw,
          resolvedRegion: {
            id: region.id,
            code: region.code,
            name: region.name,
          },
        },
      });
      inserted += 1;
    }
  }

  return { inserted, skipped };
}

async function materializeRegionalDocuments(master, regionalSchemes) {
  let materialized = 0;

  for (const regionalScheme of regionalSchemes) {
    const overridesResult = await client.query(
      `select *
       from regional_overrides
       where regional_scheme_id = $1
       order by updated_at asc`,
      [regionalScheme.id],
    );
    const overrides = overridesResult.rows;
    const resolvedBlocks = resolver.resolveDocument(
      master.blocks || [],
      overrides,
      regionalScheme.region_code,
      regionalScheme.region_id,
    );
    const visibleBlocks = (resolvedBlocks || []).filter(
      (block) => block.visible !== false,
    );
    const sections = applyRegionalPlaceholders(
      unwrapFrontendSections(visibleBlocks),
      {
        regionName: regionalScheme.region_name,
        letterNumber: regionalScheme.letter_number,
      },
    );
    const document = {
      masterSchemeId: master.id,
      regionalSchemeId: regionalScheme.id,
      regionId: regionalScheme.region_id,
      regionCode: regionalScheme.region_code,
      regionName: regionalScheme.region_name,
      letterNumber: regionalScheme.letter_number,
      templateId: master.template_id || null,
      sections,
    };

    await client.query(
      `insert into regional_scheme_documents
        (master_scheme_id, regional_scheme_id, region_id, letter_template_id,
         document, sections, blocks, source_payload)
       values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb)
       on conflict (regional_scheme_id)
       do update set
         master_scheme_id = excluded.master_scheme_id,
         region_id = excluded.region_id,
         letter_template_id = excluded.letter_template_id,
         document = excluded.document,
         sections = excluded.sections,
         blocks = excluded.blocks,
         source_payload = excluded.source_payload,
         updated_at = now()`,
      [
        master.id,
        regionalScheme.id,
        regionalScheme.region_id,
        master.template_id || null,
        JSON.stringify(document),
        JSON.stringify(sections),
        JSON.stringify(visibleBlocks),
        JSON.stringify({
          overrides,
          sourceFiles: {
            master: MASTER_JSON,
            regionalOverrides: REGIONAL_OVERRIDES_JSON,
          },
        }),
      ],
    );

    await client.query(
      `insert into regional_override_documents
        (master_scheme_id, regional_scheme_id, letter_template_id,
         overrides, resolved_blocks, resolved_sections)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)
       on conflict (regional_scheme_id)
       do update set
         master_scheme_id = excluded.master_scheme_id,
         letter_template_id = excluded.letter_template_id,
         overrides = excluded.overrides,
         resolved_blocks = excluded.resolved_blocks,
         resolved_sections = excluded.resolved_sections,
         updated_at = now()`,
      [
        master.id,
        regionalScheme.id,
        master.template_id || null,
        JSON.stringify(overrides),
        JSON.stringify(visibleBlocks),
        JSON.stringify(sections),
      ],
    );

    materialized += 1;
  }

  return materialized;
}

async function main() {
  const masterFile = JSON.parse(fs.readFileSync(MASTER_JSON, 'utf8'));
  const masterJson = Array.isArray(masterFile) ? masterFile[0] : masterFile;
  const regionalPayload = JSON.parse(fs.readFileSync(REGIONAL_OVERRIDES_JSON, 'utf8'));
  const sourceOverrides = regionalPayload.overrides || [];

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
    const regions = regionsResult.rows;
    const resolveRegions = buildRegionResolver(regions);

    const regionalResult = await client.query(
      `select
         rs.*,
         r.id as region_id,
         r.code as region_code,
         r.name as region_name
       from regional_schemes rs
       join regions r on r.id = rs.region_id
       where rs.master_scheme_id = $1
       order by r.name asc`,
      [master.id],
    );
    const regionalSchemes = regionalResult.rows;
    const regionalByRegionId = new Map(
      regionalSchemes.map((regionalScheme) => [
        regionalScheme.region_id,
        regionalScheme,
      ]),
    );

    await client.query('delete from scheme_scoped_data where master_scheme_id = $1', [
      master.id,
    ]);
    await client.query('delete from regional_scheme_documents where master_scheme_id = $1', [
      master.id,
    ]);
    await client.query('delete from regional_override_documents where master_scheme_id = $1', [
      master.id,
    ]);

    const masterScoped = await seedMasterScopedData(
      master,
      regions,
      regionalByRegionId,
      resolveRegions,
      masterJson,
    );
    const regionalScoped = await seedRegionalScopedData(
      master,
      sourceOverrides,
      resolveRegions,
      regionalByRegionId,
    );
    const materialized = await materializeRegionalDocuments(master, regionalSchemes);

    await client.query('commit');
    console.log(`Seeded hybrid scoped data for master ${master.id}`);
    console.log(`Master JSON source: ${MASTER_JSON}`);
    console.log(`Regional overrides source: ${REGIONAL_OVERRIDES_JSON}`);
    console.log(`Master scoped records: ${masterScoped}`);
    console.log(`Regional scoped records: ${regionalScoped.inserted}`);
    console.log(`Skipped regional source rows: ${regionalScoped.skipped}`);
    console.log(`Regional scheme documents: ${materialized}`);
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
