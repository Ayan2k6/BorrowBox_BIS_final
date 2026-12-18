import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, seedDatabase } from './db.js';
import { hashPassword, checkPassword, currentUser, publicUser, startSession, endSession } from './auth.js';
import { HttpError, readJson, sendJson, text, positiveId, parsePhoto } from './http.js';
import { lendingRoutes } from './lending.js';
import { wishlistRoutes } from './wishlist.js';
import { listingReviews, prepareCampusCatalog, reservedCampusName } from './listings.js';
import { stockColumns, stockFormat } from './inventory.js';
import { translateDraft, translationInput } from './translations.js';
import { catalogDescription, catalogLabel, catalogTitle, languages } from '../public/js/catalog-translations.js';

const publicRoot = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const columns = `i.*, CASE WHEN pbl.channel = 'campus' THEN 'KBTU' ELSE u.name END AS owner_name, c.slug AS category_slug,
  COALESCE(pbl.channel, 'student') AS channel, COALESCE(pbl.status, 'approved') AS publication_status, COALESCE(pbl.reason, '') AS publication_reason,
  c.name_en AS category_en, c.name_ru AS category_ru,
  l.name_en AS location_en, l.name_ru AS location_ru, ${stockColumns},
  p.id AS photo_id, EXISTS(SELECT 1 FROM favorites f WHERE f.item_id = i.id AND f.user_id = ?) AS saved`;
const joins = `FROM items i JOIN users u ON u.id = i.owner_id
  JOIN categories c ON c.id = i.category_id JOIN locations l ON l.id = i.location_id
  LEFT JOIN item_photos p ON p.item_id = i.id LEFT JOIN listing_publication pbl ON pbl.item_id = i.id
  LEFT JOIN campus_stock cs ON cs.item_id = i.id`;
const conditions = ['like_new', 'good', 'used'];

function presentItem(row) {
  return { ...row, condition: row.stock_condition ?? row.condition, active: Boolean(row.active), saved: Boolean(row.saved),
    photo_url: row.photo_id ? `/media/${row.photo_id}` : null };
}

function signedIn(user) {
  if (!user) throw new HttpError(401, 'sign_in_required');
  return user;
}

async function ownedItem(db, id, user) {
  signedIn(user);
  const item = (await db.prepare('SELECT * FROM items WHERE id = ?').get(id));
  if (!item) throw new HttpError(404, 'item_not_found');
  if (item.owner_id !== user.id) throw new HttpError(403, 'not_your_item');
  return item;
}

async function itemInput(db, body, existing = null) {
  const result = {
    title: text(body.title, 3, 90), description: text(body.description, 15, 1500),
    category_id: positiveId(body.category_id), location_id: positiveId(body.location_id),
    condition: body.condition, max_days: positiveId(body.max_days),
  };
  if (!conditions.includes(result.condition) || result.max_days > 30
    || !(await db.prepare('SELECT id FROM categories WHERE id = ?').get(result.category_id))
    || !(await db.prepare('SELECT id FROM locations WHERE id = ?').get(result.location_id))) {
    throw new HttpError(400, 'invalid_fields');
  }
  if (body.active !== undefined && typeof body.active !== 'boolean') throw new HttpError(400, 'invalid_fields');
  result.translations_json = translationInput(body.translations, result, existing);
  return result;
}

function credentials(body) {
  const email = text(body.email, 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'invalid_email');
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    throw new HttpError(400, 'password_length');
  }
  return { email, password: body.password };
}

export async function createApp({ databasePath = ':memory:', databaseUrl, databaseAuthToken, fetchImpl, seed = true, demo = process.env.NODE_ENV !== 'production', production = false, donation = null, campusAdministratorId, campusAdministratorEmail, campusAdministratorPreviousEmail } = {}) {
  if (production && !databaseUrl) throw new Error('Public hosting requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
  const db = await openDatabase(databasePath, { url: databaseUrl, authToken: databaseAuthToken, fetchImpl });
  if (seed) await seedDatabase(db, hashPassword, { demo });
  if (!demo) {
    const fixture = await db.prepare("SELECT id FROM users WHERE email IN ('ayan@borrowbox.test', 'insar@borrowbox.test', 'member@borrowbox.test')").get();
    if (fixture) {
      await db.close();
      throw new Error('Public mode requires a database without local demo accounts.');
    }
  }
  try { await prepareCampusCatalog(db, campusAdministratorId, campusAdministratorEmail, campusAdministratorPreviousEmail); }
  catch (error) { await db.close(); throw error; }
  const attempts = new Map();
  const translationBudget = { day: '', chars: 0 };
  const userTranslationBudget = new Map();
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const geminiModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const dummyHash = await hashPassword(randomUUID());
  const getItem = async (id, userId = 0) => {
    const row = (await db.prepare(`SELECT ${columns} ${joins} WHERE i.id = ?`).get(userId, id));
    return row ? presentItem(row) : null;
  };

  function limitLogin(req) {
    const key = req.socket.remoteAddress;
    const now = Date.now();
    for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    const entry = attempts.get(key) || { count: 0, until: now + 600_000 };
    entry.count += 1;
    attempts.set(key, entry);
    if (entry.count > 20) throw new HttpError(429, 'too_many_attempts');
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const method = req.method;
      if (path === '/healthz' && method === 'GET') {
        await db.prepare('SELECT 1 AS ok').get();
        return sendJson(res, 200, { ok: true });
      }
      // Same-origin JSON requests keep cookie-authenticated mutations out of other sites.
      if (!['GET', 'HEAD'].includes(method)) {
        if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'invalid_origin');
        if (req.headers.origin) {
          const origin = new URL(req.headers.origin);
          if (origin.host !== req.headers.host) throw new HttpError(403, 'invalid_origin');
        }
        if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'json_required');
      }
      const user = (await currentUser(db, req));
      if (path === '/api/translate-item' && method === 'POST') {
        signedIn(user);
        const draft = await readJson(req);
        if (draft.consent !== true) throw new HttpError(400, 'translation_consent');
        // Bound anonymous-signup abuse and keep free service usage predictable.
        const day = new Date().toISOString().slice(0, 10);
        for (const [id, entry] of userTranslationBudget) if (entry.day !== day) userTranslationBudget.delete(id);
        const entry = userTranslationBudget.get(user.id) || { day, count: 0 };
        if (entry.count >= (user.role === 'admin' ? 40 : 5)) throw new HttpError(429, 'translation_limit');
        entry.count++;
        userTranslationBudget.set(user.id, entry);
        const translations = await translateDraft(draft, { budget: translationBudget, geminiKey, geminiModel });
        return sendJson(res, 200, { translations });
      }
      if (await listingReviews({ db, req, res, path, method, user, signedIn, getItem })) return;
      if (await lendingRoutes({ db, req, res, path, method, user, signedIn, itemInput, getItem })) return;
      if (await wishlistRoutes({ db, req, res, path, method, user, signedIn })) return;

      if (path === '/api/me' && method === 'GET') return sendJson(res, 200, { user: publicUser(user) });
      if (path === '/api/meta' && method === 'GET') {
        return sendJson(res, 200, {
          categories: (await db.prepare('SELECT * FROM categories ORDER BY id').all()),
          locations: (await db.prepare('SELECT * FROM locations ORDER BY id').all()), conditions: ['new', ...conditions],
          features: { catalog: true, bookings: true, admin: true, demo_accounts: demo },
          donation,
        });
      }
      if (path === '/api/auth/register' && method === 'POST') {
        limitLogin(req);
        const body = await readJson(req);
        const { email, password } = credentials(body);
        const name = text(body.name, 2, 70);
        if (reservedCampusName(name)) throw new HttpError(400, 'reserved_campus_name');
        const passwordHash = await hashPassword(password);
        let id;
        try { id = Number((await db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, passwordHash)).lastInsertRowid); }
        catch (error) {
          if (error.code?.includes('SQLITE_CONSTRAINT') || error.message.includes('UNIQUE')) throw new HttpError(409, 'email_taken');
          throw error;
        }
        (await startSession(db, res, id));
        return sendJson(res, 201, { user: publicUser((await db.prepare('SELECT * FROM users WHERE id = ?').get(id))) });
      }
      if (path === '/api/auth/login' && method === 'POST') {
        limitLogin(req);
        const { email, password } = credentials(await readJson(req));
        const account = (await db.prepare('SELECT * FROM users WHERE email = ?').get(email));
        const correct = await checkPassword(password, account?.password_hash || dummyHash);
        if (!account || !correct) throw new HttpError(401, 'wrong_credentials');
        (await startSession(db, res, account.id));
        return sendJson(res, 200, { user: publicUser(account) });
      }
      if (path === '/api/auth/logout' && method === 'POST') {
        (await endSession(db, req, res));
        return sendJson(res, 200, { ok: true });
      }
      if (path === '/api/me' && method === 'PATCH') {
        signedIn(user);
        const body = await readJson(req);
        const name = user.role === 'admin' && reservedCampusName(user.name) ? user.name : text(body.name, 2, 70);
        if (name !== user.name && reservedCampusName(name)) throw new HttpError(400, 'reserved_campus_name');
        const bio = text(body.bio ?? '', 0, 240);
        (await db.prepare('UPDATE users SET name = ?, bio = ? WHERE id = ?').run(name, bio, user.id));
        return sendJson(res, 200, { user: publicUser((await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id))) });
      }
      if (path === '/api/search' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 100).toLowerCase();
        // JS lowercasing also handles Cyrillic, unlike SQLite's default LOWER().
        const matches = row => languages.some(language => catalogLabel(row, language).toLowerCase().includes(q));
        return sendJson(res, 200, {
          categories: q ? (await db.prepare('SELECT * FROM categories').all()).filter(matches) : [],
          locations: q ? (await db.prepare('SELECT * FROM locations').all()).filter(matches) : [],
        });
      }
      if (['/api/items', '/api/my/items', '/api/favorites'].includes(path) && method === 'GET') {
        if (path !== '/api/items') signedIn(user);
        let where = path === '/api/my/items' ? 'i.owner_id = ?' : 'i.active = 1';
        const params = path === '/api/my/items' ? [user.id] : [];
        const channel = url.searchParams.get('channel');
        if (channel) {
          if (!['campus', 'student'].includes(channel)) throw new HttpError(400, 'invalid_fields');
          where += " AND COALESCE(pbl.channel, 'student') = ?";
          params.push(channel);
        }
        if (path === '/api/favorites') {
          where += ' AND EXISTS (SELECT 1 FROM favorites f WHERE f.item_id = i.id AND f.user_id = ?)';
          params.push(user.id);
        }
        for (const [query, column] of [['category', 'category_id'], ['location', 'location_id']]) {
          if (url.searchParams.get(query)) { where += ` AND i.${column} = ?`; params.push(positiveId(url.searchParams.get(query))); }
        }
        const format = url.searchParams.get('format');
        if (format) {
          if (!['loan', 'on_site', 'giveaway'].includes(format)) throw new HttpError(400, 'invalid_fields');
          where += ` AND ${stockFormat('cs')} = ?`; params.push(format);
        }
        if (url.searchParams.get('condition')) {
          if (!['new', ...conditions].includes(url.searchParams.get('condition'))) throw new HttpError(400, 'invalid_fields');
          where += ' AND COALESCE(cs.condition, i.condition) = ?'; params.push(url.searchParams.get('condition'));
        }
        let rows = (await db.prepare(`SELECT ${columns} ${joins} WHERE ${where} ORDER BY i.id DESC`).all(user?.id || 0, ...params));
        const q = (url.searchParams.get('q') || '').trim().slice(0, 100).toLowerCase();
        if (q) rows = rows.filter(row => [row.title, row.description, ...languages.flatMap(language => [
          catalogTitle(row, language), catalogDescription(row, language),
          catalogLabel(row, language, 'category'), catalogLabel(row, language, 'location'),
        ])].some(value => value.toLowerCase().includes(q)));
        if (url.searchParams.get('sort') === 'title') {
          const language = url.searchParams.get('lang');
          if (languages.includes(language)) {
            const collator = new Intl.Collator(language);
            rows.sort((a, b) => collator.compare(catalogTitle(a, language), catalogTitle(b, language)));
          } else rows.sort((a, b) => a.title.localeCompare(b.title));
        }
        const total = rows.length;
        const page = Math.max(1, Math.min(10000, Math.trunc(Number(url.searchParams.get('page'))) || 1));
        return sendJson(res, 200, { items: rows.slice((page - 1) * 8, page * 8).map(presentItem), total, page, page_size: 8 });
      }
      if (path === '/api/items' && method === 'POST') {
        signedIn(user);
        const body = await readJson(req);
        const input = (await itemInput(db, body));
        const photo = parsePhoto(body.imageData);
        const id = await db.transaction(async () => {
          const id = Number((await db.prepare(`INSERT INTO items (owner_id, category_id, location_id, title, description, translations_json, condition, max_days, active)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(user.id, input.category_id, input.location_id, input.title, input.description, input.translations_json, input.condition, input.max_days)).lastInsertRowid);
          await db.prepare("INSERT INTO listing_publication (item_id, channel, status) VALUES (?, 'student', 'pending')").run(id);
          if (photo) (await db.prepare('INSERT INTO item_photos (item_id, mime_type, bytes) VALUES (?, ?, ?)').run(id, photo.mime, photo.bytes));
          return id;
        });
        return sendJson(res, 201, { item: (await getItem(id, user.id)) });
      }
      const itemRoute = /^\/api\/items\/(\d+)$/.exec(path);
      if (itemRoute) {
        const id = positiveId(itemRoute[1]);
        if (method === 'GET') {
          const item = (await getItem(id, user?.id));
          if (!item || (!item.active && item.owner_id !== user?.id && user?.role !== 'admin')) throw new HttpError(404, 'item_not_found');
          return sendJson(res, 200, { item });
        }
        if (method === 'PATCH') {
          const body = await readJson(req);
          const photo = body.imageData === undefined ? undefined : parsePhoto(body.imageData);
          await db.transaction(async () => {
            const existing = await ownedItem(db, id, user);
            const publication = await db.prepare('SELECT channel, status FROM listing_publication WHERE item_id = ?').get(id);
            if (publication?.channel === 'campus') throw new HttpError(403, 'admin_required');
            const input = await itemInput(db, { ...existing, ...body, active: body.active }, existing);
            const changed = photo !== undefined || Object.keys(input).some(field => input[field] !== existing[field]);
            const needsReview = changed || (publication?.status === 'rejected' && body.active === true);
            if (!needsReview && publication?.status === 'pending' && body.active === true) throw new HttpError(409, 'listing_needs_review');
            const active = needsReview ? 0 : body.active === undefined ? existing.active : Number(body.active);
            if (needsReview) await db.prepare("INSERT INTO listing_publication (item_id, channel, status) VALUES (?, 'student', 'pending') ON CONFLICT(item_id) DO UPDATE SET status = 'pending', reason = '', revision = revision + 1").run(id);
            (await db.prepare(`UPDATE items SET title = ?, description = ?, translations_json = ?, category_id = ?, location_id = ?, condition = ?, max_days = ?,
              active = ?, updated_at = datetime('now') WHERE id = ?`).run(input.title, input.description, input.translations_json, input.category_id, input.location_id, input.condition, input.max_days, active, id));
            if (photo !== undefined) {
              (await db.prepare('DELETE FROM item_photos WHERE item_id = ?').run(id));
              if (photo) (await db.prepare('INSERT INTO item_photos (item_id, mime_type, bytes) VALUES (?, ?, ?)').run(id, photo.mime, photo.bytes));
            }
          });
          return sendJson(res, 200, { item: (await getItem(id, user.id)) });
        }
      }
      const favoriteRoute = /^\/api\/favorites\/(\d+)$/.exec(path);
      if (favoriteRoute && ['PUT', 'DELETE'].includes(method)) {
        signedIn(user);
        const id = positiveId(favoriteRoute[1]);
        const item = (await getItem(id, user.id));
        if (!item || !item.active) throw new HttpError(404, 'item_not_found');
        if (method === 'PUT') (await db.prepare('INSERT OR IGNORE INTO favorites (user_id, item_id) VALUES (?, ?)').run(user.id, id));
        else (await db.prepare('DELETE FROM favorites WHERE user_id = ? AND item_id = ?').run(user.id, id));
        return sendJson(res, 200, { saved: method === 'PUT' });
      }
      const mediaRoute = /^\/media\/(\d+)$/.exec(path);
      if (mediaRoute && method === 'GET') {
        const photo = (await db.prepare(`SELECT p.* FROM item_photos p JOIN items i ON i.id = p.item_id
          WHERE p.id = ? AND (i.active = 1 OR i.owner_id = ? OR ? = 'admin')`).get(positiveId(mediaRoute[1]), user?.id || 0, user?.role || ''));
        if (!photo) throw new HttpError(404, 'item_not_found');
        res.writeHead(200, { 'Content-Type': photo.mime_type, 'Cache-Control': 'private, no-store' });
        return res.end(photo.bytes);
      }
      if (path.startsWith('/api/') || path.startsWith('/media/')) throw new HttpError(404, 'not_found');
      if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method_not_allowed');
      let decoded;
      try { decoded = decodeURIComponent(path); } catch { throw new HttpError(400, 'invalid_fields'); }
      const filename = resolve(publicRoot, '.' + (decoded === '/' ? '/index.html' : decoded));
      if (!filename.startsWith(publicRoot + sep)) throw new HttpError(404, 'not_found');
      let bytes;
      try { bytes = await readFile(filename); } catch { throw new HttpError(404, 'not_found'); }
      res.writeHead(200, { 'Content-Type': types[extname(filename)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      if (!res.headersSent) sendJson(res, error.status || 500, { error: error.code && error instanceof HttpError ? error.code : 'server_error' });
      else res.end();
    }
  });
  return { server, db };
}
