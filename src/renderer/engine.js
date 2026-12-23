// Database engines behind one interface: the built-in SQLite worker and remote PostgreSQL/MySQL connections in the main process.
import { buildScript } from '../shared/datasets.js';

const TIMEOUT = 12000;
let worker = null;
let seq = 0;
const pending = new Map();
const snapshots = new Map();
const datasetBytes = new Map();
let onStall = null;

function startWorker() {
  worker = new Worker('./worker.js');
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    clearTimeout(p.timer);
    data.ok ? p.resolve(data.value) : p.reject(new Error(data.error));
  };
  worker.onerror = e => { for (const p of pending.values()) p.reject(new Error(e.message || 'Engine error')); pending.clear(); };
}

function call(op, payload = {}, timeout = TIMEOUT) {
  if (!worker) startWorker();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = timeout ? setTimeout(() => { pending.delete(id); restart(); reject(new Error(`Stopped after ${timeout / 1000} s. A query that never ends (a recursive CTE without a stop, or a huge cross join) was cancelled. Changes since the last successful write are kept.`)); }, timeout) : null;
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, op, ...payload });
  });
}

async function restart() {
  if (worker) worker.terminate();
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Stopped.')); }
  pending.clear();
  startWorker();
  for (const [db, bytes] of snapshots) await call('load', { db, bytes: bytes.slice() }, 0).catch(() => {});
  if (onStall) onStall();
}

export const stopEngine = () => restart();
export const setStallHandler = fn => { onStall = fn; };

export async function datasetImage(id) {
  if (!datasetBytes.has(id)) {
    await call('load', { db: '__build', script: buildScript(id) }, 0);
    datasetBytes.set(id, await call('export', { db: '__build' }, 0));
    await call('close', { db: '__build' }, 0);
  }
  return datasetBytes.get(id);
}

const MUTATING = /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|VACUUM|REINDEX|ATTACH|DETACH|PRAGMA)\b/i;
const OPEN_TX = sql => /\b(BEGIN|SAVEPOINT)\b/i.test(sql) && !/\b(COMMIT|END|ROLLBACK|RELEASE)\b\s*;?\s*$/i.test(sql.trim());

export class SqliteEngine {
  constructor(handle, info) {
    this.handle = handle;
    this.kind = 'sqlite';
    this.dialect = 'sqlite';
    this.name = info.name;
    this.source = info.source;
    this.dataset = info.dataset || null;
    this.safe = false;
    this.local = true;
  }
  static async fromDataset(handle, ds) {
    const bytes = await datasetImage(ds.id);
    const e = new SqliteEngine(handle, { name: ds.name, source: 'builtin', dataset: ds.id });
    await e.load(bytes);
    return e;
  }
  static async fromBytes(handle, name, bytes, source = 'file') {
    const e = new SqliteEngine(handle, { name, source });
    await e.load(bytes);
    return e;
  }
  async load(bytes) {
    await call('load', { db: this.handle, bytes: bytes ? bytes.slice() : undefined }, 0);
    snapshots.set(this.handle, bytes ? bytes.slice() : new Uint8Array());
  }
  async run(sql, opts = {}) {
    const res = await call('run', { db: this.handle, sql, max: opts.max || 2000 }, opts.timeout ?? TIMEOUT);
    if (!opts.noSnapshot && MUTATING.test(sql) && !OPEN_TX(sql)) {
      try { snapshots.set(this.handle, await call('export', { db: this.handle })); } catch { }
    }
    return res;
  }
  schema() { return call('schema', { db: this.handle }); }
  export() { return call('export', { db: this.handle }); }
  async close() { snapshots.delete(this.handle); await call('close', { db: this.handle }).catch(() => {}); }
}

export class RemoteEngine {
  constructor(info, cfg) {
    this.id = info.id;
    this.kind = info.engine;
    this.dialect = info.dialect;
    this.name = info.name;
    this.version = info.version;
    this.source = 'remote';
    this.safe = cfg.safe !== false;
    this.cfg = { ...cfg, password: undefined };
    this.local = false;
  }
  static async connect(cfg) {
    const r = await window.ql.connect(cfg);
    if (!r.ok) throw new Error(r.error);
    return new RemoteEngine(r.value, cfg);
  }
  async run(sql, opts = {}) {
    const r = await window.ql.run(this.id, sql, { safe: this.safe, max: opts.max || 2000 });
    if (!r.ok) return { results: [], error: r.error, ms: 0 };
    return { results: r.value.results, error: null, ms: r.value.ms };
  }
  async schema() {
    const r = await window.ql.schema(this.id);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  }
  async close() { await window.ql.close(this.id); }
}

export function lastResultSet(res) {
  const sets = (res.results || []).filter(r => r.columns);
  return sets.length ? sets[sets.length - 1] : null;
}

export async function sampleTables(engine, schema, maxTables = 14) {
  const { qname } = await import('../shared/compile.js');
  const out = {};
  for (const t of schema.tables.filter(x => !x.view).slice(0, maxTables)) {
    const res = await engine.run(`SELECT * FROM ${qname(t.name, engine.dialect)} LIMIT 60`, { noSnapshot: true, max: 60 });
    const set = lastResultSet(res);
    if (set) out[t.name] = { columns: set.columns, rows: set.rows };
  }
  return out;
}
