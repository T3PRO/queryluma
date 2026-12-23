// Field ops: missions generated from the schema and a small sample of any connected database.
// The expected result is computed by running `sql` on that database when the op opens.
import { qname, qi } from './compile.js';

const isNum = t => /int|real|num|dec|double|float|money|serial/i.test(t || '');
const isText = t => !t || /char|text|clob|string|enum|uuid/i.test(t);
const isDate = t => /date|time/i.test(t || '');

function sampleStats(sample, colIndex) {
  const vals = sample.rows.map(r => r[colIndex]);
  const nonNull = vals.filter(v => v !== null && v !== undefined && v !== '');
  const distinct = new Map();
  for (const v of nonNull) distinct.set(String(v), (distinct.get(String(v)) || 0) + 1);
  return { n: vals.length, nulls: vals.length - nonNull.length, distinct, nonNull };
}

const strLit = v => "'" + String(v).replace(/'/g, "''") + "'";

export function generateOps(schema, samples, dialect = 'sqlite', max = 36) {
  const Q = n => qname(n, dialect);
  const I = n => qi(n, dialect);
  const byTable = new Map(schema.tables.map(t => [t.name, t]));
  const buckets = [];
  const tables = schema.tables.filter(t => !t.view && t.columns.length).slice(0, 40);
  for (const t of tables) {
    const ops = [];
    const sample = samples[t.name];
    const pk = (t.columns.find(c => c.pk) || t.columns[0]).name;
    const fkCols = new Set((t.fks || []).map(f => f.from));
    const label = t.columns.find(c => !c.pk && !fkCols.has(c.name) && isText(c.type) && !/email|url|hash|password|token/i.test(c.name));
    const nums = t.columns.filter(c => !c.pk && !fkCols.has(c.name) && isNum(c.type) && !/^id$|_id$/i.test(c.name));
    const add = (kind, c, brief, sql, extra = {}) => ops.push({ key: `${t.name}:${kind}:${extra.col || ''}`, id: `f-${t.name}-${kind}-${extra.col || ''}`, c: [c], table: t.name, title: extra.title || kind.toUpperCase(), brief, sql, ordered: !!extra.ordered, field: true });

    add('count', 'aggregates', `How many rows does ${t.name} hold?`, `SELECT COUNT(*) FROM ${Q(t.name)};`, { title: `Size of ${t.name}` });
    const pick = t.columns.filter(c => !c.pk).slice(0, 2);
    if (pick.length) {
      add('columns', 'limit', `List ${pick.map(c => c.name).join(' and ')} of the first 10 ${t.name} rows by ${pk}.`,
        `SELECT ${pick.map(c => I(c.name)).join(', ')} FROM ${Q(t.name)} ORDER BY ${I(pk)} LIMIT 10;`, { ordered: true, title: `Peek at ${t.name}` });
    }
    if (sample && sample.rows.length) {
      t.columns.forEach((c, i) => {
        if (c.pk || fkCols.has(c.name)) return;
        const st = sampleStats(sample, sample.columns.indexOf(c.name) >= 0 ? sample.columns.indexOf(c.name) : i);
        if (isText(c.type) && !isDate(c.type) && st.distinct.size >= 2 && st.distinct.size <= 15 && st.nonNull.length >= 4) {
          const top = [...st.distinct.entries()].sort((a, b) => b[1] - a[1])[0][0];
          add('filter', 'where', `How many ${t.name} rows have ${c.name} = '${top}'?`, `SELECT COUNT(*) FROM ${Q(t.name)} WHERE ${I(c.name)} = ${strLit(top)};`, { col: c.name, title: `Filter ${t.name}` });
          add('distinct', 'distinct', `Which different values does ${c.name} take in ${t.name}? Each once.`, `SELECT DISTINCT ${I(c.name)} FROM ${Q(t.name)};`, { col: c.name, title: `Values of ${c.name}` });
          add('group', 'groupby', `Count ${t.name} rows per ${c.name}.`, `SELECT ${I(c.name)}, COUNT(*) FROM ${Q(t.name)} GROUP BY ${I(c.name)};`, { col: c.name, title: `${t.name} by ${c.name}` });
        }
        if (c.nullable !== false && st.nulls > 0) {
          add('nulls', 'nulls', `How many ${t.name} rows have no ${c.name} (NULL)?`, `SELECT COUNT(*) FROM ${Q(t.name)} WHERE ${I(c.name)} IS NULL;`, { col: c.name, title: `Gaps in ${c.name}` });
        }
      });
    }
    for (const n of nums.slice(0, 2)) {
      add('stats', 'aggregates', `Smallest, largest and average ${n.name} in ${t.name} (average to 2 decimals is fine).`,
        `SELECT MIN(${I(n.name)}), MAX(${I(n.name)}), AVG(${I(n.name)}) FROM ${Q(t.name)};`, { col: n.name, title: `${n.name} range` });
      add('top', 'orderby', `Top 5 ${t.name} rows by ${n.name}, highest first (ignore NULLs; ties by ${pk}): return ${pk} and ${n.name}.`,
        `SELECT ${I(pk)}, ${I(n.name)} FROM ${Q(t.name)} WHERE ${I(n.name)} IS NOT NULL ORDER BY ${I(n.name)} DESC, ${I(pk)} LIMIT 5;`, { col: n.name, ordered: true, title: `Top ${t.name} by ${n.name}` });
    }
    for (const fk of (t.fks || []).slice(0, 2)) {
      const parent = byTable.get(fk.table);
      if (!parent || parent.name === t.name) continue;
      const pLabel = parent.columns.find(c => !c.pk && isText(c.type) && !/email|url|hash|password|token/i.test(c.name));
      const show = pLabel ? pLabel.name : fk.to;
      add('join', 'join', `For the first 10 ${t.name} rows by ${pk}: their ${pk} and the ${show} of the linked ${parent.name} row.`,
        `SELECT c.${I(pk)}, p.${I(show)} FROM ${Q(t.name)} AS c JOIN ${Q(parent.name)} AS p ON p.${I(fk.to)} = c.${I(fk.from)} ORDER BY c.${I(pk)} LIMIT 10;`,
        { col: fk.from, ordered: true, title: `${t.name} → ${parent.name}` });
      add('orphans', 'leftjoin', `How many ${parent.name} rows have no ${t.name} row pointing at them (via ${fk.from})?`,
        `SELECT COUNT(*) FROM ${Q(parent.name)} AS p LEFT JOIN ${Q(t.name)} AS c ON c.${I(fk.from)} = p.${I(fk.to)} WHERE c.${I(fk.from)} IS NULL;`,
        { col: fk.from, title: `${parent.name} without ${t.name}` });
      add('fanout', 'groupby', `For each ${parent.name} ${fk.to} that has ${t.name} rows: the ${fk.to} and how many ${t.name} rows point at it.`,
        `SELECT p.${I(fk.to)}, COUNT(*) FROM ${Q(t.name)} AS c JOIN ${Q(parent.name)} AS p ON p.${I(fk.to)} = c.${I(fk.from)} GROUP BY p.${I(fk.to)};`,
        { col: fk.from, title: `${t.name} per ${parent.name}` });
    }
    if (label) void label;
    buckets.push(ops);
  }
  const out = [];
  for (let round = 0; out.length < max; round++) {
    let added = false;
    for (const ops of buckets) {
      if (ops[round]) { out.push(ops[round]); added = true; if (out.length >= max) break; }
    }
    if (!added) break;
  }
  return out;
}
