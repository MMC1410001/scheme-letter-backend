import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('regions', (table) => {
    table.text('created_by').notNullable().defaultTo('system');
    table.text('updated_by').nullable();
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  // Attach the existing set_updated_at trigger to regions
  await knex.schema.raw(`
    CREATE TRIGGER trg_regions_updated BEFORE UPDATE ON regions
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`DROP TRIGGER IF EXISTS trg_regions_updated ON regions;`);

  await knex.schema.alterTable('regions', (table) => {
    table.dropColumn('created_by');
    table.dropColumn('updated_by');
    table.dropColumn('updated_at');
  });
}
