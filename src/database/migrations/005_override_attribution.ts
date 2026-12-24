import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('regional_overrides', (table) => {
    table.text('changed_by').notNullable().defaultTo('maker');
    table.timestamp('changed_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('regional_overrides', (table) => {
    table.dropColumn('changed_by');
    table.dropColumn('changed_at');
  });
}
