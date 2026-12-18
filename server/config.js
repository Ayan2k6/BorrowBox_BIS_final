import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const renamedDatabase = resolve(root, 'data/ortaq-sore.sqlite');
const existingDatabase = resolve(root, 'data/borrowbox.sqlite');

function donationConfig(env) {
  const link = env.DONATION_URL?.trim();
  const recipient = env.DONATION_RECIPIENT?.trim();
  if (!link || !recipient || !URL.canParse(link)) return null;
  const url = new URL(link);
  if (url.protocol !== 'https:' || url.username || url.password) return null;

  const goal = Number(env.DONATION_GOAL_KZT);
  return {
    url: url.href,
    recipient,
    goalKzt: Number.isSafeInteger(goal) && goal > 0 ? goal : null,
  };
}

export function runtimeConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  if (production && (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN)) {
    throw new Error('Production requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; local disk storage is disabled.');
  }
  const oldLinkTarget = env.LEGACY_REDIRECT_ORIGIN?.trim();
  const legacyRedirectOrigin = oldLinkTarget && URL.canParse(oldLinkTarget) ? new URL(oldLinkTarget) : null;
  if (legacyRedirectOrigin && (legacyRedirectOrigin.protocol !== 'https:' || legacyRedirectOrigin.href !== legacyRedirectOrigin.origin + '/')) {
    throw new Error('LEGACY_REDIRECT_ORIGIN must be an HTTPS origin.');
  }
  if (oldLinkTarget && !legacyRedirectOrigin) throw new Error('LEGACY_REDIRECT_ORIGIN must be an HTTPS origin.');
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
  const databasePath = existsSync(existingDatabase) && !existsSync(renamedDatabase) ? existingDatabase : renamedDatabase;
  return {
    production, port,
    host: env.HOST || env.IP || (production ? '0.0.0.0' : '127.0.0.1'),
    databaseUrl: env.TURSO_DATABASE_URL,
    databaseAuthToken: env.TURSO_AUTH_TOKEN,
    databasePath: resolve(env.DATABASE_PATH || databasePath),
    legacyRedirectOrigin: legacyRedirectOrigin?.origin,
    demo: !production,
    donation: donationConfig(env),
    campusAdministratorId: env.KBTU_ADMIN_ACCOUNT_ID,
    campusAdministratorEmail: env.KBTU_ADMIN_EMAIL,
    campusAdministratorPreviousEmail: env.KBTU_ADMIN_PREVIOUS_EMAIL,
  };
}
