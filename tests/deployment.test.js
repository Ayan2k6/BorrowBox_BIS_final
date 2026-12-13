import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { runtimeConfig } from '../server/config.js';
import { seedDatabase } from '../server/db.js';
import { hashPassword, startSession } from '../server/auth.js';

test('deployment reads host, port and persistent database path, retaining local defaults', () => {
  const remote = { TURSO_DATABASE_URL: 'libsql://borrowbox-test.turso.io', TURSO_AUTH_TOKEN: 'test-only' };
  assert.equal(runtimeConfig({}).host, '127.0.0.1');
  assert.equal(runtimeConfig({ ...remote, IP: '127.1.2.3', PORT: '8100', NODE_ENV: 'production' }).host, '127.1.2.3');
  assert.equal(runtimeConfig({ HOST: '0.0.0.0', PORT: '8100' }).port, 8100);
  assert.equal(runtimeConfig({ ...remote, NODE_ENV: 'production' }).demo, false);
  assert.equal(runtimeConfig({ ...remote, NODE_ENV: 'production' }).host, '0.0.0.0');
  assert.throws(() => runtimeConfig({ NODE_ENV: 'production' }), /TURSO/);
  assert.match(runtimeConfig({ DATABASE_PATH: 'persistent/public.sqlite' }).databasePath, /public.sqlite$/);
  assert.throws(() => runtimeConfig({ PORT: 'bad' }));
});

test('public mode seeds reference data only and repeated initialization is idempotent', async () => {
  const { db, server } = await createApp({ demo: false });
  try {
    assert.equal((await db.prepare('SELECT count(*) AS n FROM categories').get()).n, 5);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM locations').get()).n, 4);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM users').get()).n, 0);
    assert.equal((await db.prepare('SELECT count(*) AS n FROM items').get()).n, 0);
    await seedDatabase(db, hashPassword, { demo: false });
    assert.equal((await db.prepare('SELECT count(*) AS n FROM users').get()).n, 0);
  } finally { server.close(); (await db.close()); }
});

test('production sessions require HTTPS even without COOKIE_SECURE setting', async () => {
  const { db, server } = await createApp();
  const old = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    let cookie;
    (await startSession(db, { setHeader: (_name, value) => { cookie = value; } }, 1));
    assert.match(cookie, /; Secure$/);
  } finally {
    if (old === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = old;
    server.close(); (await db.close());
  }
});
