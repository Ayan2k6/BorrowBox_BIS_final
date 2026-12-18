import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.js';
import { today } from '../server/lending.js';
import { hashPassword } from '../server/auth.js';
import { randomUUID } from 'node:crypto';

const itemInput = { title: 'Tripod for video', description: 'A sturdy tripod in a carry bag for student projects.', category_id: 2, location_id: 1, condition: 'good', max_days: 3 };
const day = offset => new Date(Date.parse(today()) + offset * 86400000).toISOString().slice(0, 10);
const requestBody = (extra = {}) => ({ item_id: 1, start_date: today(), end_date: day(1), message: 'For class, thank you!', ...extra });

async function start(t, databasePath = ':memory:') {
  const { server, db } = await createApp({ databasePath });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let closed = false;
  const close = async () => { if (closed) return; closed = true; await new Promise(resolve => server.close(resolve)); (await db.close()); };
  t.after(close);
  const client = () => {
    let cookie = '';
    return async (path, method = 'GET', body) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method, headers: { Cookie: cookie, 'Content-Type': 'application/json', Connection: 'close' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer());
      return { status: response.status, data };
    };
  };
  const owner = client(), borrower = client(), stranger = client(), anonymous = client();
  const fixturePassword = randomUUID();
  const fixtureHash = await hashPassword(fixturePassword);
  await db.prepare("UPDATE users SET password_hash = ? WHERE email IN ('ayan@borrowbox.test', 'insar@borrowbox.test', 'member@borrowbox.test')").run(fixtureHash);
  for (const [request, email] of [[owner, 'ayan@borrowbox.test'], [borrower, 'insar@borrowbox.test'], [stranger, 'member@borrowbox.test']]) {
    assert.equal((await request('/api/auth/login', 'POST', { email, password: fixturePassword })).status, 200);
  }
  const book = async extra => {
    const result = await borrower('/api/bookings', 'POST', requestBody(extra));
    assert.equal(result.status, 201, JSON.stringify(result.data)); return result.data.booking.id;
  };
  const change = (id, status, who = owner) => who(`/api/bookings/${id}`, 'PATCH', { status });
  const returned = async () => { const id = await book(); for (const status of ['approved', 'borrowed', 'returned']) assert.equal((await change(id, status)).status, 200); return id; };
  return { db, client, owner, borrower, stranger, anonymous, book, change, returned, close };
}

test('two accounts complete request, approval, pickup, return, notification and public review', async t => {
  const a = await start(t);
  const id = await a.book({ borrower_id: 3, owner_id: 3, status: 'approved' });
  const row = (await a.borrower(`/api/bookings/${id}`)).data.booking;
  assert.equal(row.borrower_id, 2); assert.equal(row.owner_id, 1); assert.equal(row.status, 'pending');
  assert.equal((await a.owner('/api/notifications')).data.unread, 1);
  for (const status of ['approved', 'borrowed', 'returned']) assert.equal((await a.change(id, status)).status, 200);
  const detail = (await a.borrower(`/api/bookings/${id}`)).data;
  assert.deepEqual(detail.events.map(row => row.new_status), ['pending', 'approved', 'borrowed', 'returned']);
  assert.deepEqual(detail.events.map(row => row.actor_id), [2, 1, 1, 1]);
  assert.equal((await a.borrower('/api/notifications')).data.unread, 3);
  assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5, comment: 'Useful for my exam.' })).status, 201);
  const reviews = (await a.anonymous('/api/items/1/reviews')).data.reviews;
  assert.equal(reviews[0].author_name, 'Insar Batyrgeldi'); assert.equal(reviews[0].rating, 5);
  assert.equal(reviews[0].email, undefined);
  assert.equal((await a.owner('/api/notifications')).data.notifications[0].message_key, 'review');
});

test('booking routes require login, participant access and real ownership', async t => {
  const a = await start(t);
  for (const path of ['/api/bookings', '/api/notifications']) assert.equal((await a.anonymous(path)).status, 401);
  assert.equal((await a.anonymous('/api/bookings', 'POST', requestBody())).status, 401);
  assert.equal((await a.owner('/api/bookings', 'POST', requestBody())).status, 400);
  const id = await a.book();
  assert.equal((await a.stranger(`/api/bookings/${id}`)).status, 403);
  assert.equal((await a.change(id, 'approved', a.borrower)).status, 403);
  assert.equal((await a.change(id, 'approved', a.stranger)).status, 403);
  assert.equal((await a.stranger('/api/bookings')).data.bookings.length, 0);
  assert.equal((await a.borrower('/api/bookings/999')).status, 404);
});

test('date validation rejects impossible, past, reversed, malformed and excessive inclusive periods', async t => {
  const a = await start(t);
  for (const extra of [
    { start_date: '2099-02-29', end_date: '2099-03-01' }, { start_date: '2099-04-31', end_date: '2099-05-01' },
    { start_date: day(-1) }, { start_date: day(2) }, { start_date: 'tomorrow' }, { start_date: null },
    { end_date: '2026-1-1' }, { end_date: day(3) },
  ]) assert.equal((await a.borrower('/api/bookings', 'POST', requestBody(extra))).status, 400, JSON.stringify(extra));
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody({ end_date: today() }))).status, 201);
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody({ end_date: day(2) }))).status, 201);
});

test('unlisted and missing items cannot be requested or approved', async t => {
  const a = await start(t); const id = await a.book();
  await a.owner('/api/items/1', 'PATCH', { active: false });
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody())).status, 404);
  assert.equal((await a.change(id, 'approved')).data.error, 'item_inactive');
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody({ item_id: 999 }))).status, 404);
  assert.equal((await a.anonymous('/api/items/1/availability')).status, 404);
});

test('pending requests coexist, but simultaneous approvals serialize and preserve one winner', async t => {
  const a = await start(t); const first = await a.book(), second = await a.book();
  assert.equal((await a.anonymous('/api/items/1/availability')).data.periods.length, 0);
  const results = await Promise.all([a.change(first, 'approved'), a.change(second, 'approved')]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await a.db.prepare("SELECT count(*) AS n FROM bookings WHERE status = 'approved'").get()).n, 1);
  assert.equal((await a.db.prepare('SELECT count(*) AS n FROM booking_events').get()).n, 3);
  assert.equal((await a.anonymous('/api/items/1/availability')).data.periods.length, 1);
});

test('inclusive boundary, enclosing and borrowed overlaps are blocked; following day is allowed', async t => {
  const a = await start(t); const id = await a.book(); await a.change(id, 'approved');
  for (const extra of [{ start_date: day(1), end_date: day(2) }, { end_date: day(2) }, { end_date: today() }]) {
    assert.equal((await a.borrower('/api/bookings', 'POST', requestBody(extra))).data.error, 'dates_unavailable');
  }
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody({ start_date: day(2), end_date: day(2) }))).status, 201);
  await a.change(id, 'borrowed');
  assert.equal((await a.borrower('/api/bookings', 'POST', requestBody())).status, 409);
});

test('rejection and cancellation free dates and produce history', async t => {
  const a = await start(t);
  const declined = await a.book(); assert.equal((await a.change(declined, 'rejected')).status, 200);
  const cancelled = await a.book();
  assert.equal((await a.change(cancelled, 'cancelled')).status, 403);
  assert.equal((await a.change(cancelled, 'cancelled', a.borrower)).status, 200);
  const approved = await a.book(); await a.change(approved, 'approved');
  assert.equal((await a.change(approved, 'cancelled', a.borrower)).status, 200);
  const next = await a.book(); assert.equal((await a.change(next, 'approved')).status, 200);
  assert.equal((await a.change(next, 'cancelled')).status, 200);
  assert.equal((await a.anonymous('/api/items/1/availability')).data.periods.length, 0);
  assert.deepEqual((await a.borrower(`/api/bookings/${cancelled}`)).data.events.map(e => e.new_status), ['pending', 'cancelled']);
});

test('state machine forbids skipped, repeated, terminal and borrower handover changes', async t => {
  const a = await start(t); const id = await a.book();
  for (const status of ['borrowed', 'returned', 'made-up']) assert.equal((await a.change(id, status)).status, 409);
  await a.change(id, 'approved');
  assert.equal((await a.change(id, 'approved')).status, 409);
  assert.equal((await a.change(id, 'borrowed', a.borrower)).status, 403);
  await a.change(id, 'borrowed');
  assert.equal((await a.change(id, 'returned', a.borrower)).status, 403);
  assert.equal((await a.change(id, 'cancelled')).status, 409);
  await a.change(id, 'returned');
  assert.equal((await a.change(id, 'approved')).status, 409);
  assert.equal((await a.borrower(`/api/bookings/${id}`)).data.events.length, 4);
});

test('pickup respects booked dates and approval revalidates dates and maximum period', async t => {
  const a = await start(t); const id = await a.book({ start_date: day(1), end_date: day(2) });
  await a.change(id, 'approved');
  assert.equal((await a.change(id, 'borrowed')).data.error, 'pickup_outside_dates');
  const another = await a.book({ start_date: day(3), end_date: day(5) });
  await a.db.prepare('UPDATE items SET max_days = 1 WHERE id = 1').run();
  assert.equal((await a.change(another, 'approved')).data.error, 'invalid_dates');
  (await a.db.prepare('UPDATE bookings SET start_date = ?, end_date = ? WHERE id = ?').run(day(-2), day(-1), another));
  assert.equal((await a.change(another, 'approved')).status, 400);
});

test('reviews require return, borrower, valid integer rating, bounded text and uniqueness', async t => {
  const a = await start(t); const id = await a.book();
  assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5 })).data.error, 'return_required');
  await a.change(id, 'approved'); await a.change(id, 'borrowed'); await a.change(id, 'returned');
  assert.equal((await a.owner(`/api/bookings/${id}/review`, 'POST', { rating: 5 })).status, 403);
  assert.equal((await a.stranger(`/api/bookings/${id}/review`, 'POST', { rating: 5 })).status, 403);
  for (const rating of [0, 6, 2.5, '5', null]) assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating })).status, 400);
  assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5, comment: 'x'.repeat(1001) })).status, 400);
  assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 4, author_id: 1 })).status, 201);
  assert.equal((await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5 })).data.error, 'already_reviewed');
  assert.equal((await a.db.prepare('SELECT author_id FROM reviews').get()).author_id, 2);
});

test('notifications are private and marking read cannot alter another recipient', async t => {
  const a = await start(t); const id = await a.book();
  const notice = (await a.owner('/api/notifications')).data.notifications[0];
  assert.equal((await a.borrower(`/api/notifications/${notice.id}`, 'PATCH', {})).status, 404);
  assert.equal((await a.owner('/api/notifications')).data.unread, 1);
  assert.equal((await a.owner(`/api/notifications/${notice.id}`, 'PATCH', {})).status, 200);
  assert.equal((await a.owner('/api/notifications')).data.unread, 0);
  await a.change(id, 'approved'); await a.borrower('/api/notifications/read-all', 'PATCH', {});
  assert.equal((await a.borrower('/api/notifications')).data.unread, 0);
});

test('every admin operation checks current server role and profile cannot elevate privileges', async t => {
  const a = await start(t);
  for (const [path, method, body] of [
    ['/api/admin/items', 'GET'], ['/api/admin/users', 'GET'], ['/api/admin/items/1', 'GET'],
    ['/api/admin/items', 'POST', itemInput], ['/api/admin/items/1', 'PATCH', { active: false }], ['/api/admin/items/1', 'DELETE', {}],
  ]) {
    assert.equal((await a.anonymous(path, method, body)).status, 401);
    assert.equal((await a.borrower(path, method, body)).status, 403);
  }
  await a.borrower('/api/me', 'PATCH', { name: 'Insar Batyrgeldi', bio: '', role: 'admin' });
  assert.equal((await a.borrower('/api/admin/items')).status, 403);
  (await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 2").run());
  assert.equal((await a.borrower('/api/admin/items')).status, 200);
  (await a.db.prepare("UPDATE users SET role = 'member' WHERE id = 2").run());
  assert.equal((await a.borrower('/api/admin/items')).status, 403);
});

test('admin CRUD creates for a verified owner, reads, edits, archives, restores and deletes', async t => {
  const a = await start(t); (await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 2").run());
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const created = await a.borrower('/api/admin/items', 'POST', { ...itemInput, owner_id: 1, imageData: png });
  assert.equal(created.status, 201); const id = created.data.item.id; assert.equal(created.data.item.owner_id, 1);
  assert.equal((await a.borrower(`/api/admin/items/${id}`)).status, 200);
  assert.equal((await a.borrower(`/api/admin/items/${id}`, 'PATCH', { title: 'Updated tripod', active: false })).status, 200);
  assert.equal((await a.anonymous(`/api/items/${id}`)).status, 404);
  assert.equal((await a.anonymous(created.data.item.photo_url)).status, 404);
  assert.equal((await a.borrower(created.data.item.photo_url)).status, 200);
  assert.equal((await a.borrower(`/api/admin/items/${id}`)).data.item.title, 'Updated tripod');
  await a.borrower(`/api/admin/items/${id}`, 'PATCH', { active: true });
  assert.equal((await a.anonymous(`/api/items/${id}`)).status, 200);
  assert.equal((await a.borrower(`/api/admin/items/${id}`, 'DELETE', {})).status, 200);
  assert.equal((await a.borrower(`/api/admin/items/${id}`)).status, 404);
  assert.equal((await a.borrower(created.data.item.photo_url)).status, 404);
  assert.equal((await a.borrower('/api/admin/users')).data.users[0].password_hash, undefined);
  assert.equal((await a.borrower('/api/admin/items', 'POST', { ...itemInput, owner_id: 999 })).status, 400);
});

test('admin preserves booked items, owner, events and reviews while allowing archive', async t => {
  const a = await start(t); const id = await a.returned(); await a.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5 });
  (await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 2").run());
  assert.equal((await a.borrower('/api/admin/items/1', 'DELETE', {})).data.error, 'item_has_history');
  assert.equal((await a.borrower('/api/admin/items/1', 'PATCH', { owner_id: 3 })).data.error, 'item_has_history');
  assert.equal((await a.borrower('/api/admin/items/1', 'PATCH', { active: false })).status, 200);
  const detail = (await a.owner(`/api/bookings/${id}`)).data;
  assert.equal(detail.events.length, 4); assert.equal(detail.review.rating, 5);
  assert.deepEqual((await a.db.prepare('PRAGMA foreign_key_check').all()), []);
});

test('old catalog database migrates safely and lending data survives reopening', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'borrowbox-migration-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'old.sqlite');
  const schema = await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8');
  const old = new DatabaseSync(file); old.exec(schema.split('-- Additive, idempotent migration:')[0]); old.close();
  const first = await start(t, file); const id = await first.returned();
  await first.borrower(`/api/bookings/${id}/review`, 'POST', { rating: 5, comment: 'Still here after restart.' }); await first.close();
  const reopened = await start(t, file);
  assert.equal((await reopened.borrower(`/api/bookings/${id}`)).data.events.length, 4);
  assert.equal((await reopened.anonymous('/api/items/1/reviews')).data.reviews[0].rating, 5);
  assert.equal((await reopened.owner('/api/notifications')).data.unread, 2);
  assert.equal((await reopened.db.prepare('SELECT count(*) AS n FROM users').get()).n, 3);
  assert.equal((await reopened.db.prepare('PRAGMA user_version').get()).user_version, 2);
  assert.deepEqual((await reopened.db.prepare('PRAGMA foreign_key_check').all()), []); await reopened.close();
});

test('new UI messages and API errors have matching English and Russian keys', async () => {
  globalThis.localStorage = { getItem: () => 'en' };
  const { messages } = await import('../public/js/i18n.js'); await import('../public/js/lending-messages.js');
  assert.deepEqual(Object.keys(messages.en).sort(), Object.keys(messages.ru).sort());
  assert.deepEqual(Object.keys(messages.en.errors).sort(), Object.keys(messages.ru.errors).sort());
  const source = await readFile(new URL('../server/lending.js', import.meta.url), 'utf8');
  for (const match of source.matchAll(/new HttpError\(\d+, '([^']+)'\)/g)) {
    assert.ok(messages.en.errors[match[1]], match[1]); assert.ok(messages.ru.errors[match[1]], match[1]);
  }
  delete globalThis.localStorage;
});

test('campus copies are individually allocated, preserve overlapping approvals and enforce stock changes', async t => {
  const a = await start(t);
  await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 1").run();
  const created = await a.owner('/api/admin/items', 'POST', { ...itemInput, condition: 'new', quantity: 2 });
  assert.equal(created.status, 201);
  const { item } = created.data;
  assert.equal(item.condition, 'new');
  assert.equal(item.quantity, 2);
  assert.equal(item.available_now, 2);
  const ids = [];
  for (const client of [a.borrower, a.stranger, a.borrower]) {
    const response = await client('/api/bookings', 'POST', { item_id: item.id, start_date: day(3), end_date: day(4) });
    assert.equal(response.status, 201);
    ids.push(response.data.booking.id);
  }
  const approvals = await Promise.all(ids.map(id => a.change(id, 'approved')));
  assert.deepEqual(approvals.map(result => result.status).sort(), [200, 200, 409]);
  const units = approvals.filter(result => result.status === 200).map(result => result.data.booking.unit_number);
  assert.deepEqual(units.sort(), [1, 2]);
  assert.equal((await a.owner('/api/admin/items/' + item.id, 'PATCH', { quantity: 1 })).data.error, 'stock_in_use');
  assert.equal((await a.change(ids[approvals.findIndex(result => result.status === 200)], 'cancelled')).status, 200);
  assert.equal((await a.change(ids[approvals.findIndex(result => result.status === 409)], 'approved')).status, 200);
  assert.equal((await a.anonymous('/api/items?condition=new&channel=campus')).data.total, 1);
});

test('campus visit slots distinguish adjacent and overlapping reservations', async t => {
  const a = await start(t);
  await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 1").run();
  const created = await a.owner('/api/admin/items', 'POST', { ...itemInput, quantity: 1, format: 'on_site', room: 'Main hall, 205' });
  assert.equal(created.status, 201);
  const item = created.data.item;
  assert.equal(item.format, 'on_site');
  assert.equal(item.max_days, 1);
  const reserve = async (client, start, end) => {
    const result = await client('/api/bookings', 'POST', { item_id: item.id, start_date: day(5), end_date: day(5), start_time: start, end_time: end });
    assert.equal(result.status, 201);
    return result.data.booking.id;
  };
  const first = await reserve(a.borrower, '10:00', '11:00');
  const adjacent = await reserve(a.stranger, '11:00', '12:00');
  const overlap = await reserve(a.borrower, '10:30', '11:30');
  assert.equal((await a.change(first, 'approved')).status, 200);
  assert.equal((await a.change(adjacent, 'approved')).status, 200);
  assert.equal((await a.change(overlap, 'approved')).status, 409);
  assert.equal((await a.borrower('/api/bookings', 'POST', { item_id: item.id, start_date: day(5), end_date: day(5) })).data.error, 'invalid_visit');
  assert.equal((await a.anonymous('/api/items?channel=campus&format=on_site')).data.total, 1);
  assert.equal((await a.anonymous('/api/items/' + item.id + '/availability')).data.periods[0].start_time, '10:00');
});

test('free supplies reserve one copy, prevent double allocation, and finish with permanent collection', async t => {
  const a = await start(t);
  await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 1").run();
  const created = await a.owner('/api/admin/items', 'POST', {
    ...itemInput, title: 'Notebook', condition: 'new', quantity: 1, format: 'giveaway',
  });
  assert.equal(created.status, 201);
  const { item } = created.data;
  assert.equal(item.format, 'giveaway');
  assert.equal(item.available_now, 1);
  assert.equal((await a.anonymous('/api/items?channel=campus&format=giveaway')).data.total, 1);
  assert.equal((await a.anonymous('/api/items?channel=campus&format=loan')).data.total, 0);
  const first = await a.borrower('/api/bookings', 'POST', { item_id: item.id });
  assert.equal(first.status, 201);
  assert.equal(first.data.booking.format, 'giveaway');
  assert.equal((await a.borrower('/api/bookings', 'POST', { item_id: item.id })).data.error, 'giveaway_pending');
  const second = await a.stranger('/api/bookings', 'POST', { item_id: item.id });
  assert.equal(second.status, 201);
  const ids = [first.data.booking.id, second.data.booking.id];
  const approvals = await Promise.all(ids.map(id => a.change(id, 'approved')));
  assert.deepEqual(approvals.map(result => result.status).sort(), [200, 409]);
  const winner = ids[approvals.findIndex(result => result.status === 200)];
  const loser = ids.find(id => id !== winner);
  assert.equal((await a.anonymous('/api/items/' + item.id)).data.item.available_now, 0);
  // A cancelled approval restores the uncollected copy.
  assert.equal((await a.change(winner, 'cancelled')).status, 200);
  assert.equal((await a.anonymous('/api/items/' + item.id)).data.item.available_now, 1);
  assert.equal((await a.change(loser, 'approved')).status, 200);
  assert.equal((await a.change(loser, 'borrowed')).status, 409);
  assert.equal((await a.change(loser, 'returned')).status, 409);
  assert.equal((await a.change(loser, 'collected')).status, 200);
  assert.equal((await a.change(loser, 'cancelled')).status, 409);
  await a.db.prepare("UPDATE bookings SET start_date = '2025-01-01', end_date = '2025-01-01' WHERE id = ?").run(loser);
  assert.equal((await a.anonymous('/api/items/' + item.id)).data.item.available_now, 0);
  assert.equal((await a.borrower('/api/bookings', 'POST', { item_id: item.id })).data.error, 'giveaway_empty');
  assert.equal((await a.owner('/api/admin/items/' + item.id, 'PATCH', { format: 'loan' })).data.error, 'stock_history');
  const restocked = await a.owner('/api/admin/items/' + item.id, 'PATCH', { quantity: 3 });
  assert.equal(restocked.status, 200);
  assert.equal(restocked.data.item.available_now, 2);
});

test('large free-supply batches support 1000 units, allocation beyond 500 and safe restocking', async t => {
  const a = await start(t);
  await a.db.prepare("UPDATE users SET role = 'admin' WHERE id = 1").run();
  const input = { ...itemInput, title: 'Pens', condition: 'new', quantity: 1000, format: 'giveaway' };
  assert.equal((await a.owner('/api/admin/items', 'POST', { ...input, format: 'loan' })).status, 400);
  assert.equal((await a.owner('/api/admin/items', 'POST', { ...input, quantity: 10001 })).status, 400);
  const created = await a.owner('/api/admin/items', 'POST', input);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const { item } = created.data;
  assert.equal(item.quantity, 1000);
  assert.equal(item.available_now, 1000);
  // Simulate 500 historic collections using one database transaction.
  await a.db.transaction(async () => {
    const booking = a.db.prepare("INSERT INTO bookings (item_id, borrower_id, start_date, end_date, status) VALUES (?, 2, '2025-01-01', '2025-01-01', 'returned')");
    const allocation = a.db.prepare('INSERT INTO campus_allocations (booking_id, unit_number) VALUES (?, ?)');
    for (let unit = 1; unit <= 500; unit++) {
      const { lastInsertRowid } = await booking.run(item.id);
      await allocation.run(Number(lastInsertRowid), unit);
    }
  });
  assert.equal((await a.anonymous('/api/items/' + item.id)).data.item.available_now, 500);
  const request = await a.borrower('/api/bookings', 'POST', { item_id: item.id });
  assert.equal(request.status, 201);
  const approved = await a.change(request.data.booking.id, 'approved');
  assert.equal(approved.status, 200, JSON.stringify(approved.data));
  assert.equal(approved.data.booking.unit_number, 501);
  assert.equal((await a.change(request.data.booking.id, 'collected')).status, 200);
  assert.equal((await a.anonymous('/api/items/' + item.id)).data.item.available_now, 499);
  assert.equal((await a.owner('/api/admin/items/' + item.id, 'PATCH', { quantity: 500 })).data.error, 'stock_in_use');
  const update = await a.owner('/api/admin/items/' + item.id, 'PATCH', { quantity: 1500 });
  assert.equal(update.status, 200);
  assert.equal(update.data.item.available_now, 999);
});

