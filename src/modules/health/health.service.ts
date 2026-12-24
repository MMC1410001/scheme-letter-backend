import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Knex } from 'knex';
import { KNEX_CONNECTION } from '../../database/database.provider';

type DbHealth = {
  ok: boolean;
  databaseUrlConfigured: boolean;
  database?: string;
  user?: string;
  host?: string;
  port?: number;
  now?: string;
  error?: string;
};

@Injectable()
export class HealthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HealthService.name);

  constructor(@Inject(KNEX_CONNECTION) private readonly knex: Knex) {}

  async onApplicationBootstrap() {
    const health = await this.checkDb();

    if (health.ok) {
      this.logger.log(
        `Database connected: ${health.database} as ${health.user} on ${health.host}:${health.port}`,
      );
      return;
    }

    this.logger.error(`Database connection failed: ${health.error || 'unknown error'}`);
  }

  async checkDb(): Promise<DbHealth> {
    try {
      const result = await this.knex.raw(`
        select
          current_database() as database,
          current_user as "user",
          inet_server_addr()::text as host,
          inet_server_port() as port,
          now()::text as now
      `);
      const row = result.rows?.[0] || {};

      return {
        ok: true,
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
        database: row.database,
        user: row.user,
        host: row.host || 'local socket',
        port: row.port,
        now: row.now,
      };
    } catch (error) {
      return {
        ok: false,
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
