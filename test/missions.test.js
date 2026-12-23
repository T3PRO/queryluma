import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { buildScript, DATASETS } from '../src/shared/datasets.js';
import { MISSIONS } from '../src/shared/missions.js';
import { CONCEPTS, conceptById } from '../src/shared/concepts.js';
import { compare, mustUseMissing } from '../src/shared/check.js';
import { splitStatements } from '../src/shared/sqltext.js';

const SQL = await initSqlJs();
const bytes = {};
for (const d of DATASETS) {
  for (const reverse of [false, true]) {
    const db = new SQL.Database();
    db.exec(buildScript(d.id, { reverse }));
    bytes[d.id + (reverse ? ':r' : '')] = db.export();
    db.close();
  }
}
const open = key => new SQL.Database(bytes[key]);

function run(db, sql) {
  let last = null;
  for (const s of splitStatements(sql)) {
    const r = db.exec(s);
    if (r.length) last = { columns: r.at(-1).columns, rows: r.at(-1).values };
  }
  return last;
}
function expected(m, key) {
  const db = open(key);
  try {
    if (m.type === 'write') {
      run(db, m.sql);
      return [].concat(m.check).map(q => run(db, q));
    }
    return [run(db, m.sql)];
  } finally { db.close(); }
}

test('datasets are identical in both insertion orders', () => {
  for (const d of DATASETS) {
    const a = open(d.id), b = open(d.id + ':r');
    const tables = a.exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")[0]?.values.map(r => r[0]) || [];
    for (const t of tables) {
      const x = a.exec(`SELECT * FROM ${t} ORDER BY 1, 2`)[0], y = b.exec(`SELECT * FROM ${t} ORDER BY 1, 2`)[0];
      assert.deepEqual(x, y, `${d.id}.${t}`);
    }
  }
});

test('mission ids are unique and concepts exist', () => {
  const ids = new Set();
  for (const m of MISSIONS) {
    assert.ok(!ids.has(m.id), m.id);
    ids.add(m.id);
    for (const c of m.c) assert.ok(conceptById(c), `${m.id} → ${c}`);
    assert.equal(m.hints.length, 3, m.id);
  }
  for (const c of CONCEPTS) assert.ok(MISSIONS.some(m => m.c.includes(c.id)), `no mission for ${c.id}`);
});

for (const m of MISSIONS) {
  test(`mission ${m.id} solution runs and is deterministic`, () => {
    const a = expected(m, m.db), b = expected(m, m.db + ':r');
    for (let i = 0; i < a.length; i++) {
      assert.ok(a[i], `${m.id}: no result`);
      assert.ok(a[i].rows.length > 0, `${m.id}: empty result`);
      const res = compare(b[i], a[i], { ordered: m.ordered || m.type === 'write', names: m.names });
      assert.ok(res.ok, `${m.id}: differs with reversed rows: ${res.reason}`);
    }
    if (m.type === 'write') {
      const db = open(m.db);
      let before;
      try { before = [].concat(m.check).map(q => { try { return run(db, q); } catch { return null; } }); } finally { db.close(); }
      const changed = a.some((r, i) => !before[i] || !compare(before[i], r, { ordered: true }).ok);
      assert.ok(changed, `${m.id}: check result does not change`);
    }
    if (m.mustUse) assert.deepEqual(mustUseMissing(m.sql, m.mustUse), []);
  });
  if (m.type === 'repair') {
    test(`mission ${m.id} starter is broken`, () => {
      const want = expected(m, m.db)[0];
      const db = open(m.db);
      let got = null, err = null;
      try { got = run(db, m.starter); } catch (e) { err = e; } finally { db.close(); }
      assert.ok(err || !compare(got, want, { ordered: m.ordered }).ok, `${m.id}: starter already passes`);
    });
  }
}
