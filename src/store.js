/* One storage API, two drivers.
   - SQLite (default, zero setup): node:sqlite, synchronous, wrapped so callers can await.
   - Postgres (when DATABASE_URL is set): pg pool, placeholders converted from ? to $n.
   prepare(sql) is always synchronous and returns {get, all, run}; each method returns
   a promise in both modes, so `await store.prepare(sql).get(a, b)` works everywhere. */

function toPg(sql) {
  let i = 0;
  return String(sql).replace(/\?/g, () => '$' + (++i));
}

function createStore(options = {}) {
  const url = options.databaseUrl ?? process.env.DATABASE_URL ?? '';
  if (url) {
    const { Pool } = require('pg');
    const local = /localhost|127\.0\.0\.1/.test(url);
    const pool = options.pool || new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX || 5),
      ssl: local || options.noSsl ? false : { rejectUnauthorized: false }
    });
    return {
      mode: 'postgres',
      pool,
      prepare(sql) {
        const text = toPg(sql);
        return {
          get: (...p) => pool.query(text, p).then(r => r.rows[0]),
          all: (...p) => pool.query(text, p).then(r => r.rows),
          run: (...p) => pool.query(text, p).then(r => ({ changes: r.rowCount }))
        };
      },
      exec: sql => pool.query(sql).then(() => undefined),
      close: () => pool.end()
    };
  }
  const { DatabaseSync } = require('node:sqlite');
  const db = options.sqlite || new DatabaseSync(options.sqlitePath || ':memory:');
  return {
    mode: 'sqlite',
    raw: db,
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        get: (...p) => Promise.resolve(stmt.get(...p)),
        all: (...p) => Promise.resolve(stmt.all(...p)),
        run: (...p) => Promise.resolve(stmt.run(...p))
      };
    },
    exec: sql => Promise.resolve(db.exec(sql)),
    close: () => Promise.resolve(db.close())
  };
}

module.exports = { createStore };
