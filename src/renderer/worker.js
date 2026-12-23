// SQLite engine (sql.js) in a worker, so a runaway query can be stopped by ending the worker.
import initSqlJs from 'sql.js/dist/sql-wasm-browser.js';

const ready = initSqlJs({ locateFile: () => './sql-wasm-browser.wasm' });
const dbs = new Map();

function cell(v) {
  if (v instanceof Uint8Array) return `<${v.length} bytes>`;
  return v;
}

function run(db, sql, max) {
  const results = [];
  let error = null;
  const started = performance.now();
  try {
    for (const stmt of db.iterateStatements(sql)) {
      const text = stmt.getSQL();
      const columns = stmt.getColumnNames();
      const rows = [];
      let total = 0;
      const cap = max * 50;
      while (stmt.step()) {
        total++;
        if (rows.length < max) rows.push(stmt.get().map(cell));
        if (total >= cap) break;
      }
      stmt.free();
      if (columns.length) results.push({ sql: text, columns, rows, total, truncated: total > rows.length, capped: total >= cap });
      else results.push({ sql: text, command: (text.trim().match(/^\w+/) || [''])[0].toUpperCase(), changes: db.getRowsModified() });
    }
  } catch (e) {
    error = String(e && e.message || e);
  }
  return { results, error, ms: performance.now() - started };
}

function schema(db) {
  const q = sql => { const r = db.exec(sql); return r.length ? r[0].values : []; };
  const tables = q("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
  return {
    tables: tables.map(([name, type]) => {
      const esc = name.replace(/'/g, "''");
      const cols = q(`SELECT name, type, pk, "notnull" FROM pragma_table_info('${esc}') ORDER BY cid`).map(([n, t, pk, nn]) => ({ name: n, type: t || '', pk: pk > 0, nullable: !nn }));
      const pkCol = (cols.find(c => c.pk) || {}).name;
      const fks = q(`SELECT "from", "table", "to" FROM pragma_foreign_key_list('${esc}')`).map(([from, table, to]) => ({ from, table, to: to || null }));
      let rows = null;
      try { rows = type === 'table' ? q(`SELECT COUNT(*) FROM "${name.replace(/"/g, '""')}"`)[0][0] : null; } catch { rows = null; }
      return { name, view: type === 'view', rows, columns: cols, fks, pk: pkCol };
    }),
  };
}

self.onmessage = async ({ data }) => {
  const { id, op } = data;
  try {
    const SQL = await ready;
    let value = null;
    if (op === 'load') {
      if (dbs.has(data.db)) dbs.get(data.db).close();
      const db = new SQL.Database(data.bytes || undefined);
      if (data.script) db.exec(data.script);
      dbs.set(data.db, db);
      value = true;
    } else {
      const db = dbs.get(data.db);
      if (!db) throw new Error(`Database ${data.db} is not open.`);
      if (op === 'run') value = run(db, data.sql, data.max || 2000);
      else if (op === 'export') value = db.export();
      else if (op === 'schema') value = schema(db);
      else if (op === 'close') { db.close(); dbs.delete(data.db); value = true; }
      else throw new Error('Unknown op ' + op);
    }
    self.postMessage({ id, ok: true, value }, value instanceof Uint8Array ? [value.buffer] : []);
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message || e) });
  }
};
