import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// A transaction owns both its connection and the queue until commit/rollback.
// AsyncLocalStorage keeps unrelated HTTP requests out of that transaction.
const localQueues = new Map();
function queue() {
  let tail = Promise.resolve();
  return work => {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  };
}

function encode(value) {
  if (value === null) return { type: 'null' };
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { type: 'blob', base64: Buffer.from(value).toString('base64') };
  if (typeof value === 'string') return { type: 'text', value };
  if (typeof value === 'bigint' || Number.isSafeInteger(value)) return { type: 'integer', value: String(value) };
  if (typeof value === 'number' && Number.isFinite(value)) return { type: 'float', value };
  throw new TypeError('Unsupported SQL argument');
}
function decode(value) {
  if (value.type === 'null') return null;
  if (value.type === 'blob') return Buffer.from(value.base64, 'base64');
  if (value.type === 'integer' || value.type === 'float') return Number(value.value);
  return value.value;
}
function endpoint(value) {
  const url = new URL(value.replace(/^libsql:/, 'https:'));
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.turso.io') || url.username || url.password || url.search || url.hash) {
    throw new Error('TURSO_DATABASE_URL must be a secure Turso database URL.');
  }
  return new URL('/v2/pipeline', url).href;
}

export function tursoEngine({ url, authToken, fetchImpl = fetch }) {
  const initialUrl = endpoint(url);
  if (!authToken) throw new Error('TURSO_AUTH_TOKEN is required.');
  async function execute(sql, args = [], session) {
    const connection = session || { url: initialUrl, baton: null };
    const requests = [];
    if (!connection.baton) requests.push({ type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON' } });
    const resultIndex = requests.length;
    requests.push({ type: 'execute', stmt: { sql, args: args.map(encode), want_rows: true } });
    if (!session) requests.push({ type: 'close' });
    let response;
    try {
      response = await fetchImpl(connection.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ baton: connection.baton, requests }),
      });
    } catch {
      // Never attach headers, tokens, URL, response bodies or a credential-bearing cause.
      throw new Error('Turso request failed; transaction outcome may be unknown.');
    }
    if (!response.ok) throw new Error(`Turso request failed (HTTP ${response.status}).`);
    const data = await response.json();
    connection.baton = data.baton;
    if (data.base_url) connection.url = endpoint(data.base_url);
    const pragmaError = resultIndex && data.results?.[0]?.type === 'error';
    const result = data.results?.[pragmaError ? 0 : resultIndex];
    if (result?.type === 'error') {
      const error = new Error('Database statement failed.');
      error.code = result.error?.code || 'DATABASE_ERROR';
      throw error;
    }
    if (result?.type !== 'ok' || !result.response?.result) throw new Error('Invalid Turso response.');
    if (session && !connection.baton && !/^(COMMIT|ROLLBACK)$/i.test(sql.trim())) throw new Error('Turso transaction connection was closed.');
    const raw = result.response.result;
    return {
      rows: raw.rows.map(row => Object.fromEntries(raw.cols.map((col, i) => [col.name, decode(row[i])]))),
      changes: raw.affected_row_count, lastInsertRowid: raw.last_insert_rowid == null ? null : Number(raw.last_insert_rowid),
    };
  }
  return {
    execute,
    async begin() {
      // Only retry acquiring a write lock. Never retry a statement or uncertain commit.
      for (let attempt = 0; ; attempt++) {
        const session = { url: initialUrl, baton: null };
        try { await execute('BEGIN IMMEDIATE', [], session); return session; }
        catch (error) {
          await this.release(session).catch(() => {});
          if (!/SQLITE_BUSY/.test(error.code || '') || attempt >= 4) throw error;
          await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
        }
      }
    },
    async release(session) {
      if (!session.baton) return;
      await fetchImpl(session.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ baton: session.baton, requests: [{ type: 'close' }] }),
      });
      session.baton = null;
    },
    close() {},
  };
}

export function database({ filename = ':memory:', url, authToken, fetchImpl } = {}) {
  let engine, schedule;
  if (url) {
    engine = tursoEngine({ url, authToken, fetchImpl }); schedule = queue();
  } else {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
    const sqlite = new DatabaseSync(filename);
    sqlite.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    engine = {
      async execute(sql, args = []) {
        const stmt = sqlite.prepare(sql);
        if (stmt.columns().length) return { rows: stmt.all(...args).map(row => ({ ...row })) };
        return { rows: [], ...stmt.run(...args) };
      },
      async begin() { sqlite.exec('BEGIN IMMEDIATE'); return {}; },
      async release() {}, close() { sqlite.close(); },
    };
    if (filename === ':memory:') schedule = queue();
    else { if (!localQueues.has(filename)) localQueues.set(filename, queue()); schedule = localQueues.get(filename); }
  }
  const context = new AsyncLocalStorage();
  const execute = (sql, args = []) => {
    const session = context.getStore();
    return session ? Promise.resolve().then(() => engine.execute(sql, args, session)) : schedule(() => engine.execute(sql, args));
  };
  const db = {
    prepare(sql) {
      return {
        all: async (...args) => (await execute(sql, args)).rows,
        get: async (...args) => (await execute(sql, args)).rows[0],
        run: (...args) => execute(sql, args),
      };
    },
    // Schema contains simple DDL only; execute each statement and stop on errors.
    async exec(sql) {
      for (const part of sql.replace(/^--.*$/gm, '').split(';').map(value => value.trim()).filter(Boolean)) await execute(part);
    },
    transaction(work) {
      if (context.getStore()) throw new Error('Nested transactions are not supported.');
      return schedule(async () => {
        const session = await engine.begin();
        try {
          return await context.run(session, async () => {
            try {
              const value = await work();
              await engine.execute('COMMIT', [], session);
              return value;
            } catch (error) {
              await engine.execute('ROLLBACK', [], session).catch(() => {});
              throw error;
            }
          });
        } finally { await engine.release(session).catch(() => {}); }
      });
    },
    close: () => schedule(() => engine.close()),
  };
  return db;
}
