import Knex from 'knex';

export const KNEX_CONNECTION = 'KNEX_CONNECTION';

export const databaseProviders = [
  {
    provide: KNEX_CONNECTION,
    useFactory: () =>
      Knex({
        client: 'pg',
        connection: {
          host: process.env.DB_HOST,
          port: parseInt(process.env.DB_PORT as string, 10),
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_NAME,
        },
        pool: {
          min: 2,
          max: 20,
          acquireTimeoutMillis: 30000,
          createTimeoutMillis: 30000,
          destroyTimeoutMillis: 5000,
          idleTimeoutMillis: 600000,
          reapIntervalMillis: 1000,
          propagateCreateError: false,
        },
      }),
  },
];
