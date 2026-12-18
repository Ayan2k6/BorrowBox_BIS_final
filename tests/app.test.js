import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { prepareCampusCatalog } from '../server/listings.js';
import { randomUUID } from 'node:crypto';
import { runtimeConfig } from '../server/config.js';
import { catalogDescription, catalogTitle } from '../public/js/catalog-translations.js';
import { chunks, dombra, translateDraft } from '../server/translations.js';

async function queueAdmin(app) {
  const admin = app.client();
  const registered = await admin('/api/auth/register', 'POST', {
    name: 'Campus moderator', email: randomUUID() + '@example.test', password: randomUUID(),
  });
  await app.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(registered.data.user.id);
  return admin;
}

async function decide(admin, id, status = 'approved', reason = '') {
  const { data: { requests } } = await admin('/api/admin/listing-requests');
  const entry = requests.find(request => request.id === id);
  assert.ok(entry, 'pending listing is in the moderation queue');
  return admin('/api/admin/listing-requests/' + id, 'PATCH', { status, reason, revision: entry.revision });
}

async function start(t, databasePath = ':memory:', options = {}) {
  const { server, db } = await createApp({ ...options, databasePath });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await new Promise(resolve => server.close(resolve));
    (await db.close());
  };
  t.after(close);
  function client() {
    let cookie = '';
    return async (path, method = 'GET', body, headers = {}) => {
      const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', Connection: 'close', Cookie: cookie, ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer());
      return { status: response.status, headers: response.headers, data };
    };
  }
  return { db, client, close, base };
}

const newUser = { name: 'Test Member', email: 'test@borrowbox.test', password: 'TestPassword24!' };
const newItem = { title: 'Tripod for a class project', description: 'A folding tripod with its own carry bag.', category_id: 2, location_id: 1, condition: 'good', max_days: 3 };
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

test('serves the app, scripts and illustrations with security headers', async t => {
  const app = await start(t);
  const request = app.client();
  for (const path of ['/', '/styles.css', '/js/app.js', '/assets/tent.svg']) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.ok(response.data.length > 0);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(response.headers.get('content-security-policy').includes("script-src 'self'"));
  }
  assert.equal((await request('/server/schema.sql')).status, 404);
  assert.equal((await request('/%2e%2e%5cserver%5cschema.sql')).status, 404);
});

test('publishes contribution details only for a configured HTTPS checkout and recipient', async t => {
  const app = await start(t);
  const request = app.client();
  assert.equal((await request('/api/meta')).data.donation, null);
  const demoQr = await request('/assets/donation-demo.png');
  assert.equal(demoQr.status, 200);
  assert.equal(demoQr.headers.get('content-type'), 'image/png');

  const valid = { DONATION_URL: 'https://checkout.example.test/fund', DONATION_RECIPIENT: 'Campus fund', DONATION_GOAL_KZT: '50000' };
  for (const DONATION_URL of ['javascript:alert(1)', 'http://checkout.example.test/fund', 'https://username:token@checkout.example.test/fund']) {
    assert.equal(runtimeConfig({ ...valid, DONATION_URL }).donation, null);
  }
  assert.equal(runtimeConfig({ ...valid, DONATION_RECIPIENT: '  ' }).donation, null);
  assert.equal(runtimeConfig({ ...valid, DONATION_GOAL_KZT: '-1' }).donation.goalKzt, null);

  const enabled = await start(t, ':memory:', runtimeConfig(valid));
  assert.deepEqual((await enabled.client()('/api/meta')).data.donation, {
    url: valid.DONATION_URL, recipient: valid.DONATION_RECIPIENT, goalKzt: 50_000,
  });
});

test('registration hashes passwords, starts a session and ignores role escalation', async t => {
  const app = await start(t);
  const request = app.client();
  const result = await request('/api/auth/register', 'POST', { ...newUser, role: 'admin' });
  assert.equal(result.status, 201);
  assert.equal(result.data.user.role, 'member');
  assert.equal(result.data.user.password_hash, undefined);
  assert.ok(result.headers.get('set-cookie').includes('HttpOnly'));
  assert.ok(result.headers.get('set-cookie').includes('SameSite=Lax'));
  const row = (await app.db.prepare('SELECT * FROM users WHERE email = ?').get(newUser.email));
  assert.notEqual(row.password_hash, newUser.password);
  assert.ok(row.password_hash.includes(':'));
  assert.equal((await request('/api/me')).data.user.name, newUser.name);
  assert.equal((await request('/api/auth/register', 'POST', { ...newUser, email: newUser.email.toUpperCase() })).status, 409);
});

test('login rejects incorrect credentials and logout invalidates the session', async t => {
  const app = await start(t);
  const request = app.client();
  const registered = await request('/api/auth/register', 'POST', newUser);
  assert.equal(registered.status, 201);
  await request('/api/auth/logout', 'POST', {});
  assert.equal((await request('/api/auth/login', 'POST', { email: newUser.email, password: randomUUID() })).status, 401);
  assert.equal((await request('/api/auth/login', 'POST', newUser)).status, 200);
  const sessions = (await app.db.prepare('SELECT token_hash FROM sessions').all());
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].token_hash.length, 64);
  assert.equal((await request('/api/auth/logout', 'POST', {})).status, 200);
  assert.equal((await request('/api/me')).data.user, null);
  assert.equal((await app.db.prepare('SELECT count(*) AS count FROM sessions').get()).count, 0);
});

test('anonymous users cannot publish; members cannot edit another owner’s item', async t => {
  const app = await start(t);
  const request = app.client();
  assert.equal((await request('/api/items', 'POST', newItem)).status, 401);
  assert.equal((await request('/api/my/items')).status, 401);
  await request('/api/auth/register', 'POST', newUser);
  assert.equal((await request('/api/items/1', 'PATCH', { title: 'Changed by someone else' })).status, 403);
  assert.equal((await request('/api/items/1')).data.item.title, 'Scientific calculator');
});

test('a student listing and its edits require approval, and approved listings can be paused and restored', async t => {
  const app = await start(t);
  const owner = app.client();
  const visitor = app.client();
  await owner('/api/auth/register', 'POST', newUser);
  const created = await owner('/api/items', 'POST', { ...newItem, imageData: png });
  assert.equal(created.status, 201);
  const item = created.data.item;
  assert.equal(item.publication_status, 'pending');
  assert.equal((await visitor(item.photo_url)).status, 404);
  assert.equal((await owner('/api/admin/listing-requests')).status, 403);
  assert.equal((await owner('/api/admin/items', 'POST', newItem)).status, 403);
  assert.equal((await owner('/api/items/' + item.id, 'PATCH', { active: true })).status, 409);
  const admin = await queueAdmin(app);
  const { data: { requests: [pending] } } = await admin('/api/admin/listing-requests');
  assert.equal((await decide(admin, item.id)).status, 200);
  const image = await visitor(item.photo_url);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(image.data, Buffer.from(png.split(',')[1], 'base64'));
  const edit = await owner(`/api/items/${item.id}`, 'PATCH', { title: 'Tripod with carry bag', active: false });
  assert.equal(edit.status, 200);
  assert.equal(edit.data.item.active, false);
  assert.equal((await visitor(`/api/items/${item.id}`)).status, 404);
  assert.equal((await visitor(item.photo_url)).status, 404);
  assert.equal((await owner(item.photo_url)).status, 200);
  assert.equal((await owner('/api/my/items')).data.items[0].title, 'Tripod with carry bag');
  assert.equal((await admin('/api/admin/listing-requests/' + item.id, 'PATCH', { status: 'approved', revision: pending.revision })).status, 409);
  assert.equal((await decide(admin, item.id, 'rejected', 'Include the carry bag in the photograph.')).status, 200);
  assert.equal((await owner('/api/my/items')).data.items[0].publication_status, 'rejected');
  assert.equal((await owner(`/api/items/${item.id}`, 'PATCH', { title: 'Tripod with bag and strap' })).status, 200);
  assert.equal((await decide(admin, item.id)).status, 200);
  assert.equal((await owner(`/api/items/${item.id}`, 'PATCH', { active: false })).status, 200);
  assert.equal((await owner(`/api/items/${item.id}`, 'PATCH', { active: true })).status, 200);
  assert.equal((await visitor(`/api/items/${item.id}`)).status, 200);
});

test('invalid foreign keys, fields, image types and oversized images are rejected', async t => {
  const app = await start(t);
  const request = app.client();
  await request('/api/auth/register', 'POST', newUser);
  for (const change of [{ category_id: 999 }, { max_days: 31 }, { title: 'x' }, { description: 'short' }, { condition: 'broken' }, { active: 'yes' }]) {
    assert.equal((await request('/api/items', 'POST', { ...newItem, ...change })).status, 400);
  }
  assert.equal((await request('/api/items', 'POST', { ...newItem, imageData: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  assert.equal((await request('/api/items', 'POST', { ...newItem, imageData: 'data:image/png;base64,PGh0bWw+' })).status, 400);
  const largeImage = `data:image/png;base64,${Buffer.alloc(2_000_001).toString('base64')}`;
  assert.equal((await request('/api/items', 'POST', { ...newItem, imageData: largeImage })).status, 413);
});

test('search handles item text, categories, places and Cyrillic case', async t => {
  const app = await start(t);
  const request = app.client();
  assert.equal((await request('/api/items?q=calculator')).data.total, 1);
  assert.equal((await request('/api/items?q=' + encodeURIComponent('КАЛЬКУЛЯТОР'))).data.total, 1);
  const categories = await request('/api/search?q=' + encodeURIComponent('УЧЁБЫ'));
  assert.equal(categories.data.categories[0].slug, 'study');
  const places = await request('/api/search?q=library');
  assert.equal(places.data.locations[0].id, 3);
  const filtered = await request('/api/items?category=1&location=3&condition=good');
  assert.equal(filtered.data.total, 1);
  assert.equal((await request('/api/items?q=no-such-object')).data.total, 0);
});

test('favorites are private, idempotent and removable', async t => {
  const app = await start(t);
  const request = app.client();
  await request('/api/auth/register', 'POST', newUser);
  assert.equal((await request('/api/favorites/1', 'PUT', {})).status, 200);
  await request('/api/favorites/1', 'PUT', {});
  const saved = await request('/api/favorites');
  assert.equal(saved.data.total, 1);
  assert.equal(saved.data.items[0].saved, true);
  assert.equal((await app.client()('/api/favorites')).status, 401);
  await request('/api/favorites/1', 'DELETE', {});
  assert.equal((await request('/api/favorites')).data.total, 0);
});

test('profile editing persists without changing email or role', async t => {
  const app = await start(t);
  const request = app.client();
  await request('/api/auth/register', 'POST', newUser);
  const result = await request('/api/me', 'PATCH', { name: 'Changed name', bio: 'I lend study supplies.', email: 'different@example.com', role: 'admin' });
  assert.equal(result.data.user.name, 'Changed name');
  assert.equal(result.data.user.bio, 'I lend study supplies.');
  assert.equal(result.data.user.email, newUser.email);
  assert.equal(result.data.user.role, 'member');
});

test('cross-origin writes are rejected before changing data', async t => {
  const app = await start(t);
  const request = app.client();
  assert.equal((await request('/api/auth/register', 'POST', newUser, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await app.db.prepare('SELECT count(*) AS count FROM users').get()).count, 3);
});

test('pagination is stable and search text cannot change the SQL query', async t => {
  const app = await start(t);
  const request = app.client();
  await request('/api/auth/register', 'POST', newUser);
  const payload = { ...newItem, title: '<img src=x onerror=alert(1)>' };
  const created = await request('/api/items', 'POST', payload);
  assert.equal(created.status, 201);
  assert.equal((await decide(await queueAdmin(app), created.data.item.id)).status, 200);
  const first = await request('/api/items');
  const second = await request('/api/items?page=2');
  assert.equal(first.data.total, 9);
  assert.equal(first.data.items.length, 8);
  assert.equal(second.data.items.length, 1);
  assert.equal(first.data.items[0].title, payload.title);
  assert.equal((await request('/api/items?q=' + encodeURIComponent("' OR 1=1 --"))).data.total, 0);
});

test('items, photos and sessions survive a server restart without duplicate demo data', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'borrowbox-test-'));
  t.after(async () => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, 'test.sqlite');
  const first = await start(t, filename);
  const request = first.client();
  const registered = await request('/api/auth/register', 'POST', newUser);
  const cookie = registered.headers.get('set-cookie').split(';')[0];
  const result = await request('/api/items', 'POST', { ...newItem, imageData: png });
  await decide(await queueAdmin(first), result.data.item.id);
  await first.close();
  const second = await start(t, filename);
  const reopened = second.client();
  assert.equal((await reopened('/api/items')).data.total, 9);
  assert.equal((await reopened(result.data.item.photo_url)).status, 200);
  assert.equal((await reopened('/api/me', 'GET', undefined, { Cookie: cookie })).data.user.email, newUser.email);
  await second.close();
});

const pianoWish = {
  title: 'Piano', description: 'A place where students can practise between classes.',
  format: 'on_site', location_id: 1,
};

test('signed-in students can suggest items with one location for on-site use', async t => {
  const { client } = await start(t);
  const request = client();
  assert.equal((await request('/api/wishlist', 'POST', pianoWish)).status, 401);
  await request('/api/auth/register', 'POST', newUser);
  for (const invalid of [{ location_id: null }, { location_id: 999 }, { format: 'other' }]) {
    assert.equal((await request('/api/wishlist', 'POST', { ...pianoWish, ...invalid })).status, 400);
  }
  const created = await request('/api/wishlist', 'POST', pianoWish);
  assert.equal(created.status, 201);
  assert.equal((await request('/api/wishlist', 'POST', { ...pianoWish, title: ' PIANO ' })).status, 409);
  const { data } = await client()('/api/wishlist');
  assert.deepEqual(data.ideas.map(({ title, format, location_id, votes, voted }) =>
    ({ title, format, location_id, votes, voted })),
  [{ title: 'Piano', format: 'on_site', location_id: 1, votes: 0, voted: 0 }]);
});

test('wish ranking counts one vote per member, supports revocation and hides voter identities', async t => {
  const { client } = await start(t);
  const first = client();
  const second = client();
  await first('/api/auth/register', 'POST', newUser);
  await second('/api/auth/register', 'POST', { ...newUser, email: 'second@borrowbox.test' });
  const { data: { id } } = await first('/api/wishlist', 'POST', pianoWish);
  const { data: { id: other } } = await second('/api/wishlist', 'POST', {
    title: 'Tripod', description: 'Useful for interviews and class projects.', format: 'loan',
  });
  const vote = '/api/wishlist/' + id + '/vote';
  assert.equal((await client()(vote, 'PUT', {})).status, 401);
  const results = await Promise.all([first(vote, 'PUT', {}), first(vote, 'PUT', {}), second(vote, 'PUT', {})]);
  assert.deepEqual(results.map(result => result.status), [200, 200, 200]);
  const memberIdeas = (await first('/api/wishlist')).data.ideas;
  assert.deepEqual(memberIdeas.map(idea => [idea.id, idea.votes, idea.voted]), [[id, 2, 1], [other, 0, 0]]);
  const publicIdeas = (await client()('/api/wishlist')).data.ideas;
  assert.equal(publicIdeas[0].voted, 0);
  assert.equal(Object.hasOwn(publicIdeas[0], 'author_id'), false);
  assert.equal((await first(vote, 'DELETE', {})).status, 200);
  assert.equal((await first('/api/wishlist')).data.ideas[0].votes, 1);
});

test('admin confirms the fixed place before marking on-site equipment available', async t => {
  const { db, client } = await start(t);
  const request = client();
  const { data: { user } } = await request('/api/auth/register', 'POST', newUser);
  const { data: { id } } = await request('/api/wishlist', 'POST', pianoWish);
  const path = '/api/wishlist/' + id;
  assert.equal((await request(path, 'PATCH', { status: 'planned', location_id: 1 })).status, 403);
  await db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
  assert.equal((await request(path, 'PATCH', { status: 'available', location_id: 2 })).status, 400);
  assert.equal((await request(path, 'PATCH', { status: 'planned', location_id: 2 })).status, 200);
  assert.equal((await request(path + '/vote', 'PUT', {})).status, 409);
  assert.equal((await request(path, 'PATCH', { status: 'available', location_id: 2, room: 'Recreation room' })).status, 200);
  const [idea] = (await client()('/api/wishlist')).data.ideas;
  assert.equal(idea.status, 'available');
  assert.equal(idea.location_id, 2);
  assert.equal(idea.room, 'Recreation room');
  assert.equal((await client()('/api/items')).data.items.some(item => item.title === pianoWish.title), false);
});

test('catalog translations include demo listings in search without rewriting their source fields', async t => {
  const { db, client } = await start(t);
  const request = client();
  const title = 'Пример · Веб-камера Logitech C920';
  const description = 'Для онлайн-защиты, собеседования или записи презентации на компьютере без камеры. ' +
    'Карточка и состояние демонстрационные, выдача не подтверждена.\n\n' +
    'Фото Pmwiki1, Wikimedia Commons, CC0 1.0, уменьшено. https://commons.wikimedia.org/wiki/File:Webcam_01.jpg';
  await db.prepare('UPDATE items SET title = ?, description = ? WHERE id = 1').run(title, description);
  for (const query of ['Logitech C920 webcam', 'ВЕБ-КАМЕРАСЫ', 'project online', 'онлайн қорғауға']) {
    const result = await request('/api/items?q=' + encodeURIComponent(query));
    assert.equal(result.data.total, 1, query);
    assert.equal(result.data.items[0].title, title);
  }
  const facets = await request('/api/search?q=' + encodeURIComponent('КІТАПХАНА'));
  assert.equal(facets.data.locations[0].name_en, 'Library');

  assert.equal(catalogTitle(title, 'en'), 'Example · Logitech C920 webcam');
  const copy = catalogDescription({ title, description }, 'kk');
  assert.match(copy, /Жобаны онлайн қорғауға/);
  assert.match(copy, /Pmwiki1, Wikimedia Commons, CC0 1.0/);
  assert.match(copy, /https:\/\/commons\.wikimedia\.org\/wiki\/File:Webcam_01\.jpg/);
  assert.equal(catalogDescription({ title, description }, 'ru'), description);
  const changed = { title, description: 'Владелец уточнил состояние камеры.' };
  assert.equal(catalogDescription(changed, 'en'), changed.description);
  assert.equal(catalogTitle('Складной велосипед участника', 'en'), 'Складной велосипед участника');
});

test('campus stock has its own catalog, and safe migration keeps original equipment records', async t => {
  const app = await start(t);
  await app.db.prepare("UPDATE users SET name = 'KBTU' WHERE id = 1").run();
  await app.db.prepare("UPDATE items SET title = 'Пример · Калькулятор Casio fx-991EX' WHERE id = 1").run();
  await app.db.prepare("UPDATE items SET title = 'Пример · Сумка', owner_id = 1 WHERE id = 2").run();
  const admin = await queueAdmin(app);
  const id = (await admin('/api/me')).data.user.id;
  await prepareCampusCatalog(app.db, id);
  await prepareCampusCatalog(app.db, id);
  const visitor = app.client();
  const campus = (await visitor('/api/items?channel=campus')).data.items;
  assert.deepEqual(campus.map(item => [item.id, item.owner_id, item.owner_name]), [[1, id, 'KBTU']]);
  assert.equal((await visitor('/api/items?channel=student')).data.total, 6);
  assert.equal((await admin('/api/admin/items/2')).data.item.active, false);
  const fresh = await admin('/api/admin/items', 'POST', newItem);
  assert.equal(fresh.data.item.channel, 'campus');
  assert.equal(fresh.data.item.active, true);
  assert.equal((await visitor('/api/auth/register', 'POST', { ...newUser, name: 'KBTU' })).data.error, 'reserved_campus_name');
});

test('campus administrator can change login email without changing identity or losing records', async t => {
  const app = await start(t);
  const account = app.client();
  const email = randomUUID() + '@example.test';
  const target = randomUUID() + '@example.test';
  const password = randomUUID();
  const registered = await account('/api/auth/register', 'POST', { name: 'Campus manager', email, password });
  const id = registered.data.user.id;
  assert.equal(registered.status, 201);
  await app.db.prepare("UPDATE items SET owner_id = ? WHERE id = 1").run(id);
  await prepareCampusCatalog(app.db, id, target, email);
  await prepareCampusCatalog(app.db, id, target, email);
  const me = await account('/api/me');
  assert.equal(me.data.user.id, id);
  assert.equal(me.data.user.name, 'KBTU');
  assert.equal(me.data.user.role, 'admin');
  assert.equal(me.data.user.email, target);
  assert.equal((await app.db.prepare('SELECT owner_id FROM items WHERE id = 1').get()).owner_id, id);
  assert.equal((await app.client()('/api/auth/login', 'POST', { email, password })).status, 401);
  assert.equal((await app.client()('/api/auth/login', 'POST', { email: target, password })).status, 200);
});

test('stored translations cover public search and survive administrative stock changes', async t => {
  const app = await start(t);
  const admin = await queueAdmin(app);
  const translations = { source: 'ru', en: { title: 'Graphing calculator', description: 'Calculator for engineering classes.' }, kk: { title: 'Графикалық калькулятор', description: 'Инженерлік пәндерге арналған калькулятор.' } };
  const created = await admin('/api/admin/items', 'POST', { ...newItem, title: 'Графический калькулятор', description: 'Калькулятор для инженерных дисциплин.', translations });
  assert.equal(created.status, 201);
  const item = created.data.item;
  assert.equal(catalogTitle(item, 'en'), translations.en.title);
  assert.equal(catalogDescription(item, 'kk'), translations.kk.description);
  const query = await app.client()('/api/items?channel=campus&q=' + encodeURIComponent(translations.kk.title));
  assert.equal(query.data.total, 1);
  await admin('/api/admin/items/' + item.id, 'PATCH', { quantity: 4 });
  const changed = (await admin('/api/admin/items/' + item.id)).data.item;
  assert.deepEqual(JSON.parse(changed.translations_json), translations);
  assert.equal((await admin('/api/admin/items/' + item.id, 'PATCH', { title: 'Новый калькулятор' })).status, 200);
  assert.equal((await admin('/api/admin/items/' + item.id)).data.item.translations_json, '{}');
});

test('translated student listings retain moderation and translated edits re-enter moderation', async t => {
  const app = await start(t);
  const student = app.client();
  const admin = await queueAdmin(app);
  await student('/api/auth/register', 'POST', newUser);
  const translations = { source: 'en', kk: { title: 'Штатив', description: 'Камераға арналған жиналмалы штатив.' }, ru: { title: 'Штатив', description: 'Складной штатив для камеры.' } };
  const created = await student('/api/items', 'POST', { ...newItem, translations });
  assert.equal(created.status, 201);
  const id = created.data.item.id;
  const queued = (await admin('/api/admin/listing-requests')).data.requests.find(row => row.id === id);
  assert.equal(catalogTitle(queued, 'kk'), 'Штатив');
  assert.equal((await decide(admin, id)).status, 200);
  const edit = await student('/api/items/' + id, 'PATCH', { translations: { ...translations, kk: { ...translations.kk, title: 'Камера штативі' } } });
  assert.equal(edit.status, 200);
  assert.equal(edit.data.item.publication_status, 'pending');
  assert.equal((await student('/api/items/' + id, 'PATCH', { translations: { source: 'xx' } })).status, 400);
});

test('translation provider receives only missing text, enforces byte cap and degrades safely', async t => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(new URL(url));
    return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: 'Translated text' } }) };
  };
  const draft = { title: 'Калькулятор', description: 'Калькулятор для учебных занятий. '.repeat(20), translations: { source: 'ru', en: { title: 'Calculator', description: 'Calculator for classes.' } } };
  const output = await translateDraft(draft, { fetchImpl });
  assert.equal(output.en.title, 'Calculator');
  assert.equal(output.kk.title, 'Translated text');
  assert.ok(calls.length > 2);
  assert.ok(calls.every(url => url.searchParams.get('langpair') === 'ru|kk' && Buffer.byteLength(url.searchParams.get('q')) <= 475));
  assert.ok(chunks('Ә'.repeat(900)).every(value => Buffer.byteLength(value) <= 475));
  await assert.rejects(translateDraft(draft, { fetchImpl: async () => { throw Error('network'); } }), { message: 'translation_failed' });
  const app = await start(t);
  assert.equal((await app.client()('/api/translate-item', 'POST', { ...draft, consent: true })).status, 401);
  const admin = await queueAdmin(app);
  assert.equal((await admin('/api/translate-item', 'POST', draft)).status, 400);
});

test('proofread dombra migration preserves the original and inventory across a restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ortaq-translations-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = join(directory, 'test.sqlite');
  const first = await start(t, filename);
  const admin = await queueAdmin(first);
  const created = await admin('/api/admin/items', 'POST', { ...newItem, title: dombra.title, description: dombra.description, quantity: 10 });
  assert.equal(created.status, 201);
  await first.close();
  const second = await start(t, filename);
  const item = (await second.client()('/api/items/' + created.data.item.id)).data.item;
  assert.equal(item.title, dombra.title);
  assert.equal(item.quantity, 10);
  assert.equal(catalogTitle(item, 'en'), 'Dombra');
  assert.match(catalogDescription(item, 'kk'), /Қазақтың дәстүрлі екі ішекті/);
  await second.close();
});

test('Gemini uses structured output for missing translations and preserves edited translations', async () => {
  const draft = { title: 'Микрофон', description: 'Микрофон для записи презентаций.', translations: { source: 'ru', en: { title: 'Microphone' } } };
  const data = { kk: { title: 'Микрофон', description: 'Таныстырылымдарды жазуға арналған микрофон.' }, en: { description: 'A microphone for recording presentations.' } };
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls++;
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(init.headers['x-goog-api-key'], 'mock-key-only');
    assert.equal(new URL(url).search, '');
    const request = JSON.parse(init.body);
    assert.equal(request.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(request.generationConfig.responseJsonSchema.properties.en.required, ['description']);
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(data) }] } }] }) };
  };
  const result = await translateDraft(draft, { geminiKey: 'mock-key-only', fetchImpl });
  assert.equal(calls, 1);
  assert.equal(result.en.title, 'Microphone');
  assert.equal(result.en.description, data.en.description);
  assert.equal(result.kk.description, data.kk.description);
  await assert.rejects(translateDraft(draft, { geminiKey: 'mock-key-only', fetchImpl: async () => ({ ok: false, status: 429 }) }), { message: 'translation_limit' });
});
