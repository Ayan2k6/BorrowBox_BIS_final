import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export function runtimeConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  if (production && (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN)) {
    throw new Error('Production requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; local disk storage is disabled.');
  }
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
  return {
    production, port,
    host: env.HOST || env.IP || (production ? '0.0.0.0' : '127.0.0.1'),
    databaseUrl: env.TURSO_DATABASE_URL,
    databaseAuthToken: env.TURSO_AUTH_TOKEN,
    databasePath: resolve(env.DATABASE_PATH || resolve(root, 'data/borrowbox.sqlite')),
    demo: !production,
  };
}
