// PostgreSQL and MySQL connections for the main process. SAFE mode runs every statement in a read-only transaction and rejects writes up front.
const pg = require('pg');
const mysql = require('mysql2/promise');

const sqltext = require('../../bundle/sqltext.cjs');

const conns = new Map();
let nextId = 1;

const RAW_TYPES = new Set([1082, 1083, 1114, 1184, 1266, 1186]);
const int8 = v => { const n = Number(v); return Number.isSafeInteger(n) ? n : v; };
const pgTypes = { getTypeParser: (oid, format) => (RAW_TYPES.has(oid) ? v => v : oid === 20 ? int8 : pg.types.getTypeParser(oid, format)) };

function cell(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : String(v);
  if (Buffer.isBuffer(v)) return `<${v.length} bytes>`;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

function shape(columns, rows, max) {
  const total = rows.length;
  return { columns, rows: rows.slice(0, max).map(r => r.map(cell)), total, truncated: total > max };
}

async function connect(cfg) {
  const engine = cfg.engine === 'mysql' ? 'mysql' : 'postgres';
  const id = String(nextId++);
  if (engine === 'postgres') {
    const client = new pg.Client({
      host: cfg.host || 'localhost', port: Number(cfg.port) || 5432, user: cfg.user || undefined, password: cfg.password || undefined,
      database: cfg.database || undefined, ssl: cfg.ssl ? { rejectUnauthorized: true } : false, connectionTimeoutMillis: 10000, types: pgTypes,
      application_name: 'queryluma',
    });
    await client.connect();
    client.on('error', () => {});
    await client.query('SET statement_timeout = 30000');
    const v = await client.query('SELECT current_database() AS db, version() AS v');
    conns.set(id, { engine, client, cfg });
    return { id, engine, dialect: 'postgres', name: v.rows[0].db, version: String(v.rows[0].v).split(',')[0] };
  }
  const client = await mysql.createConnection({
    host: cfg.host || 'localhost', port: Number(cfg.port) || 3306, user: cfg.user || undefined, password: cfg.password || undefined,
    database: cfg.database || undefined, ssl: cfg.ssl ? { rejectUnauthorized: true } : undefined, connectTimeout: 10000, dateStrings: true,
    supportBigNumbers: true, bigNumberStrings: true, multipleStatements: false,
  });
  client.on('error', () => {});
  const [rows] = await client.query('SELECT DATABASE() AS db, VERSION() AS v');
  conns.set(id, { engine, client, cfg });
  return { id, engine, dialect: 'mysql', name: rows[0].db || '(no database)', version: 'MySQL ' + rows[0].v };
}

async function run(id, sql, opts = {}) {
  const c = conns.get(id);
  if (!c) throw new Error('Connection closed. Connect again.');
  const max = opts.max || 2000;
  const { splitStatements, isReadOnly, firstKeyword } = sqltext;
  const statements = splitStatements(sql);
  if (opts.safe && !isReadOnly(sql)) {
    const bad = statements.map(firstKeyword).find(k => !['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'VALUES', 'TABLE'].includes(k));
    throw new Error(`SAFE MODE blocks ${bad ? bad + ' statements' : 'statements that change data'} on this connection. Turn SAFE MODE off in the database panel to write.`);
  }
  const out = [];
  const started = Date.now();
  if (c.engine === 'postgres') {
    if (opts.safe) await c.client.query('BEGIN READ ONLY');
    try {
      const res = await c.client.query({ text: sql, rowMode: 'array' });
      const list = Array.isArray(res) ? res : [res];
      list.forEach((r, i) => {
        const cols = (r.fields || []).map(f => f.name);
        if (cols.length) out.push({ sql: statements[i] || sql, ...shape(cols, r.rows || [], max) });
        else out.push({ sql: statements[i] || sql, command: r.command, changes: r.rowCount });
      });
    } finally {
      if (opts.safe) await c.client.query('ROLLBACK').catch(() => {});
    }
  } else {
    if (opts.safe) await c.client.query('START TRANSACTION READ ONLY');
    try {
      for (const s of statements) {
        const [rows, fields] = await c.client.query({ sql: s, rowsAsArray: true });
        if (Array.isArray(rows) && fields) out.push({ sql: s, ...shape(fields.map(f => f.name), rows, max) });
        else out.push({ sql: s, command: firstKeyword(s), changes: rows && rows.affectedRows });
      }
    } finally {
      if (opts.safe) await c.client.query('ROLLBACK').catch(() => {});
    }
  }
  return { results: out, ms: Date.now() - started };
}

async function q(c, sql) {
  if (c.engine === 'postgres') return (await c.client.query(sql)).rows;
  return (await c.client.query(sql))[0];
}

async function schema(id) {
  const c = conns.get(id);
  if (!c) throw new Error('Connection closed.');
  const tables = new Map();
  const key = (s, t) => (s && s !== 'public' ? `${s}.${t}` : t);
  if (c.engine === 'postgres') {
    const cols = await q(c, `SELECT c.table_schema s, c.table_name t, c.column_name n, c.data_type ty, c.is_nullable nl, tb.table_type tt
      FROM information_schema.columns c JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
      WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema') AND c.table_schema NOT LIKE 'pg_toast%'
      ORDER BY c.table_schema, c.table_name, c.ordinal_position`);
    for (const r of cols) {
      const k = key(r.s, r.t);
      if (!tables.has(k)) { if (tables.size >= 400) continue; tables.set(k, { name: k, view: r.tt !== 'BASE TABLE', rows: null, columns: [], fks: [] }); }
      tables.get(k).columns.push({ name: r.n, type: r.ty, pk: false, nullable: r.nl === 'YES' });
    }
    const pks = await q(c, `SELECT kcu.table_schema s, kcu.table_name t, kcu.column_name n FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name
      WHERE tc.constraint_type = 'PRIMARY KEY'`);
    for (const r of pks) { const t = tables.get(key(r.s, r.t)); const col = t && t.columns.find(x => x.name === r.n); if (col) col.pk = true; }
    const fks = await q(c, `SELECT ns.nspname s, cl.relname t, att.attname f, fns.nspname rs, fcl.relname rt, fatt.attname tc
      FROM pg_constraint con JOIN pg_class cl ON cl.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_class fcl ON fcl.oid = con.confrelid JOIN pg_namespace fns ON fns.oid = fcl.relnamespace
      JOIN LATERAL unnest(con.conkey, con.confkey) AS k(a, b) ON true
      JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k.a
      JOIN pg_attribute fatt ON fatt.attrelid = con.confrelid AND fatt.attnum = k.b
      WHERE con.contype = 'f' AND ns.nspname NOT IN ('pg_catalog', 'information_schema')`);
    for (const r of fks) { const t = tables.get(key(r.s, r.t)); if (t) t.fks.push({ from: r.f, table: key(r.rs, r.rt), to: r.tc }); }
    const est = await q(c, `SELECT n.nspname s, c.relname t, c.reltuples::bigint r FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema')`);
    for (const r of est) { const t = tables.get(key(r.s, r.t)); if (t) t.rows = Math.max(0, Number(r.r)); }
  } else {
    const cols = await q(c, `SELECT c.TABLE_NAME t, c.COLUMN_NAME n, c.DATA_TYPE ty, c.IS_NULLABLE nl, c.COLUMN_KEY k, tb.TABLE_TYPE tt, tb.TABLE_ROWS r
      FROM information_schema.COLUMNS c JOIN information_schema.TABLES tb ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = DATABASE() ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`);
    for (const r of cols) {
      if (!tables.has(r.t)) { if (tables.size >= 400) continue; tables.set(r.t, { name: r.t, view: r.tt !== 'BASE TABLE', rows: r.r === null ? null : Number(r.r), columns: [], fks: [] }); }
      tables.get(r.t).columns.push({ name: r.n, type: r.ty, pk: r.k === 'PRI', nullable: r.nl === 'YES' });
    }
    const fks = await q(c, `SELECT TABLE_NAME t, COLUMN_NAME f, REFERENCED_TABLE_NAME rt, REFERENCED_COLUMN_NAME tc FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`);
    for (const r of fks) { const t = tables.get(r.t); if (t) t.fks.push({ from: r.f, table: r.rt, to: r.tc }); }
  }
  return { tables: [...tables.values()] };
}

async function close(id) {
  const c = conns.get(id);
  conns.delete(id);
  if (c) await c.client.end().catch(() => {});
}

async function closeAll() {
  await Promise.all([...conns.keys()].map(close));
}

module.exports = { connect, run, schema, close, closeAll };
