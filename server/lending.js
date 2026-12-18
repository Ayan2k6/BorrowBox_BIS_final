import { HttpError, positiveId, readJson, sendJson, text, parsePhoto } from './http.js';

export const today = () => new Date().toISOString().slice(0, 10);
const joinedBooking = `SELECT b.*, i.title AS item_title, i.owner_id, u.name AS borrower_name,
  o.name AS owner_name, EXISTS(SELECT 1 FROM reviews r WHERE r.booking_id = b.id) AS reviewed
  FROM bookings b JOIN items i ON i.id = b.item_id
  JOIN users u ON u.id = b.borrower_id JOIN users o ON o.id = i.owner_id`;

async function transaction(db, work) {
  return (await db.transaction(work));
}

function dates(start, end, maxDays) {
  for (const value of [start, end]) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
      throw new HttpError(400, 'invalid_dates');
    }
  }
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  if (start < today() || days < 1 || days > maxDays) throw new HttpError(400, 'invalid_dates');
}

async function available(db, itemId, start, end, exclude = 0) {
  if ((await db.prepare(`SELECT id FROM bookings WHERE item_id = ? AND id != ?
    AND status IN ('approved', 'borrowed') AND start_date <= ? AND end_date >= ?`)
    .get(itemId, exclude, end, start))) throw new HttpError(409, 'dates_unavailable');
}

async function record(db, booking, actor, previous, status) {
  (await db.prepare('INSERT INTO booking_events (booking_id, actor_id, old_status, new_status) VALUES (?, ?, ?, ?)')
    .run(booking.id, actor.id, previous, status));
  const recipient = actor.id === booking.borrower_id ? booking.owner_id : booking.borrower_id;
  (await db.prepare('INSERT INTO notifications (recipient_id, booking_id, message_key) VALUES (?, ?, ?)')
    .run(recipient, booking.id, status));
}

// All routes run after the application's same-origin / JSON checks.
export async function lendingRoutes({ db, req, res, path, method, user, signedIn, itemInput, getItem }) {
  const booking = async id => {
    const row = (await db.prepare(`${joinedBooking} WHERE b.id = ?`).get(id));
    if (!row) throw new HttpError(404, 'booking_not_found');
    if (user.id !== row.owner_id && user.id !== row.borrower_id) throw new HttpError(403, 'booking_forbidden');
    return row;
  };
  if (path === '/api/bookings' && method === 'GET') {
    signedIn(user);
    sendJson(res, 200, { bookings: (await db.prepare(`${joinedBooking} WHERE b.borrower_id = ? OR i.owner_id = ? ORDER BY b.id DESC`).all(user.id, user.id)) });
    return true;
  }
  if (path === '/api/bookings' && method === 'POST') {
    signedIn(user);
    const body = await readJson(req);
    const itemId = positiveId(body.item_id);
    const message = text(body.message ?? '', 0, 500);
    const id = (await transaction(db, async () => {
      const item = (await db.prepare('SELECT * FROM items WHERE id = ? AND active = 1').get(itemId));
      if (!item) throw new HttpError(404, 'item_not_found');
      if (item.owner_id === user.id) throw new HttpError(400, 'own_item_booking');
      dates(body.start_date, body.end_date, item.max_days);
      (await available(db, item.id, body.start_date, body.end_date));
      const id = Number((await db.prepare(`INSERT INTO bookings (item_id, borrower_id, start_date, end_date, message)
        VALUES (?, ?, ?, ?, ?)`).run(item.id, user.id, body.start_date, body.end_date, message)).lastInsertRowid);
      (await record(db, { id, owner_id: item.owner_id, borrower_id: user.id }, user, null, 'pending'));
      return id;
    }));
    sendJson(res, 201, { booking: (await booking(id)) }); return true;
  }
  const bookingRoute = /^\/api\/bookings\/(\d+)$/.exec(path);
  if (bookingRoute && ['GET', 'PATCH'].includes(method)) {
    signedIn(user);
    const id = positiveId(bookingRoute[1]);
    if (method === 'GET') {
      const row = (await booking(id));
      sendJson(res, 200, { booking: row,
        events: (await db.prepare(`SELECT e.*, u.name AS actor_name FROM booking_events e
          JOIN users u ON u.id = e.actor_id WHERE booking_id = ? ORDER BY e.id`).all(id)),
        review: (await db.prepare('SELECT id, rating, comment, created_at FROM reviews WHERE booking_id = ?').get(id)) || null });
      return true;
    }
    const { status } = await readJson(req);
    (await transaction(db, async () => {
      const row = (await booking(id));
      const owner = user.id === row.owner_id;
      const transitions = { pending: ['approved', 'rejected', 'cancelled'], approved: ['borrowed', 'cancelled'], borrowed: ['returned'] };
      if (!transitions[row.status]?.includes(status)) throw new HttpError(409, 'invalid_transition');
      if (status !== 'cancelled' && !owner) throw new HttpError(403, 'owner_required');
      if (status === 'cancelled' && row.status === 'pending' && owner) throw new HttpError(403, 'borrower_required');
      if (status === 'approved') {
        const item = (await db.prepare('SELECT * FROM items WHERE id = ?').get(row.item_id));
        if (!item.active) throw new HttpError(409, 'item_inactive');
        dates(row.start_date, row.end_date, item.max_days);
        (await available(db, row.item_id, row.start_date, row.end_date, id));
      }
      if (status === 'borrowed' && (today() < row.start_date || today() > row.end_date)) throw new HttpError(409, 'pickup_outside_dates');
      (await db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id));
      (await record(db, row, user, row.status, status));
    }));
    sendJson(res, 200, { booking: (await booking(id)) }); return true;
  }
  const reviewRoute = /^\/api\/bookings\/(\d+)\/review$/.exec(path);
  if (reviewRoute && method === 'POST') {
    signedIn(user);
    const body = await readJson(req);
    const comment = text(body.comment ?? '', 0, 1000);
    if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) throw new HttpError(400, 'invalid_rating');
    (await transaction(db, async () => {
      const row = (await booking(positiveId(reviewRoute[1])));
      if (user.id !== row.borrower_id) throw new HttpError(403, 'borrower_required');
      if (row.status !== 'returned') throw new HttpError(409, 'return_required');
      if (row.reviewed) throw new HttpError(409, 'already_reviewed');
      (await db.prepare('INSERT INTO reviews (booking_id, author_id, rating, comment) VALUES (?, ?, ?, ?)')
        .run(row.id, user.id, body.rating, comment));
      (await db.prepare("INSERT INTO notifications (recipient_id, booking_id, message_key) VALUES (?, ?, 'review')").run(row.owner_id, row.id));
    }));
    sendJson(res, 201, { ok: true }); return true;
  }
  const publicRoute = /^\/api\/items\/(\d+)\/(availability|reviews)$/.exec(path);
  if (publicRoute && method === 'GET') {
    const item = (await db.prepare('SELECT * FROM items WHERE id = ?').get(positiveId(publicRoute[1])));
    if (!item || (!item.active && item.owner_id !== user?.id)) throw new HttpError(404, 'item_not_found');
    if (publicRoute[2] === 'availability') sendJson(res, 200, {
      periods: (await db.prepare("SELECT start_date, end_date FROM bookings WHERE item_id = ? AND status IN ('approved', 'borrowed') ORDER BY start_date").all(item.id)),
    });
    else sendJson(res, 200, { reviews: (await db.prepare(`SELECT r.id, r.rating, r.comment, r.created_at, u.name AS author_name
      FROM reviews r JOIN bookings b ON b.id = r.booking_id JOIN users u ON u.id = r.author_id
      WHERE b.item_id = ? ORDER BY r.id DESC`).all(item.id)) });
    return true;
  }
  if (path === '/api/notifications' && method === 'GET') {
    signedIn(user);
    sendJson(res, 200, {
      notifications: (await db.prepare(`SELECT n.*, i.title AS item_title FROM notifications n
        JOIN bookings b ON b.id = n.booking_id JOIN items i ON i.id = b.item_id
        WHERE n.recipient_id = ? ORDER BY n.id DESC LIMIT 200`).all(user.id)),
      unread: (await db.prepare('SELECT count(*) AS count FROM notifications WHERE recipient_id = ? AND is_read = 0').get(user.id)).count,
    }); return true;
  }
  const notificationRoute = /^\/api\/notifications\/(\d+|read-all)$/.exec(path);
  if (notificationRoute && method === 'PATCH') {
    signedIn(user);
    if (notificationRoute[1] === 'read-all') (await db.prepare('UPDATE notifications SET is_read = 1 WHERE recipient_id = ?').run(user.id));
    else {
      const changed = (await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_id = ?').run(positiveId(notificationRoute[1]), user.id));
      if (!changed.changes) throw new HttpError(404, 'not_found');
    }
    sendJson(res, 200, { ok: true }); return true;
  }
  if (path.startsWith('/api/admin/')) {
    signedIn(user);
    if (user.role !== 'admin') throw new HttpError(403, 'admin_required');
    if (path === '/api/admin/users' && method === 'GET') {
      sendJson(res, 200, { users: (await db.prepare('SELECT id, name, email, role FROM users ORDER BY id').all()) }); return true;
    }
    const adminItemRoute = /^\/api\/admin\/items\/(\d+)$/.exec(path);
    if (path === '/api/admin/items' && method === 'GET') {
      sendJson(res, 200, { items: (await db.prepare(`SELECT i.*, CASE WHEN p.channel = 'campus' THEN 'KBTU' ELSE u.name END AS owner_name,
        COALESCE(p.channel, 'student') AS channel, COALESCE(p.status, 'approved') AS publication_status,
        EXISTS(SELECT 1 FROM bookings b WHERE b.item_id = i.id) AS has_history
        FROM items i JOIN users u ON u.id = i.owner_id LEFT JOIN listing_publication p ON p.item_id = i.id ORDER BY i.id DESC`).all()) }); return true;
    }
    if (adminItemRoute && method === 'GET') {
      const item = (await getItem(positiveId(adminItemRoute[1]), user.id));
      if (!item) throw new HttpError(404, 'item_not_found');
      sendJson(res, 200, { item }); return true;
    }
    if ((path === '/api/admin/items' && method === 'POST') || (adminItemRoute && method === 'PATCH')) {
      const body = await readJson(req);
      const id = (await transaction(db, async () => {
        const id = adminItemRoute ? positiveId(adminItemRoute[1]) : null;
        const existing = id ? (await db.prepare('SELECT * FROM items WHERE id = ?').get(id)) : null;
        if (id && !existing) throw new HttpError(404, 'item_not_found');
        const input = (await itemInput(db, { ...existing, ...body, active: body.active }));
        const ownerId = positiveId(body.owner_id ?? existing?.owner_id ?? user.id);
        if (!(await db.prepare('SELECT id FROM users WHERE id = ?').get(ownerId))) throw new HttpError(400, 'invalid_fields');
        if (existing && ownerId !== existing.owner_id && (await db.prepare('SELECT id FROM bookings WHERE item_id = ?').get(id))) throw new HttpError(409, 'item_has_history');
        const active = body.active === undefined ? existing?.active ?? 1 : Number(body.active);
        const publication = id && await db.prepare('SELECT status FROM listing_publication WHERE item_id = ?').get(id);
        if (active && publication && publication.status !== 'approved') throw new HttpError(409, 'listing_needs_review');
        if (publication?.status === 'pending') throw new HttpError(409, 'listing_needs_review');
        const photo = body.imageData === undefined ? undefined : parsePhoto(body.imageData);
        let resultId = id;
        if (id) (await db.prepare(`UPDATE items SET owner_id = ?, title = ?, description = ?, category_id = ?, location_id = ?,
          condition = ?, max_days = ?, active = ?, updated_at = datetime('now') WHERE id = ?`)
          .run(ownerId, input.title, input.description, input.category_id, input.location_id, input.condition, input.max_days, active, id));
        else resultId = Number((await db.prepare(`INSERT INTO items (owner_id, title, description, category_id, location_id, condition, max_days, active)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(ownerId, input.title, input.description, input.category_id, input.location_id, input.condition, input.max_days, active)).lastInsertRowid);
        if (!id) await db.prepare("INSERT INTO listing_publication (item_id, channel, status) VALUES (?, ?, 'approved')").run(resultId, ownerId === user.id ? 'campus' : 'student');
        if (photo !== undefined) {
          (await db.prepare('DELETE FROM item_photos WHERE item_id = ?').run(resultId));
          if (photo) (await db.prepare('INSERT INTO item_photos (item_id, mime_type, bytes) VALUES (?, ?, ?)').run(resultId, photo.mime, photo.bytes));
        }
        return resultId;
      }));
      sendJson(res, method === 'POST' ? 201 : 200, { item: (await getItem(id, user.id)) }); return true;
    }
    if (adminItemRoute && method === 'DELETE') {
      (await transaction(db, async () => {
        const id = positiveId(adminItemRoute[1]);
        if (!(await db.prepare('SELECT id FROM items WHERE id = ?').get(id))) throw new HttpError(404, 'item_not_found');
        // Preserve all lending records and audit history. Use active=false to archive.
        if ((await db.prepare('SELECT id FROM bookings WHERE item_id = ?').get(id))) throw new HttpError(409, 'item_has_history');
        (await db.prepare('DELETE FROM items WHERE id = ?').run(id));
      }));
      sendJson(res, 200, { ok: true }); return true;
    }
  }
  return false;
}
