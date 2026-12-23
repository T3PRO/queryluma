// Block model of a statement and its SQL compiler.
// Query = { id, clauses: [Clause] } · Clause = { id, type, slots: { key: [Token] }, ... } · Token = { id, k, v, ... }
// Token kinds: col (t table, src source id) · tbl (v table, alias) · fn (v name, args) · kw · op · lit · ident · grp (items) · sub (query, alias) · star · raw

let seq = 0;
export const uid = p => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const CLAUSES = {
  WITH: { order: 0, label: 'WITH', fam: ['select', 'insert'], multi: true, nested: true },
  INSERT: { order: 1, label: 'INSERT INTO', fam: ['insert'], head: true, slots: [{ key: 'main', kind: 'tables', max: 1 }, { key: 'cols', kind: 'list', label: 'COLUMNS', cols: true }] },
  UPDATE: { order: 1, label: 'UPDATE', fam: ['update'], head: true, slots: [{ key: 'main', kind: 'tables', max: 1 }] },
  DELETE: { order: 1, label: 'DELETE FROM', fam: ['delete'], head: true, slots: [{ key: 'main', kind: 'tables', max: 1 }] },
  CREATE: { order: 1, label: 'CREATE TABLE', fam: ['create'], head: true },
  VALUES: { order: 3, label: 'VALUES', fam: ['insert'], slots: [{ key: 'main', kind: 'rows' }] },
  SET: { order: 3, label: 'SET', fam: ['update'], slots: [{ key: 'main', kind: 'list' }] },
  SELECT: { order: 10, label: 'SELECT', fam: ['select', 'insert'], slots: [{ key: 'main', kind: 'list' }] },
  FROM: { order: 20, label: 'FROM', fam: ['select', 'insert'], slots: [{ key: 'main', kind: 'tables' }] },
  JOIN: { order: 30, label: 'JOIN', fam: ['select', 'insert'], multi: true, slots: [{ key: 'main', kind: 'tables', max: 1 }, { key: 'on', kind: 'cond', label: 'ON' }] },
  WHERE: { order: 40, label: 'WHERE', fam: ['select', 'insert', 'update', 'delete'], slots: [{ key: 'main', kind: 'cond' }] },
  GROUPBY: { order: 50, label: 'GROUP BY', fam: ['select', 'insert'], slots: [{ key: 'main', kind: 'list' }] },
  HAVING: { order: 60, label: 'HAVING', fam: ['select', 'insert'], slots: [{ key: 'main', kind: 'cond' }] },
  ORDERBY: { order: 70, label: 'ORDER BY', fam: ['select', 'insert'], slots: [{ key: 'main', kind: 'list' }] },
  LIMIT: { order: 80, label: 'LIMIT', fam: ['select', 'insert'] },
  UNION: { order: 90, label: 'UNION', fam: ['select', 'insert'], multi: true, nested: true },
};

export const AGGREGATES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'GROUP_CONCAT', 'STRING_AGG', 'TOTAL']);
export const WINDOW_FNS = new Set(['ROW_NUMBER', 'RANK', 'DENSE_RANK', 'NTILE', 'LAG', 'LEAD', 'FIRST_VALUE', 'LAST_VALUE']);

export const newQuery = () => ({ id: uid('q'), clauses: [] });

export function newClause(type) {
  const spec = CLAUSES[type];
  const c = { id: uid('c'), type, slots: {} };
  for (const s of spec.slots || []) c.slots[s.key] = [];
  if (type === 'SELECT') c.distinct = false;
  if (type === 'JOIN') c.join = 'INNER';
  if (type === 'LIMIT') { c.limit = '10'; c.offset = ''; }
  if (type === 'WITH') { c.name = 'cte'; c.recursive = false; c.query = newQuery(); }
  if (type === 'UNION') { c.setop = 'UNION'; c.query = newQuery(); }
  if (type === 'CREATE') { c.name = 'new_table'; c.ifNotExists = false; c.defs = [newDef('id', 'INTEGER', true)]; }
  return c;
}

export const newDef = (name = '', type = 'TEXT', pk = false) => ({ id: uid('d'), name, type, pk, nn: false, uq: false, dflt: '', check: '' });

export const T = {
  col: (t, v, src) => ({ id: uid('t'), k: 'col', t, v, src: src || null }),
  tbl: (v, alias = '') => ({ id: uid('t'), k: 'tbl', v, alias }),
  fn: (v, args = []) => ({ id: uid('t'), k: 'fn', v, args }),
  kw: v => ({ id: uid('t'), k: 'kw', v }),
  op: v => ({ id: uid('t'), k: 'op', v }),
  lit: (v = '') => ({ id: uid('t'), k: 'lit', v }),
  ident: (v = '') => ({ id: uid('t'), k: 'ident', v }),
  grp: (items = []) => ({ id: uid('t'), k: 'grp', items }),
  sub: (query = newQuery(), alias = '') => ({ id: uid('t'), k: 'sub', query, alias }),
  star: () => ({ id: uid('t'), k: 'star', v: '*' }),
  raw: (v = '') => ({ id: uid('t'), k: 'raw', v }),
};

export function family(q) {
  const head = q.clauses.find(c => CLAUSES[c.type].head);
  return head ? head.type.toLowerCase() : 'select';
}

export function canAdd(q, type) {
  const fam = family(q);
  const spec = CLAUSES[type];
  if (spec.head) return q.clauses.length === 0 || (q.clauses.every(c => c.type === 'WITH') && type === 'INSERT') || (fam === type.toLowerCase());
  if (!spec.fam.includes(fam)) return false;
  if (fam === 'insert' && type !== 'VALUES' && type !== 'WITH' && q.clauses.some(c => c.type === 'VALUES')) return false;
  if (type === 'VALUES' && q.clauses.some(c => c.type === 'SELECT')) return false;
  return true;
}

export function addClause(q, type) {
  const existing = !CLAUSES[type].multi && q.clauses.find(c => c.type === type);
  if (existing) return { clause: existing, existed: true };
  const c = newClause(type);
  const order = CLAUSES[type].order;
  let at = q.clauses.length;
  for (let i = 0; i < q.clauses.length; i++) {
    if (CLAUSES[q.clauses[i].type].order > order) { at = i; break; }
  }
  q.clauses.splice(at, 0, c);
  return { clause: c, existed: false };
}

export function* walkQueries(q) {
  yield q;
  for (const c of q.clauses) {
    if (c.query) yield* walkQueries(c.query);
    for (const arr of Object.values(c.slots)) yield* subQueriesIn(arr);
  }
}
function* subQueriesIn(arr) {
  for (const t of arr) {
    if (t.k === 'sub') yield* walkQueries(t.query);
    if (t.args) yield* subQueriesIn(t.args);
    if (t.items) yield* subQueriesIn(t.items);
  }
}

export function locate(q, id) {
  const inArr = (arr, owner) => {
    for (let i = 0; i < arr.length; i++) {
      const t = arr[i];
      if (t.id === id) return { arr, index: i, token: t, owner };
      const deeper = (t.args && inArr(t.args, owner)) || (t.items && inArr(t.items, owner)) || (t.k === 'sub' && locate(t.query, id));
      if (deeper) return deeper;
    }
    return null;
  };
  for (let i = 0; i < q.clauses.length; i++) {
    const c = q.clauses[i];
    if (c.id === id) return { clauses: q.clauses, index: i, clause: c, query: q };
    for (const arr of Object.values(c.slots)) { const r = inArr(arr, q); if (r) return r; }
    if (c.query) { const r = locate(c.query, id); if (r) return r; }
  }
  return null;
}

export function slotArray(q, slotId) {
  const [ownerId, key] = slotId.split(':');
  const hit = locate(q, ownerId);
  if (!hit) return null;
  if (hit.clause) return hit.clause.slots[key] || null;
  if (hit.token) return key === 'args' ? hit.token.args : key === 'items' ? hit.token.items : null;
  return null;
}

export function queryOfSlot(q, slotId) {
  const [ownerId] = slotId.split(':');
  for (const sub of walkQueries(q)) {
    if (sub.clauses.some(c => c.id === ownerId)) return sub;
  }
  for (const sub of walkQueries(q)) {
    for (const c of sub.clauses) {
      for (const arr of Object.values(c.slots)) { if (containsId(arr, ownerId)) return sub; }
    }
  }
  return q;
}
function containsId(arr, id) {
  return arr.some(t => t.id === id || (t.args && containsId(t.args, id)) || (t.items && containsId(t.items, id)));
}

export function sources(q) {
  const out = [];
  for (const c of q.clauses) {
    if (['FROM', 'JOIN', 'UPDATE', 'DELETE', 'INSERT'].includes(c.type)) {
      for (const t of c.slots.main) {
        if (t.k === 'tbl') out.push({ id: t.id, table: t.v, alias: t.alias, clause: c.type });
        if (t.k === 'sub') out.push({ id: t.id, table: null, alias: t.alias || 'sub', clause: c.type });
      }
    }
    if (c.type === 'WITH') out.push({ id: c.id, table: cteName(c), alias: '', clause: 'WITH', cte: true });
  }
  return out;
}
const cteName = c => String(c.name || '').replace(/\(.*$/, '').trim();

const RESERVED = new Set(('select from where group order by table user index key limit offset join on as and or not null in is like between case when then else end union all ' +
  'distinct having insert update delete values set create drop primary foreign references default check unique column desc asc to into with exists cross inner ' +
  'outer left right full natural using window over partition rows range row current constraint transaction begin commit rollback').split(' '));

export function qi(name, dialect = 'sqlite') {
  const s = String(name);
  if (/^[a-z_][a-z0-9_]*$/.test(s) && !RESERVED.has(s)) return s;
  if (dialect === 'mysql') return '`' + s.replace(/`/g, '``') + '`';
  if (dialect === 'mssql') return '[' + s.replace(/]/g, ']]') + ']';
  return '"' + s.replace(/"/g, '""') + '"';
}
export const qname = (name, dialect) => String(name).split('.').map(p => qi(p, dialect)).join('.');

export function litSql(v) {
  const s = String(v ?? '').trim();
  if (s === '') return "''";
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (/^(NULL|TRUE|FALSE|CURRENT_DATE|CURRENT_TIMESTAMP)$/i.test(s)) return s.toUpperCase();
  if (/^'.*'$/s.test(s)) return s;
  return "'" + s.replace(/'/g, "''") + "'";
}

const END_KW = new Set(['ASC', 'DESC', 'NULL', 'END', 'TRUE', 'FALSE', 'CURRENT_DATE', 'NULLS FIRST', 'NULLS LAST', 'IS NULL', 'IS NOT NULL']);
const START_KW = new Set(['CASE', 'NULL', 'TRUE', 'FALSE', 'CURRENT_DATE', 'EXISTS', 'NOT EXISTS']);
const valueEnd = t => ['col', 'lit', 'fn', 'grp', 'sub', 'star', 'ident', 'raw'].includes(t.k) || (t.k === 'kw' && END_KW.has(t.v));
const valueStart = t => ['col', 'lit', 'fn', 'grp', 'sub', 'star', 'raw'].includes(t.k) || (t.k === 'kw' && START_KW.has(t.v));
export const needsComma = (a, b) => !!a && !!b && valueEnd(a) && valueStart(b) && !(a.k === 'fn' && WINDOW_FNS.has(a.v) && b.k === 'grp');
export const missingOp = (a, b) => !!a && !!b && valueEnd(a) && valueStart(b) && !(a.k === 'kw' && b.k === 'kw');

function resolveQualifier(tok, ctx) {
  for (let i = ctx.levels.length - 1; i >= 0; i--) {
    const lvl = ctx.levels[i];
    const s = (tok.src && lvl.find(x => x.id === tok.src)) || lvl.find(x => x.table === tok.t);
    if (s) return { name: s.alias || s.table, outer: i < ctx.levels.length - 1, multi: lvl.length > 1 };
  }
  return { name: tok.t, outer: false, multi: false, missing: true };
}

function tokenSql(t, ctx, list) {
  const d = ctx.dialect;
  switch (t.k) {
    case 'col': {
      if (!t.t) return qi(t.v, d);
      const q = resolveQualifier(t, ctx);
      const show = q.outer || q.multi || ctx.forceQualify || (q.missing && ctx.levels.at(-1)?.length > 0);
      return show && q.name ? `${qname(q.name, d)}.${qi(t.v, d)}` : qi(t.v, d);
    }
    case 'tbl': return qname(t.v, d) + (t.alias ? ` AS ${qi(t.alias, d)}` : '');
    case 'fn': return `${t.v}(${listSql(t.args, ctx, true)})`;
    case 'kw': case 'op': return t.v;
    case 'lit': return litSql(t.v);
    case 'ident': return t.v ? qi(t.v, d) : '?';
    case 'grp': return `(${listSql(t.items, ctx, true)})`;
    case 'sub': return `(\n${indent(compileQuery(t.query, ctx))}\n)` + (t.alias ? ` AS ${qi(t.alias, d)}` : '');
    case 'star': return '*';
    case 'raw': return t.v;
    default: return '';
  }
  void list;
}

export function listSql(arr, ctx, list) {
  let out = '';
  for (let i = 0; i < arr.length; i++) {
    const s = tokenSql(arr[i], ctx, list);
    if (i === 0) out = s;
    else out += (list && needsComma(arr[i - 1], arr[i]) ? ', ' : ' ') + s;
  }
  return out.replace(/\( /g, '(').replace(/ \)/g, ')');
}

const indent = s => s.split('\n').map(l => '  ' + l).join('\n');

export function compileQuery(q, parent, opts = {}) {
  const ctx = parent && parent.levels ? { ...parent, levels: [...parent.levels, sources(q)] } : { dialect: (parent && parent.dialect) || 'sqlite', levels: [sources(q)], forceQualify: parent && parent.forceQualify };
  const only = opts.only;
  const clauses = q.clauses.filter(c => !only || only.has(c.type));
  const lines = [];
  const withs = clauses.filter(c => c.type === 'WITH');
  if (withs.length) {
    const rec = withs.some(w => w.recursive) ? 'RECURSIVE ' : '';
    lines.push('WITH ' + rec + withs.map(w => `${String(w.name || 'cte').trim() || 'cte'} AS (\n${indent(compileQuery(w.query, ctx))}\n)`).join(',\n'));
  }
  const d = ctx.dialect;
  const limit = clauses.find(c => c.type === 'LIMIT');
  const hasOrder = clauses.some(c => c.type === 'ORDERBY' && c.slots.main.length);
  for (const c of clauses) {
    const L = (s) => lines.push(s);
    switch (c.type) {
      case 'WITH': break;
      case 'SELECT': {
        const top = d === 'mssql' && limit && !hasOrder && limit.limit ? `TOP ${limit.limit} ` : '';
        L('SELECT ' + top + (c.distinct ? 'DISTINCT ' : '') + (listSql(c.slots.main, ctx, true) || '*'));
        break;
      }
      case 'FROM': if (c.slots.main.length) L('FROM ' + c.slots.main.map(t => tokenSql(t, ctx)).join(', ')); else L('FROM ?'); break;
      case 'JOIN': {
        const kind = c.join === 'INNER' ? 'JOIN' : `${c.join} JOIN`;
        const tbl = c.slots.main.map(t => tokenSql(t, ctx)).join(' ') || '?';
        const on = c.join !== 'CROSS' && c.slots.on.length ? ` ON ${listSql(c.slots.on, ctx, false)}` : '';
        L(`${kind} ${tbl}${on}`);
        break;
      }
      case 'WHERE': if (c.slots.main.length) L('WHERE ' + listSql(c.slots.main, ctx, false)); break;
      case 'GROUPBY': if (c.slots.main.length) L('GROUP BY ' + listSql(c.slots.main, ctx, true)); break;
      case 'HAVING': if (c.slots.main.length) L('HAVING ' + listSql(c.slots.main, ctx, false)); break;
      case 'ORDERBY': if (c.slots.main.length) L('ORDER BY ' + listSql(c.slots.main, ctx, true)); break;
      case 'LIMIT': {
        const n = String(c.limit || '').trim(), off = String(c.offset || '').trim();
        if (d === 'mssql') {
          if (hasOrder) L(`OFFSET ${off || 0} ROWS` + (n ? ` FETCH NEXT ${n} ROWS ONLY` : ''));
        } else if (n || off) L((n ? `LIMIT ${n}` : d === 'mysql' ? 'LIMIT 18446744073709551615' : d === 'sqlite' ? 'LIMIT -1' : 'LIMIT ALL') + (off ? ` OFFSET ${off}` : ''));
        break;
      }
      case 'UNION': L(`${c.setop}\n${compileQuery(c.query, parent && parent.levels ? parent : { dialect: d, forceQualify: ctx.forceQualify })}`); break;
      case 'INSERT': {
        const cols = c.slots.cols.length ? ` (${c.slots.cols.map(t => qi(t.v, d)).join(', ')})` : '';
        L(`INSERT INTO ${c.slots.main.map(t => qname(t.v, d)).join('') || '?'}${cols}`);
        break;
      }
      case 'VALUES': L('VALUES ' + (c.slots.main.length ? c.slots.main.map(t => tokenSql(t, ctx)).join(',\n       ') : '()')); break;
      case 'UPDATE': L(`UPDATE ${c.slots.main.map(t => tokenSql(t, ctx)).join('') || '?'}`); break;
      case 'SET': L('SET ' + (listSql(c.slots.main, ctx, true) || '?')); break;
      case 'DELETE': L(`DELETE FROM ${c.slots.main.map(t => tokenSql(t, ctx)).join('') || '?'}`); break;
      case 'CREATE': {
        const defs = (c.defs || []).filter(x => x.name.trim()).map(x => '  ' + [qi(x.name.trim(), d), x.type, x.pk && 'PRIMARY KEY', x.nn && 'NOT NULL', x.uq && 'UNIQUE',
          x.dflt !== '' && `DEFAULT ${litSql(x.dflt)}`, x.check && `CHECK (${x.check})`].filter(Boolean).join(' '));
        L(`CREATE TABLE ${c.ifNotExists ? 'IF NOT EXISTS ' : ''}${qi(String(c.name || 'new_table').trim(), d)} (\n${defs.join(',\n')}\n)`);
        break;
      }
    }
  }
  return lines.join('\n');
}

export function compile(q, dialect = 'sqlite') {
  if (!q.clauses.length) return '';
  return compileQuery(q, { dialect }) + ';';
}

export function walkTokens(arr, fn, depth = 0) {
  for (const t of arr) {
    fn(t, depth);
    if (t.args) walkTokens(t.args, fn, depth + 1);
    if (t.items) walkTokens(t.items, fn, depth + 1);
  }
}

export function warnings(q) {
  const out = [];
  const fam = family(q);
  const has = type => q.clauses.find(c => c.type === type);
  for (const c of q.clauses) {
    const w = msg => out.push({ clause: c.id, msg });
    if (['FROM', 'UPDATE', 'DELETE', 'INSERT'].includes(c.type) && !c.slots.main.length) w(`${CLAUSES[c.type].label} needs a table.`);
    if (c.type === 'JOIN') {
      if (!c.slots.main.length) w('JOIN needs a table.');
      else if (c.join !== 'CROSS' && !c.slots.on.length) w('JOIN needs an ON condition, or it pairs every row with every row.');
    }
    for (const [key, arr] of Object.entries(c.slots)) {
      const spec = (CLAUSES[c.type].slots || []).find(s => s.key === key);
      if (spec && spec.kind === 'cond') {
        for (let i = 1; i < arr.length; i++) if (missingOp(arr[i - 1], arr[i])) { w('Two values side by side: add an operator (=, <, AND…) between them.'); break; }
        if (arr.length && ['op', 'kw'].includes(arr.at(-1).k) && !END_KW.has(arr.at(-1).v)) w(`${key === 'on' ? 'ON' : CLAUSES[c.type].label} ends with "${arr.at(-1).v}": add a value after it.`);
      }
    }
    if (c.type === 'WHERE') {
      let agg = false;
      walkTokens(c.slots.main, t => { if (t.k === 'fn' && AGGREGATES.has(t.v)) agg = true; });
      if (agg) w('Aggregates (COUNT, SUM…) cannot go in WHERE. Use HAVING after GROUP BY.');
    }
    if (c.type === 'SELECT' && has('GROUPBY')) {
      const grouped = new Set();
      walkTokens(has('GROUPBY').slots.main, t => { if (t.k === 'col') grouped.add(t.t + '.' + t.v); });
      const top = c.slots.main;
      let depthAgg = 0;
      const bare = [];
      const visit = (arr, inAgg) => {
        for (const t of arr) {
          if (t.k === 'col' && !inAgg && !grouped.has(t.t + '.' + t.v)) bare.push(t.v);
          if (t.args) visit(t.args, inAgg || AGGREGATES.has(t.v) || WINDOW_FNS.has(t.v));
          if (t.items) visit(t.items, inAgg);
        }
      };
      visit(top, false);
      void depthAgg;
      if (bare.length) w(`${[...new Set(bare)].join(', ')} is not in GROUP BY and not inside an aggregate.`);
    }
    if ((c.type === 'UPDATE' || c.type === 'DELETE') && !has('WHERE')) w(`No WHERE: this ${c.type} touches every row.`);
  }
  if (fam === 'select' && has('HAVING') && !has('GROUPBY')) out.push({ clause: has('HAVING').id, msg: 'HAVING without GROUP BY treats the whole table as one group.' });
  return out;
}

const plain = (arr, list) => listSql(arr, { dialect: 'sqlite', levels: [[]] }, list);

export function readout(q) {
  const steps = [];
  const get = type => q.clauses.filter(c => c.type === type);
  for (const w of get('WITH')) steps.push({ step: 'WITH', text: `Build a named result "${cteName(w) || 'cte'}" first, then use it like a table.` });
  const head = q.clauses.find(c => CLAUSES[c.type].head);
  if (head && head.type === 'CREATE') return [{ step: 'CREATE', text: `Create table ${head.name} with ${head.defs.filter(d => d.name).length} column(s).` }];
  if (head && head.type === 'UPDATE') steps.push({ step: 'UPDATE', text: `Change rows of ${plain(head.slots.main) || '?'}` });
  if (head && head.type === 'DELETE') steps.push({ step: 'DELETE', text: `Remove rows from ${plain(head.slots.main) || '?'}` });
  if (head && head.type === 'INSERT') steps.push({ step: 'INSERT', text: `Add rows to ${plain(head.slots.main) || '?'}${head.slots.cols.length ? ` (${head.slots.cols.map(t => t.v).join(', ')})` : ''}` });
  for (const c of get('VALUES')) steps.push({ step: 'VALUES', text: `with ${c.slots.main.length} row(s) of values.` });
  for (const c of get('FROM')) steps.push({ step: 'FROM', text: `Take the rows of ${plain(c.slots.main) || '?'}.` });
  for (const c of get('JOIN')) {
    const kind = { INNER: 'Pair them with', LEFT: 'Keep them all and pair them with', RIGHT: 'Pair them (keeping every row of the right side) with', FULL: 'Pair them (keeping unmatched rows of both sides) with', CROSS: 'Pair every row with every row of' }[c.join];
    steps.push({ step: c.join === 'INNER' ? 'JOIN' : `${c.join} JOIN`, text: `${kind} ${plain(c.slots.main) || '?'}${c.slots.on.length ? ` where ${plain(c.slots.on)}` : ''}.` });
  }
  for (const c of get('SET')) steps.push({ step: 'SET', text: `Set ${plain(c.slots.main, true) || '?'}` });
  for (const c of get('WHERE')) if (c.slots.main.length) steps.push({ step: 'WHERE', text: `Keep only rows where ${plain(c.slots.main)}.` });
  for (const c of get('GROUPBY')) if (c.slots.main.length) steps.push({ step: 'GROUP BY', text: `Make one group per ${plain(c.slots.main, true)}.` });
  for (const c of get('HAVING')) if (c.slots.main.length) steps.push({ step: 'HAVING', text: `Keep only groups where ${plain(c.slots.main)}.` });
  for (const c of get('SELECT')) steps.push({ step: 'SELECT', text: `Return ${plain(c.slots.main, true) || 'every column'}${c.distinct ? ', without duplicate rows' : ''}.` });
  for (const c of get('UNION')) steps.push({ step: c.setop, text: { UNION: 'Stack the rows of a second query, removing duplicates.', 'UNION ALL': 'Stack the rows of a second query.', INTERSECT: 'Keep only rows the second query also returns.', EXCEPT: 'Remove rows the second query returns.' }[c.setop] });
  for (const c of get('ORDERBY')) if (c.slots.main.length) steps.push({ step: 'ORDER BY', text: `Sort by ${plain(c.slots.main, true)}.` });
  for (const c of get('LIMIT')) if (c.limit || c.offset) steps.push({ step: 'LIMIT', text: `${c.offset ? `Skip ${c.offset} row(s), then k` : 'K'}eep ${c.limit ? `the first ${c.limit}` : 'the rest'}.` });
  return steps;
}

export function pipeline(q, dialect = 'sqlite') {
  if (family(q) !== 'select' || !q.clauses.some(c => c.type === 'FROM' && c.slots.main.length)) return [];
  if (q.clauses.some(c => c.type === 'UNION')) return [];
  const withs = q.clauses.filter(c => c.type === 'WITH').map(c => c.type);
  const base = new Set([...withs, 'FROM', 'JOIN']);
  const has = t => q.clauses.some(c => c.type === t && (!c.slots.main || c.slots.main.length || t === 'LIMIT'));
  const count = (types, selectOne) => {
    const sub = { ...q, clauses: q.clauses.filter(c => types.has(c.type)) };
    if (selectOne) sub.clauses = [{ id: 'one', type: 'SELECT', distinct: false, slots: { main: [T.raw('1')] } }, ...sub.clauses];
    let sql = compileQuery(sub, { dialect });
    if (!sub.clauses.some(c => c.type === 'SELECT')) sql = sql.replace(/^((?:WITH[\s\S]*?\n\))?\n?)FROM/m, (m, w) => `${w}${w ? '\n' : ''}SELECT 1\nFROM`);
    const withPart = sql.match(/^WITH [\s\S]*?\n\)(?=\n(?:SELECT|FROM))/);
    const body = withPart ? sql.slice(withPart[0].length).trim() : sql;
    return `${withPart ? withPart[0] + '\n' : ''}SELECT COUNT(*) FROM (\n${indent(body)}\n) AS stage`;
  };
  const stages = [];
  const set = new Set(base);
  stages.push({ step: 'FROM' + (has('JOIN') ? ' + JOIN' : ''), sql: count(set, true) });
  if (has('WHERE')) { set.add('WHERE'); stages.push({ step: 'WHERE', sql: count(set, true) }); }
  if (has('GROUPBY')) { set.add('GROUPBY'); stages.push({ step: 'GROUP BY', sql: count(set, true), groups: true }); }
  if (has('HAVING')) { set.add('HAVING'); stages.push({ step: 'HAVING', sql: count(set, true), groups: true }); }
  set.add('SELECT');
  const sel = q.clauses.find(c => c.type === 'SELECT');
  stages.push({ step: sel && sel.distinct ? 'SELECT DISTINCT' : 'SELECT', sql: count(set, false) });
  if (has('ORDERBY')) { set.add('ORDERBY'); }
  if (has('LIMIT')) { set.add('LIMIT'); stages.push({ step: has('ORDERBY') ? 'ORDER BY + LIMIT' : 'LIMIT', sql: count(set, false) }); }
  else if (has('ORDERBY')) stages.push({ step: 'ORDER BY', same: true });
  return stages;
}

export function cloneQuery(q) {
  return JSON.parse(JSON.stringify(q));
}

export function reid(q) {
  const fix = arr => arr.forEach(t => { t.id = uid('t'); if (t.args) fix(t.args); if (t.items) fix(t.items); if (t.query) reid(t.query); });
  q.id = uid('q');
  for (const c of q.clauses) {
    c.id = uid('c');
    for (const arr of Object.values(c.slots)) fix(arr);
    if (c.query) reid(c.query);
  }
  return q;
}
