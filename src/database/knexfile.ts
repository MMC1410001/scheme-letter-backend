import type { Knex } from 'knex';
import * as path from 'node:path';

try {
  require('dotenv').config({ path: require('node:path').join(__dirname, '../../.env') });
} catch {
  // dotenv not available in all environments
}

const config: Knex.Config = {
  client: 'pg',
  connection: process.env.DATABASE_URL ?? {
    host:     process.env.DB_HOST,
    port:     Number.parseInt(process.env.DB_PORT as string, 10),
    user:     process.env.DB_USER,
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
  migrations: {
    directory: path.join(__dirname, 'migrations'),
    loadExtensions: ['.ts', '.js'],
  },
  seeds: {
    directory: path.join(__dirname, 'seeds'),
    loadExtensions: ['.ts', '.js'],
  },
};

export default config;
module.exports = config;
