import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  const hasMaster = await knex.schema.hasColumn('delta_logs', 'master_scheme_id');
  if (!hasMaster) {
    await knex.schema.alterTable('delta_logs', (table) => {
      table.uuid('master_scheme_id').nullable().references('id').inTable('master_schemes');
    });
  }

  const hasRegional = await knex.schema.hasColumn('delta_logs', 'regional_scheme_id');
  if (!hasRegional) {
    await knex.schema.alterTable('delta_logs', (table) => {
      table.uuid('regional_scheme_id').nullable().references('id').inTable('regional_schemes');
    });
  }

  const hasSource = await knex.schema.hasColumn('delta_logs', 'source');
  if (!hasSource) {
    await knex.schema.alterTable('delta_logs', (table) => {
      table.text('source').notNullable().defaultTo('engine');
    });
  }

  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_dl_master_scheme ON delta_logs(master_scheme_id)');
  await knex.schema.raw('CREATE INDEX IF NOT EXISTS idx_dl_regional_scheme ON delta_logs(regional_scheme_id)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw('DROP INDEX IF EXISTS idx_dl_regional_scheme');
  await knex.schema.raw('DROP INDEX IF EXISTS idx_dl_master_scheme');

  await knex.schema.alterTable('delta_logs', (table) => {
    table.dropColumn('source');
    table.dropColumn('regional_scheme_id');
    table.dropColumn('master_scheme_id');
  });
}
