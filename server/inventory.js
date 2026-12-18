import { HttpError, text } from './http.js';

// Existing example photos and titles remain linked to the same records.
// These quantities are for the project demonstration, and admins can enter actual stock.
const exampleStock = new Map([
  ['Пример · USB-микрофон Blue Yeti', 8],
  ['Пример · Веб-камера Logitech C920', 8],
  ['Пример · Плата Arduino Uno R3', 15],
  ['Пример · USB-C хаб Anker PowerExpand 8‑in‑1', 12],
  ['Пример · Пауэрбанк Anker PowerCore 10000', 20],
  ['Пример · Калькулятор Casio fx-991EX', 30],
  ['Пример · Проектор Epson EB-U04', 5],
  ['Пример · Ноутбук Lenovo ThinkPad T480', 10],
  ['Пример · Камера Sony α6400', 5],
  ['Пример · SSD SanDisk Extreme Portable 1 ТБ', 8],
  ['Пример · Цифровое пианино Yamaha P-125', 2],
  ['Пример · Sony PlayStation 5', 2],
]);
const onSiteExamples = new Set([
  'Пример · Цифровое пианино Yamaha P-125',
  'Пример · Sony PlayStation 5',
]);

export const isCampusExample = title => exampleStock.has(title);
export const campusNow = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return { date: fields.year + '-' + fields.month + '-' + fields.day, time: fields.hour + ':' + fields.minute };
};

// Called within the existing campus migration transaction.
export async function initializeCampusStock(db) {
  const rows = await db.prepare(`SELECT i.* FROM items i JOIN listing_publication p ON p.item_id = i.id
    LEFT JOIN campus_stock s ON s.item_id = i.id WHERE p.channel = 'campus' AND s.item_id IS NULL`).all();
  for (const item of rows) {
    const count = exampleStock.get(item.title);
    const hasHistory = await db.prepare('SELECT 1 FROM bookings WHERE item_id = ? LIMIT 1').get(item.id);
    const format = onSiteExamples.has(item.title) && !hasHistory ? 'on_site' : 'loan';
    await db.prepare('INSERT INTO campus_stock (item_id, quantity, format, condition) VALUES (?, ?, ?, ?)')
      .run(item.id, count ?? 1, format, count ? 'new' : item.condition);
    if (count) {
      await db.prepare('UPDATE items SET active = 1, max_days = ? WHERE id = ?')
        .run(format === 'on_site' ? 1 : item.max_days, item.id);
    }
    await db.prepare(`INSERT OR IGNORE INTO campus_allocations (booking_id, unit_number)
      SELECT id, 1 FROM bookings WHERE item_id = ? AND status IN ('approved', 'borrowed', 'returned')`).run(item.id);
  }
}

export const stockFormat = alias => `CASE WHEN EXISTS (SELECT 1 FROM campus_giveaways g WHERE g.item_id = ${alias}.item_id) THEN 'giveaway' ELSE COALESCE(${alias}.format, 'loan') END`;

export const stockQuantity = alias => `COALESCE((SELECT q.quantity FROM campus_giveaway_quantities q WHERE q.item_id = ${alias}.item_id), ${alias}.quantity, 1)`;

export async function readStock(db, id) {
  return await db.prepare(`SELECT s.item_id, ${stockQuantity('s')} AS quantity, ${stockFormat('s')} AS format, s.room, s.condition FROM campus_stock s WHERE s.item_id = ?`).get(id);
}

export async function stockInput(db, id, body, condition) {
  const existing = id ? await readStock(db, id) : null;
  const quantity = body.quantity ?? existing?.quantity ?? 1;
  const format = body.format ?? existing?.format ?? 'loan';
  const room = text(body.room ?? existing?.room ?? '', 0, 120);
  const state = body.condition ?? existing?.condition ?? condition;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > (format === 'giveaway' ? 10000 : 500) ||
    !['loan', 'on_site', 'giveaway'].includes(format) || !['new', 'like_new', 'good', 'used'].includes(state)) {
    throw new HttpError(400, 'invalid_stock');
  }
  if (format === 'on_site' && !room && (!existing || existing.format !== 'on_site')) {
    throw new HttpError(400, 'room_required');
  }
  // A giveaway's completed allocations are permanent; never reclassify its history as a loan.
  if (existing && format !== existing.format && (format === 'giveaway' || existing.format === 'giveaway') &&
    await db.prepare('SELECT 1 FROM bookings WHERE item_id = ? LIMIT 1').get(id)) {
    throw new HttpError(409, 'stock_history');
  }
  if (existing && format !== existing.format && await db.prepare(`SELECT 1 FROM bookings
      WHERE item_id = ? AND status IN ('pending', 'approved', 'borrowed') LIMIT 1`).get(id)) {
    throw new HttpError(409, 'stock_in_use');
  }
  if (existing && quantity < existing.quantity && await db.prepare(`SELECT 1 FROM campus_all_allocations a
      JOIN bookings b ON b.id = a.booking_id WHERE b.item_id = ? AND a.unit_number > ?
        AND (b.status IN ('approved', 'borrowed') OR (? = 1 AND b.status = 'returned')) LIMIT 1`).get(id, quantity, existing.format === 'giveaway' ? 1 : 0)) {
    throw new HttpError(409, 'stock_in_use');
  }
  return { quantity, format, room: format !== 'loan' ? room : '', condition: state };
}

export async function saveStock(db, id, stock) {
  await db.prepare(`INSERT INTO campus_stock (item_id, quantity, format, room, condition) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(item_id) DO UPDATE SET quantity = excluded.quantity, format = excluded.format,
      room = excluded.room, condition = excluded.condition`)
    .run(id, Math.min(stock.quantity, 500), stock.format === 'giveaway' ? 'loan' : stock.format, stock.room, stock.condition);
  if (stock.format === 'giveaway') {
    await db.prepare('INSERT OR IGNORE INTO campus_giveaways (item_id) VALUES (?)').run(id);
    if (stock.quantity > 500) {
      await db.prepare(`INSERT INTO campus_giveaway_quantities (item_id, quantity) VALUES (?, ?)
        ON CONFLICT(item_id) DO UPDATE SET quantity = excluded.quantity`).run(id, stock.quantity);
    } else await db.prepare('DELETE FROM campus_giveaway_quantities WHERE item_id = ?').run(id);
  } else {
    await db.prepare('DELETE FROM campus_giveaway_quantities WHERE item_id = ?').run(id);
    await db.prepare('DELETE FROM campus_giveaways WHERE item_id = ?').run(id);
  }
}

export function visitInput(stock, body) {
  if (stock?.format !== 'on_site') return null;
  const { start_time: start, end_time: end } = body;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (body.start_date !== body.end_date || typeof start !== 'string' || typeof end !== 'string' ||
    !time.test(start) || !time.test(end) || start >= end) throw new HttpError(400, 'invalid_visit');
  const now = campusNow();
  if (body.start_date === now.date && start < now.time) throw new HttpError(400, 'invalid_visit');
  return { start_time: start, end_time: end };
}

// Return one physical copy that stays free for the entire requested interval.
// Pending requests don't consume stock; approval runs in a write transaction.
export async function availableUnit(db, itemId, quantity, start, end, visit, exclude = 0, giveaway = false) {
  if (giveaway) {
    // Find the first gap in occupied numbers inside the database, without downloading thousands of rows.
    const row = await db.prepare(`WITH occupied AS (
      SELECT DISTINCT a.unit_number AS unit FROM campus_all_allocations a
      JOIN bookings b ON b.id = a.booking_id WHERE b.item_id = ? AND b.id != ?
      AND b.status IN ('approved','borrowed','returned')
    ), candidates AS (SELECT 1 AS unit UNION SELECT unit + 1 FROM occupied)
    SELECT MIN(c.unit) AS available FROM candidates c LEFT JOIN occupied o ON o.unit = c.unit
      WHERE o.unit IS NULL AND c.unit <= ?`).get(itemId, exclude, quantity);
    if (row.available != null) return row.available;
    throw new HttpError(409, 'giveaway_empty');
  }
  const now = campusNow();
  const occupied = await db.prepare(`SELECT DISTINCT a.unit_number FROM campus_all_allocations a
    JOIN bookings b ON b.id = a.booking_id LEFT JOIN campus_visits v ON v.booking_id = b.id
    WHERE b.item_id = ? AND b.id != ? AND b.status IN ('approved','borrowed')
      AND ((b.start_date <= ? AND b.end_date >= ?
        AND (? IS NULL OR v.booking_id IS NULL OR (v.start_time < ? AND v.end_time > ?)))
        OR (b.status = 'borrowed' AND b.start_date <= ?
          AND (b.end_date < ? OR (b.end_date = ? AND v.end_time <= ?))))`)
    .all(itemId, exclude, end, start, visit?.start_time ?? null, visit?.end_time ?? null,
      visit?.start_time ?? null, end, now.date, now.date, now.time);
  const used = new Set(occupied.map(row => row.unit_number));
  for (let unit = 1; unit <= quantity; unit++) if (!used.has(unit)) return unit;
  throw new HttpError(409, 'dates_unavailable');
}

export async function assignUnit(db, bookingId, unit) {
  const table = unit > 500 ? 'campus_extra_allocations' : 'campus_allocations';
  await db.prepare(`INSERT INTO ${table} (booking_id, unit_number) VALUES (?, ?)`).run(bookingId, unit);
}

export async function checkUnitAtPickup(db, row) {
  if (row.unit_number && await db.prepare(`SELECT 1 FROM campus_all_allocations a JOIN bookings b ON b.id = a.booking_id
      WHERE b.item_id = ? AND b.id != ? AND a.unit_number = ? AND b.status = 'borrowed' LIMIT 1`)
    .get(row.item_id, row.id, row.unit_number)) throw new HttpError(409, 'stock_in_use');
}

// A copy is available now when it isn't reserved for the current day/slot or still checked out.
export const stockColumns = `${stockQuantity('cs')} AS quantity, ${stockFormat('cs')} AS format,
  COALESCE(cs.room, '') AS room, cs.condition AS stock_condition,
  CASE WHEN cs.item_id IS NULL THEN NULL ELSE MAX(0, ${stockQuantity('cs')} - (
    SELECT count(DISTINCT a.unit_number) FROM campus_all_allocations a JOIN bookings b ON b.id = a.booking_id
      LEFT JOIN campus_visits v ON v.booking_id = b.id
      WHERE b.item_id = i.id AND a.unit_number <= ${stockQuantity('cs')}
        AND ((EXISTS (SELECT 1 FROM campus_giveaways g WHERE g.item_id = cs.item_id) AND b.status IN ('approved','borrowed','returned'))
          OR (NOT EXISTS (SELECT 1 FROM campus_giveaways g WHERE g.item_id = cs.item_id) AND
            (b.status = 'borrowed' OR (b.status = 'approved'
              AND b.start_date <= date('now','+5 hours') AND b.end_date >= date('now','+5 hours')
              AND (v.booking_id IS NULL OR (v.start_time <= strftime('%H:%M','now','+5 hours')
                AND v.end_time > strftime('%H:%M','now','+5 hours')))))))
  )) END AS available_now`;

