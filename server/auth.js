import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const lifetime = 7 * 24 * 60 * 60 * 1000;
const digest = value => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64);
  return `${salt}:${key.toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const actual = await deriveKey(password, salt, 64);
  const expected = Buffer.from(key, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function publicUser(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, bio: user.bio, role: user.role };
}

function cookieToken(req) {
  return (req.headers.cookie || '').split(';').map(value => value.trim())
    .find(value => value.startsWith('borrowbox_session='))?.slice('borrowbox_session='.length);
}

export async function currentUser(db, req) {
  const token = cookieToken(req);
  if (!token) return null;
  return (await db.prepare(`SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).get(digest(token), Date.now())) || null;
}

export async function startSession(db, res, userId) {
  const token = randomBytes(32).toString('hex');
  (await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now()));
  (await db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(digest(token), userId, Date.now() + lifetime));
  res.setHeader('Set-Cookie', `borrowbox_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${lifetime / 1000}${process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

export async function endSession(db, req, res) {
  const token = cookieToken(req);
  if (token) (await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token)));
  res.setHeader('Set-Cookie', `borrowbox_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}
