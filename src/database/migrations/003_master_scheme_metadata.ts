import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('master_schemes', (table) => {
    table.text('display_name');
    table.text('template_id');
    table.jsonb('geography_scope').notNullable().defaultTo('[]');
    table.boolean('active').notNullable().defaultTo(true);
  });

  await knex('master_schemes')
    .whereNull('display_name')
    .update({ display_name: knex.ref('letter_number') });

  await knex.schema.raw(`
    CREATE INDEX IF NOT EXISTS idx_ms_template ON master_schemes(template_id);
    CREATE INDEX IF NOT EXISTS idx_ms_active ON master_schemes(active);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_ms_template;
    DROP INDEX IF EXISTS idx_ms_active;
  `);

  await knex.schema.alterTable('master_schemes', (table) => {
    table.dropColumn('display_name');
    table.dropColumn('template_id');
    table.dropColumn('geography_scope');
    table.dropColumn('active');
  });
}
