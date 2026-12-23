import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { buildScript } from '../src/shared/datasets.js';
import { newQuery, addClause, T, compile, warnings, readout, pipeline, canAdd, family, qi, needsComma } from '../src/shared/compile.js';
import { topLevelClauses, splitStatements, isReadOnly, formatSql } from '../src/shared/sqltext.js';
import { generateOps } from '../src/shared/generate.js';
import { compare } from '../src/shared/check.js';
import { orderDrill, recallDrill } from '../src/shared/drills.js';
import { MISSIONS } from '../src/shared/missions.js';
import { emptyProgress, recordMission, rankOf, mastery, streak } from '../src/shared/progress.js';

const SQL = await initSqlJs();
const market = new SQL.Database();
market.exec(buildScript('market'));

test('select with auto commas, where, group, order, limit', () => {
  const q = newQuery();
  const sel = addClause(q, 'SELECT').clause;
  const from = addClause(q, 'FROM').clause;
  addClause(q, 'LIMIT').clause.limit = '3';
  const ord = addClause(q, 'ORDERBY').clause;
  const grp = addClause(q, 'GROUPBY').clause;
  const where = addClause(q, 'WHERE').clause;
  from.slots.main.push(T.tbl('customers'));
  sel.slots.main.push(T.col('customers', 'country'), T.fn('COUNT', [T.star()]), T.kw('AS'), T.ident('n'));
  where.slots.main.push(T.col('customers', 'tier'), T.op('='), T.lit('gold'));
  grp.slots.main.push(T.col('customers', 'country'));
  ord.slots.main.push(T.ident('n'), T.kw('DESC'), T.col('customers', 'country'));
  const sql = compile(q);
  assert.equal(sql, "SELECT country, COUNT(*) AS n\nFROM customers\nWHERE tier = 'gold'\nGROUP BY country\nORDER BY n DESC, country\nLIMIT 3;");
  assert.deepEqual(q.clauses.map(c => c.type), ['SELECT', 'FROM', 'WHERE', 'GROUPBY', 'ORDERBY', 'LIMIT']);
  assert.equal(market.exec(sql)[0].values.length, 3);
  assert.deepEqual(warnings(q), []);
  assert.equal(readout(q)[0].step, 'FROM');
});

test('joins qualify columns and pipeline counts run', () => {
  const q = newQuery();
  const sel = addClause(q, 'SELECT').clause;
  addClause(q, 'FROM').clause.slots.main.push(T.tbl('products', 'p'));
  const j = addClause(q, 'JOIN').clause;
  j.slots.main.push(T.tbl('categories', 'c'));
  j.slots.on.push(T.col('categories', 'id'), T.op('='), T.col('products', 'category_id'));
  sel.slots.main.push(T.col('products', 'name'), T.col('categories', 'name'));
  const w = addClause(q, 'WHERE').clause;
  w.slots.main.push(T.col('products', 'price'), T.op('>'), T.lit('500'));
  const sql = compile(q);
  assert.match(sql, /SELECT p\.name, c\.name\nFROM products AS p\nJOIN categories AS c ON c\.id = p\.category_id\nWHERE p\.price > 500;/);
  const stages = pipeline(q);
  const counts = stages.map(s => market.exec(s.sql)[0].values[0][0]);
  assert.equal(counts[0], 60);
  assert.ok(counts[1] < 60 && counts[1] === counts[2]);
});

test('subquery, IN group, CASE and window tokens compile and run', () => {
  const q = newQuery();
  const sel = addClause(q, 'SELECT').clause;
  addClause(q, 'FROM').clause.slots.main.push(T.tbl('products'));
  const inner = newQuery();
  addClause(inner, 'SELECT').clause.slots.main.push(T.fn('AVG', [T.col('products', 'price')]));
  addClause(inner, 'FROM').clause.slots.main.push(T.tbl('products'));
  addClause(q, 'WHERE').clause.slots.main.push(T.col('products', 'price'), T.op('>'), T.sub(inner), T.kw('AND'), T.col('products', 'category_id'), T.kw('IN'), T.grp([T.lit('1'), T.lit('2'), T.lit('3')]));
  sel.slots.main.push(T.col('products', 'name'), T.kw('CASE'), T.kw('WHEN'), T.col('products', 'stock'), T.op('='), T.lit('0'), T.kw('THEN'), T.lit('out'), T.kw('ELSE'), T.lit('in'), T.kw('END'), T.kw('AS'), T.ident('state'),
    T.fn('RANK'), T.kw('OVER'), T.grp([T.kw('PARTITION BY'), T.col('products', 'category_id'), T.kw('ORDER BY'), T.col('products', 'price'), T.kw('DESC')]));
  const sql = compile(q);
  assert.match(sql, /SELECT name, CASE WHEN stock = 0 THEN 'out' ELSE 'in' END AS state, RANK\(\) OVER \(PARTITION BY category_id ORDER BY price DESC\)/);
  assert.match(sql, /IN \(1, 2, 3\)/);
  assert.ok(market.exec(sql)[0].values.length > 0);
});

test('families, insert/update/create compile', () => {
  const q = newQuery();
  assert.ok(canAdd(q, 'UPDATE'));
  const u = addClause(q, 'UPDATE').clause;
  u.slots.main.push(T.tbl('products'));
  assert.equal(family(q), 'update');
  assert.ok(!canAdd(q, 'GROUPBY'));
  addClause(q, 'SET').clause.slots.main.push(T.col('products', 'price'), T.op('='), T.col('products', 'price'), T.op('*'), T.lit('1.1'), T.col('products', 'stock'), T.op('='), T.lit('0'));
  assert.equal(compile(q), 'UPDATE products\nSET price = price * 1.1, stock = 0;');
  assert.ok(warnings(q).some(w => /every row/.test(w.msg)));
  const c = newQuery();
  const cr = addClause(c, 'CREATE').clause;
  cr.name = 'wishlist';
  cr.defs.push({ id: 'x', name: 'note', type: 'TEXT', pk: false, nn: true, uq: false, dflt: 'none', check: '' });
  assert.equal(compile(c), "CREATE TABLE wishlist (\n  id INTEGER PRIMARY KEY,\n  note TEXT NOT NULL DEFAULT 'none'\n);");
});

test('dialects: quoting and limits', () => {
  assert.equal(qi('order', 'mysql'), '`order`');
  assert.equal(qi('Order Date', 'postgres'), '"Order Date"');
  const q = newQuery();
  addClause(q, 'SELECT').clause.slots.main.push(T.col('t', 'a'));
  addClause(q, 'FROM').clause.slots.main.push(T.tbl('t'));
  addClause(q, 'LIMIT').clause.limit = '5';
  assert.match(compile(q, 'mssql'), /SELECT TOP 5 a/);
  assert.ok(needsComma(T.col('a', 'b'), T.col('a', 'c')));
  assert.ok(!needsComma(T.kw('AS'), T.ident('x')));
});

test('warnings catch common mistakes', () => {
  const q = newQuery();
  addClause(q, 'SELECT').clause.slots.main.push(T.col('orders', 'customer_id'), T.col('orders', 'status'));
  addClause(q, 'FROM').clause.slots.main.push(T.tbl('orders'));
  addClause(q, 'WHERE').clause.slots.main.push(T.fn('COUNT', [T.star()]), T.op('>'), T.lit('5'));
  addClause(q, 'GROUPBY').clause.slots.main.push(T.col('orders', 'customer_id'));
  addClause(q, 'JOIN').clause.slots.main.push(T.tbl('customers'));
  const msgs = warnings(q).map(w => w.msg).join(' | ');
  assert.match(msgs, /HAVING/);
  assert.match(msgs, /status is not in GROUP BY/);
  assert.match(msgs, /ON condition/);
});

test('sql text helpers', () => {
  assert.deepEqual(splitStatements("SELECT ';'; -- x;\nSELECT 2;"), ["SELECT ';'", '-- x;\nSELECT 2']);
  assert.ok(isReadOnly('WITH a AS (SELECT 1) SELECT * FROM a'));
  assert.ok(!isReadOnly('SELECT 1; DELETE FROM t'));
  assert.ok(!isReadOnly('WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x'));
  assert.deepEqual(topLevelClauses('SELECT a FROM t LEFT JOIN u ON u.id = t.id WHERE x IN (SELECT 1 FROM v WHERE y) GROUP BY a ORDER BY a LIMIT 2'),
    ['SELECT a', 'FROM t', 'LEFT JOIN u ON u.id = t.id', 'WHERE x IN (SELECT 1 FROM v WHERE y)', 'GROUP BY a', 'ORDER BY a', 'LIMIT 2']);
  assert.match(formatSql('select a from t where b = 1'), /^select a\nfrom t\nwhere b = 1;$/);
});

test('field ops generate runnable queries', () => {
  const tables = market.exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0].values.map(r => r[0]);
  const schema = { tables: tables.map(name => {
    const cols = market.exec(`SELECT name, type, pk, "notnull" FROM pragma_table_info('${name}')`)[0].values;
    const fks = (market.exec(`SELECT "from", "table", "to" FROM pragma_foreign_key_list('${name}')`)[0] || { values: [] }).values;
    return { name, columns: cols.map(([n, t, pk, nn]) => ({ name: n, type: t, pk: !!pk, nullable: !nn })), fks: fks.map(([from, table, to]) => ({ from, table, to: to || 'id' })) };
  }) };
  const samples = {};
  for (const t of tables) { const r = market.exec(`SELECT * FROM ${t} LIMIT 60`)[0]; samples[t] = { columns: r.columns, rows: r.values }; }
  const ops = generateOps(schema, samples);
  assert.ok(ops.length >= 20, `only ${ops.length}`);
  assert.equal(new Set(ops.map(o => o.id)).size, ops.length);
  for (const op of ops) {
    const r = market.exec(op.sql);
    assert.ok(r.length, op.sql);
    assert.ok(compare({ columns: r[0].columns, rows: r[0].values }, { columns: r[0].columns, rows: r[0].values }, { ordered: op.ordered }).ok);
  }
});

test('drills and progress', () => {
  const d = MISSIONS.map(orderDrill).filter(Boolean);
  assert.ok(d.length > 30);
  for (const x of d) assert.deepEqual(x.parts.slice().sort(), x.mixed.slice().sort());
  assert.ok(recallDrill('having').options.some(o => o.right));
  const p = emptyProgress();
  const m = MISSIONS[0];
  const r = recordMission(p, m, { hints: 0, tries: 1 });
  assert.equal(r.xp, 30);
  assert.equal(recordMission(p, m, { hints: 0, tries: 1 }).xp, 0);
  assert.ok(mastery(p, 'select') > 0);
  assert.equal(rankOf(150).name, 'PATHFINDER');
  assert.equal(streak(p), 1);
});
