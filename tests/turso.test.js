import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.js';
import { tursoEngine, database } from '../server/storage.js';

// Exercise the actual HTTP adapter against SQLite through Hrana-shaped responses.
// This checks protocol behavior locally; live Turso acceptance remains a separate check.
async function bridge(t) {
  const directory = await mkdtemp(join(tmpdir(), 'borrowbox-http-'));
  const file = join(directory, 'remote.sqlite');
  const streams = new Map(), calls = [];
  t.after(async () => { for (const db of streams.values()) db.close(); await rm(directory, { recursive: true, force: true }); });
  const encode = value => value === null ? { type: 'null' } : value instanceof Uint8Array
    ? { type: 'blob', base64: Buffer.from(value).toString('base64') }
    : { type: typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'float') : 'text', value: String(value) };
  const decode = arg => arg.type === 'null' ? null : arg.type === 'blob' ? Buffer.from(arg.base64, 'base64')
    : ['integer','float'].includes(arg.type) ? Number(arg.value) : arg.value;
  const fetchImpl = async (url, options) => {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(new URL(url).protocol, 'https:');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const input = JSON.parse(options.body);
    let db;
    if (input.baton) {
      assert.ok(streams.has(input.baton), 'must use latest baton');
      db = streams.get(input.baton); streams.delete(input.baton);
    } else {
      db = new DatabaseSync(file); db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=0;');
    }
    let closed = false;
    const results = [];
    for (const request of input.requests) {
      if (request.type === 'close') { db.close(); closed = true; results.push({ type: 'ok', response: { type: 'close' } }); continue; }
      const { sql, args = [] } = request.stmt;
      assert.doesNotMatch(sql, /PRAGMA\s+(journal_mode|user_version\s*=)/i, 'Turso manages database header pragmas');
      calls.push({ sql, baton: input.baton });
      try {
        const stmt = db.prepare(sql), values = args.map(decode);
        let result;
        if (stmt.columns().length) result = { cols: stmt.columns().map(col => ({ name: col.name })), rows: stmt.all(...values).map(row => Object.values(row).map(encode)), affected_row_count: 0, last_insert_rowid: null };
        else { const info = stmt.run(...values); result = { cols: [], rows: [], affected_row_count: info.changes, last_insert_rowid: String(info.lastInsertRowid) }; }
        results.push({ type: 'ok', response: { type: 'execute', result } });
      } catch (error) {
        results.push({ type: 'error', error: { code: error.errcode === 5 ? 'SQLITE_BUSY' : error.errcode === 19 ? 'SQLITE_CONSTRAINT' : error.code, message: error.message } });
      }
    }
    const baton = closed ? null : randomUUID();
    if (baton) streams.set(baton, db);
    return new Response(JSON.stringify({ baton, base_url: 'https://test-node.turso.io', results }), { status: 200 });
  };
  return { fetchImpl, calls, streams };
}

test('Turso HTTP: two app connections serialize overlapping approvals; photos, history and reviews persist', async t => {
  const remote = await bridge(t);
  const options = { databaseUrl: 'libsql://test.turso.io', databaseAuthToken: 'test-token', fetchImpl: remote.fetchImpl };
  const apps = [];
  async function start() {
    const app = await createApp(options); apps.push(app);
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const client = () => {
      let cookie = '';
      return async (path, method = 'GET', body) => {
        const response = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`, {
          method, headers: { Cookie: cookie, 'Content-Type': 'application/json', Connection: 'close' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        return { status: response.status, data: response.headers.get('content-type')?.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
      };
    };
    return { ...app, client };
  }
  t.after(async () => { for (const app of apps) { await new Promise(resolve => app.server.close(resolve)); await app.db.close(); } });
  const a = await start(), b = await start();
  const owner = a.client(), borrower = a.client(), otherOwnerConnection = b.client();
  const ownerCredentials = { email: randomUUID() + '@example.test', password: randomUUID() };
  const borrowerCredentials = { email: randomUUID() + '@example.test', password: randomUUID() };
  const registeredOwner = await owner('/api/auth/register', 'POST', { name: 'Student owner', ...ownerCredentials });
  assert.equal(registeredOwner.status, 201);
  assert.equal((await borrower('/api/auth/register', 'POST', { name: 'Student borrower', ...borrowerCredentials })).status, 201);
  assert.equal((await otherOwnerConnection('/api/auth/login', 'POST', ownerCredentials)).status, 200);
  await a.db.prepare('UPDATE items SET owner_id = ? WHERE id = 1').run(registeredOwner.data.user.id);
  const today = new Date().toISOString().slice(0,10);
  const bookingIds = [];
  for (let i=0;i<2;i++) {
    const response = await borrower('/api/bookings','POST',{ item_id:1,start_date:today,end_date:today });
    assert.equal(response.status,201);bookingIds.push(response.data.booking.id);
  }
  const approvals = await Promise.all([
    owner(`/api/bookings/${bookingIds[0]}`,'PATCH',{status:'approved'}),
    otherOwnerConnection(`/api/bookings/${bookingIds[1]}`,'PATCH',{status:'approved'}),
  ]);
  assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
  assert.equal((await a.db.prepare('SELECT count(*) AS n FROM booking_events').get()).n,3);
  const winner = bookingIds[approvals.findIndex(r=>r.status===200)];
  for(const status of ['borrowed','returned']) assert.equal((await owner(`/api/bookings/${winner}`,'PATCH',{status})).status,200);
  assert.equal((await borrower(`/api/bookings/${winner}/review`,'POST',{rating:5,comment:'Checked through HTTP.'})).status,201);
  const imageData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const created=await owner('/api/items','POST',{title:'HTTP photo test',description:'A test listing with a persistent database photo.',category_id:1,location_id:1,condition:'good',max_days:2,imageData});
  assert.equal(created.status,201);
  assert.ok((await owner(created.data.item.photo_url)).data.equals(Buffer.from(imageData.split(',')[1],'base64')));
  const reopened=await start();
  assert.equal((await reopened.client()(`/api/items/1/reviews`)).data.reviews[0].rating,5);
  const guest = reopened.client();
  assert.equal((await guest(created.data.item.photo_url)).status, 404);
  const admin = reopened.client();
  const adminCredentials = { email: randomUUID() + '@example.test', password: randomUUID() };
  const registeredAdmin = await admin('/api/auth/register', 'POST', { name: 'Campus moderator', ...adminCredentials });
  assert.equal(registeredAdmin.status, 201);
  await reopened.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(registeredAdmin.data.user.id);
  const queue = await admin('/api/admin/listing-requests');
  assert.equal(queue.status, 200);
  const request = queue.data.requests.find(entry => entry.id === created.data.item.id);
  assert.ok(request);
  const reviewed = await admin('/api/admin/listing-requests/' + request.id, 'PATCH', {
    status: 'approved', revision: request.revision,
  });
  assert.equal(reviewed.status, 200);
  const publicPhoto = await guest(created.data.item.photo_url);
  assert.equal(publicPhoto.status, 200);
  assert.ok(publicPhoto.data.equals(Buffer.from(imageData.split(',')[1], 'base64')));
  const adminB = b.client();
  assert.equal((await adminB('/api/auth/login', 'POST', adminCredentials)).status, 200);
  const stock = await admin('/api/admin/items', 'POST', {
    title: 'Campus test stock', description: 'Two physical copies for student projects.',
    category_id: 1, location_id: 1, condition: 'new', quantity: 2, max_days: 3,
  });
  assert.equal(stock.status, 201);
  const future = new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10);
  const campusBookings = [];
  for (const student of [owner, borrower, owner]) {
    const response = await student('/api/bookings', 'POST', { item_id: stock.data.item.id, start_date: future, end_date: future });
    assert.equal(response.status, 201);
    campusBookings.push(response.data.booking.id);
  }
  const stockApprovals = await Promise.all(campusBookings.map((id, index) =>
    (index === 1 ? adminB : admin)('/api/bookings/' + id, 'PATCH', { status: 'approved' })));
  assert.deepEqual(stockApprovals.map(result => result.status).sort(), [200, 200, 409]);
  assert.deepEqual(stockApprovals.filter(result => result.status === 200).map(result => result.data.booking.unit_number).sort(), [1, 2]);

  assert.equal((await reopened.db.prepare('PRAGMA foreign_key_check').all()).length,0);
  assert.equal(remote.streams.size,0,'all streams closed');
  assert.ok(remote.calls.some(call=>call.sql==='BEGIN IMMEDIATE'));
  assert.ok(remote.calls.some(call=>call.sql==='ROLLBACK'));
});

test('Turso transaction context excludes unrelated work and rolls back failed writes', async t => {
  const remote = await bridge(t);
  const db = database({url:'libsql://test.turso.io',authToken:'test-token',fetchImpl:remote.fetchImpl});
  t.after(()=>db.close());
  await db.exec('CREATE TABLE sample (id INTEGER PRIMARY KEY, value TEXT)');
  let entered, release;
  const started=new Promise(resolve=>{entered=resolve;});
  const pause=new Promise(resolve=>{release=resolve;});
  const tx=db.transaction(async()=>{
    await db.prepare('INSERT INTO sample VALUES (1, ?)').run('must roll back');
    entered(); await pause; throw new Error('expected rollback');
  });
  const rejected=assert.rejects(tx,/expected rollback/);
  await started;
  const unrelated=db.prepare('INSERT INTO sample VALUES (2, ?)').run('must survive');
  release(); await rejected; await unrelated;
  assert.deepEqual(await db.prepare('SELECT id,value FROM sample').all(),[{id:2,value:'must survive'}]);
  assert.equal(remote.streams.size,0);
});

test('Turso rejects unsafe endpoints and reports HTTP/SQL failures without exposing credentials', async () => {
  assert.throws(()=>tursoEngine({url:'http://example.com',authToken:'secret'}),/secure Turso/);
  for(const fetchImpl of [async()=>new Response('sensitive body',{status:401}),async()=>{throw new Error('secret-token');}]) {
    const engine=tursoEngine({url:'libsql://test.turso.io',authToken:'secret-token',fetchImpl});
    await assert.rejects(engine.execute('SELECT 1'),error=>!error.message.includes('secret')&&!error.cause);
  }
  const engine=tursoEngine({url:'libsql://test.turso.io',authToken:'secret-token',fetchImpl:async()=>new Response(JSON.stringify({results:[{type:'error',error:{code:'SQLITE_CONSTRAINT',message:'secret-token'}}]}))});
  await assert.rejects(engine.execute('SELECT 1'),error=>error.code==='SQLITE_CONSTRAINT'&&!error.message.includes('secret'));
});
