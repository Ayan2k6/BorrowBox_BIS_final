import { HttpError, positiveId, readJson, sendJson, text } from './http.js';
import { initializeCampusStock, isCampusExample } from './inventory.js';

export function reservedCampusName(name) {
  return /^(KBTU|КБТУ|ҚБТУ)$/iu.test(name.normalize('NFKC').replace(/\s+/gu, ''));
}

export async function prepareCampusCatalog(db, administratorId, administratorEmail, previousEmail) {
  await db.transaction(async () => {
    // Only the original KBTU example listings are classified once. Their photos and history stay attached.
    const examples = await db.prepare(`SELECT i.id, i.title FROM items i
      JOIN users u ON u.id = i.owner_id LEFT JOIN listing_publication p ON p.item_id = i.id
      WHERE u.name = 'KBTU' AND i.title LIKE 'Пример · %' AND p.item_id IS NULL`).all();
    for (const item of examples) {
      await db.prepare("INSERT INTO listing_publication (item_id, channel, status) VALUES (?, 'campus', 'approved')").run(item.id);
      if (!isCampusExample(item.title)) await db.prepare('UPDATE items SET active = 0 WHERE id = ?').run(item.id);
    }
    await initializeCampusStock(db);
    if (administratorId == null || administratorId === '') return;
    const id = positiveId(administratorId);
    const account = await db.prepare('SELECT id, email FROM users WHERE id = ?').get(id);
    if (!account) throw new Error('KBTU_ADMIN_ACCOUNT_ID does not identify a registered account.');
    if (administratorEmail) {
      const email = administratorEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('KBTU_ADMIN_EMAIL is invalid.');
      if (account.email.toLowerCase() !== email) {
        if (account.email.toLowerCase() !== previousEmail?.trim().toLowerCase()) {
          throw new Error('The current campus profile does not match KBTU_ADMIN_PREVIOUS_EMAIL.');
        }
        if (await db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, id)) {
          throw new Error('The administrator email belongs to a different account.');
        }
        await db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, id);
      }
    }
    await db.prepare("UPDATE users SET role = 'admin', name = 'KBTU' WHERE id = ? AND (role != 'admin' OR name != 'KBTU')").run(id);
    await db.prepare(`UPDATE items SET owner_id = ? WHERE owner_id != ? AND id IN
      (SELECT item_id FROM listing_publication WHERE channel = 'campus')`).run(id, id);
  });
}

export async function listingReviews({ db, req, res, path, method, user, signedIn, getItem }) {
  const route = /^\/api\/admin\/listing-requests(?:\/(\d+))?$/.exec(path);
  if (!route) return false;
  signedIn(user);
  if (user.role !== 'admin') throw new HttpError(403, 'admin_required');

  if (!route[1] && method === 'GET') {
    const requests = await db.prepare(`SELECT i.id, i.title, i.description, i.translations_json, i.condition, i.max_days,
        u.name AS owner_name, l.name_en AS location_en, l.name_ru AS location_ru,
        c.name_en AS category_en, c.name_ru AS category_ru, p.id AS photo_id, s.revision
      FROM listing_publication s JOIN items i ON i.id = s.item_id
      JOIN users u ON u.id = i.owner_id JOIN locations l ON l.id = i.location_id
      JOIN categories c ON c.id = i.category_id LEFT JOIN item_photos p ON p.item_id = i.id
      WHERE s.status = 'pending' ORDER BY i.id`).all();
    sendJson(res, 200, { requests });
    return true;
  }
  if (route[1] && method === 'PATCH') {
    const { status, reason, revision } = await readJson(req);
    if (!['approved', 'rejected'].includes(status)) throw new HttpError(400, 'invalid_fields');
    const note = status === 'rejected' ? text(reason ?? '', 3, 500, 'listing_reason_required') : '';
    const id = positiveId(route[1]);
    await db.transaction(async () => {
      const result = await db.prepare(`UPDATE listing_publication SET status = ?, reason = ?
        WHERE item_id = ? AND channel = 'student' AND status = 'pending' AND revision = ?`).run(status, note, id, positiveId(revision));
      if (!result.changes) throw new HttpError(409, 'listing_review_closed');
      await db.prepare("UPDATE items SET active = ?, updated_at = datetime('now') WHERE id = ?").run(Number(status === 'approved'), id);
    });
    sendJson(res, 200, { item: await getItem(id, user.id) });
    return true;
  }
  return false;
}
