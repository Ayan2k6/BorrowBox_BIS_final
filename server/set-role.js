// Trusted local maintenance command. There is deliberately no public role API.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';

const [email, role] = process.argv.slice(2);
if (!email || !['member', 'admin'].includes(role)) {
  console.error('Usage: node server/set-role.js <email> <member|admin>');
  process.exit(1);
}
const db = openDatabase(resolve(fileURLToPath(new URL('../', import.meta.url)), 'data/borrowbox.sqlite'));
try {
  const account = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
  if (!account) throw new Error('Account not found. Start the app or register the account first.');
  if (account.role === 'admin' && role === 'member' && db.prepare("SELECT count(*) AS count FROM users WHERE role = 'admin'").get().count === 1) {
    throw new Error('Cannot remove the last administrator. Promote another account first.');
  }
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, account.id);
  console.log(`Updated ${email}: ${role}`);
} finally { db.close(); }
