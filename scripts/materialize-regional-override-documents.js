require('ts-node/register');
require('tsconfig-paths/register');

const { Client } = require('pg');
const { ResolverService } = require('../src/services/resolver.service');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://jyotipanda@localhost:5432/scheme_gen';
const MASTER_SCHEME_ID =
  process.env.MASTER_SCHEME_ID || 'a1541b3b-d880-4a6d-8809-1eb1fdd29884';

const client = new Client({ connectionString: DATABASE_URL });
const resolver = new ResolverService();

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

async function main() {
  await client.connect();
  try {
    await client.query('begin');

    const masterResult = await client.query(
      'select * from master_schemes where id = $1',
      [MASTER_SCHEME_ID],
    );
    if (masterResult.rowCount === 0) {
      throw new Error(`Master scheme ${MASTER_SCHEME_ID} not found`);
    }

    const master = masterResult.rows[0];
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
      [MASTER_SCHEME_ID],
    );

    let materialized = 0;
    for (const regionalScheme of regionalResult.rows) {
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
          JSON.stringify({ overrides }),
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

    await client.query('commit');
    console.log(`Materialized regional override documents for master ${MASTER_SCHEME_ID}`);
    console.log(`Regional documents: ${materialized}`);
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
