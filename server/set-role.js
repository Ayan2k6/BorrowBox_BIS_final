// Trusted local maintenance command. There is deliberately no public role API.
import { openDatabase } from './db.js';
import { runtimeConfig } from './config.js';

const [email, role] = process.argv.slice(2);
if (!email || !['member', 'admin'].includes(role)) {
  console.error('Usage: node server/set-role.js <email> <member|admin>');
  process.exit(1);
}
const config = runtimeConfig();
const db = await openDatabase(config.databasePath, { url: config.databaseUrl, authToken: config.databaseAuthToken });
try {
  const account = (await db.prepare('SELECT id, role FROM users WHERE email = ?').get(email));
  if (!account) throw new Error('Account not found. Start the app or register the account first.');
  if (account.role === 'admin' && role === 'member' && (await db.prepare("SELECT count(*) AS count FROM users WHERE role = 'admin'").get()).count === 1) {
    throw new Error('Cannot remove the last administrator. Promote another account first.');
  }
  (await db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, account.id));
  console.log(`Updated ${email}: ${role}`);
} finally { (await db.close()); }
