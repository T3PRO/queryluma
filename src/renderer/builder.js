// BLOCKS view: palette of clause blocks and chips on the left, the query rail on the right, compiled SQL and the order-of-work readout below.
import { h, $, $$, highlight, toast } from './dom.js';
import { state, emit, pushUndo, dialect, saveSettings } from './state.js';
import { CLAUSES, T, newQuery, addClause, canAdd, family, locate, slotArray, queryOfSlot, sources, compile, warnings, readout, needsComma, newDef, qname, qi, walkQueries } from '../shared/compile.js';
import { CLAUSE_CONCEPT } from '../shared/concepts.js';

const PAL_STATEMENTS = [['SELECT', 'SELECT'], ['INSERT', 'INSERT INTO'], ['UPDATE', 'UPDATE'], ['DELETE', 'DELETE FROM'], ['CREATE', 'CREATE TABLE'], ['WITH', 'WITH']];
const PAL_CLAUSES = [['FROM', 'FROM'], ['JOIN', 'JOIN'], ['JOIN:LEFT', 'LEFT JOIN'], ['WHERE', 'WHERE'], ['GROUPBY', 'GROUP BY'], ['HAVING', 'HAVING'], ['ORDERBY', 'ORDER BY'], ['LIMIT', 'LIMIT'], ['VALUES', 'VALUES'], ['SET', 'SET'], ['UNION', 'UNION']];
const FN_GROUPS = {
  AGGREGATE: [['COUNT(*)', { k: 'fn', v: 'COUNT', star: true }], 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX'],
  TEXT: ['UPPER', 'LOWER', 'LENGTH', 'SUBSTR', 'TRIM', 'REPLACE'],
  NUMBER: ['ROUND', 'ABS'],
  NULLS: ['COALESCE', 'NULLIF'],
};
const DATE_FNS = { sqlite: ['date', 'strftime', 'julianday'], postgres: ['DATE_TRUNC', 'AGE', 'NOW'], mysql: ['YEAR', 'MONTH', 'DATEDIFF', 'NOW'], mssql: ['YEAR', 'MONTH', 'DATEDIFF', 'GETDATE'] };
const LOGIC = { COMPARE: ['=', '<>', '<', '>', '<=', '>='], COMBINE: ['AND', 'OR', 'NOT'], TEST: ['IN', 'NOT IN', 'BETWEEN', 'LIKE', 'IS NULL', 'IS NOT NULL', 'EXISTS', 'NOT EXISTS'], MATH: ['+', '-', '*', '/', '%', '||'] };
const MISC = [['VALUE', { k: 'lit' }], ['( )', { k: 'grp' }], ['SUBQUERY', { k: 'sub' }], ['*', { k: 'star' }], ['AS', { k: 'kw', v: 'AS' }], ['ASC', { k: 'kw', v: 'ASC' }], ['DESC', { k: 'kw', v: 'DESC' }], ['DISTINCT', { k: 'kw', v: 'DISTINCT' }], ['NULL', { k: 'kw', v: 'NULL' }], ['SQL', { k: 'raw' }]];
const CASE_KW = ['CASE', 'WHEN', 'THEN', 'ELSE', 'END'];
const WINDOW = [['ROW_NUMBER', { k: 'fn', v: 'ROW_NUMBER' }], ['RANK', { k: 'fn', v: 'RANK' }], ['DENSE_RANK', { k: 'fn', v: 'DENSE_RANK' }], ['LAG', { k: 'fn', v: 'LAG' }], ['LEAD', { k: 'fn', v: 'LEAD' }], ['OVER', { k: 'kw', v: 'OVER' }], ['PARTITION BY', { k: 'kw', v: 'PARTITION BY' }], ['ORDER BY', { k: 'kw', v: 'ORDER BY' }]];
const OPS = new Set(['=', '<>', '<', '>', '<=', '>=', '+', '-', '*', '/', '%', '||']);
const TYPES = ['INTEGER', 'TEXT', 'REAL', 'NUMERIC', 'BLOB', 'BOOLEAN', 'DATE', 'TIMESTAMP', 'VARCHAR(255)'];

let root = null;
let palFilter = '';
let focusToken = null;
let hintBlocks = new Set();
let kit = null;
let palAll = false;
const suggestCache = new Map();
const CLAUSE_LABEL = Object.fromEntries([...PAL_STATEMENTS, ...PAL_CLAUSES]);

export function mountBuilder(el) {
  root = el;
  root.replaceChildren(
    h('div', { class: 'builder' },
      h('aside', { class: 'palette', dataset: { drop: 'trash' } },
        h('div', { class: 'find' }, h('input', { type: 'search', placeholder: 'FIND BLOCK   /', 'aria-label': 'Find a block', oninput: e => { palFilter = e.target.value.trim().toLowerCase(); renderPalette(); } })),
        h('div', { class: 'pal-body' })),
      h('section', { class: 'rail-wrap' },
        h('div', { class: 'rail-scroll' }),
        h('div', { class: 'sql-strip' }))));
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusin', onFocusIn);
}

export function setHintBlocks(list) { hintBlocks = new Set(list); renderPalette(); }
export function setKit(k) { kit = k; palAll = false; renderPalette(); }

export function renderBuilder() {
  if (!root) return;
  renderPalette();
  renderRail();
  renderSql();
}

export function commit(opts = {}) {
  if (opts.focus) focusToken = opts.focus;
  renderBuilder();
  emit('query');
}

// ── Palette ──
function chip(label, spec, cls) {
  return h('span', { class: `pchip k-${spec.k} ${cls || ''}`, dataset: { drag: 'pal', spec: JSON.stringify(spec) }, title: titleOf(spec) }, label);
}
function titleOf(spec) {
  if (spec.k === 'fn') return `${spec.v}(…) — drop into SELECT, WHERE, HAVING or ORDER BY`;
  if (spec.k === 'lit') return 'A value: type a number or text. Text gets quotes on its own.';
  if (spec.k === 'grp') return 'Parentheses: a list for IN, or a group for AND/OR precedence';
  if (spec.k === 'sub') return 'A query inside the query';
  if (spec.k === 'raw') return 'Free SQL text for anything the blocks do not cover';
  return 'Drag into a slot, or click to add to the selected slot';
}
const match = label => !palFilter || label.toLowerCase().includes(palFilter);

const sec = (title, items, cls = '') => {
  const kids = items.filter(Boolean);
  return kids.length ? h('div', { class: `pal-sec ${cls}` }, h('h4', {}, title), h('div', { class: 'pal-grid' }, kids)) : null;
};

function blockEl([type, label]) {
  if (!match(label)) return null;
  const base = type.split(':')[0];
  const ok = canAdd(state.query, base) || (base === 'JOIN' && canAdd(state.query, 'JOIN'));
  const key = type.includes(':') ? 'LEFT JOIN' : base;
  return h('span', { class: `pblock cl-c-${base} ${ok ? '' : 'unavailable'} ${hintBlocks.has(key) ? 'hinted' : ''}`,
    dataset: { drag: 'clause', type }, title: `${label} — drag onto the board or click to add` }, label);
}

function renderKit(body) {
  const q = state.query;
  const activeQ = state.activeSlot ? queryOfSlot(q, state.activeSlot) : q;
  const srcs = sources(activeQ).filter(s => s.table && !s.cte);
  const tables = state.schema.tables || [];
  const names = tables.map(t => t.name);
  const inKit = [...new Set([...kit.words.filter(w => names.includes(w)), ...srcs.map(s => s.table).filter(t => names.includes(t))])];
  const others = names.filter(n => !inKit.includes(n));
  const groups = inKit.map(name => {
    const t = tables.find(x => x.name === name);
    const mine = srcs.filter(s => s.table === name);
    const fk = new Map((t.fks || []).map(f => [f.from, f]));
    const cols = s => t.columns.map(c => chip(c.name, { k: 'col', t: name, v: c.name, src: s ? s.id : undefined }, c.pk ? 'is-pk' : fk.has(c.name) ? 'is-fk' : ''));
    const head = h('div', { class: 'kit-table' }, chip(`▦ ${name}`, { k: 'tbl', v: name }, 'tbl-chip'), h('small', {}, `${t.columns.length} columns`));
    if (mine.length > 1) return h('div', { class: 'pal-col-group' }, head, mine.map(s => [h('small', { class: 'src-lbl' }, `AS ${s.alias || s.table}`), h('div', { class: 'pal-grid' }, cols(s))]));
    return h('div', { class: 'pal-col-group' }, head, h('div', { class: 'pal-grid' }, cols(mine[0])));
  });
  const ctes = [...walkQueries(q)].flatMap(x => x.clauses.filter(c => c.type === 'WITH')).map(c => String(c.name || '').replace(/\(.*$/, '').trim()).filter(Boolean);
  body.replaceChildren(
    h('div', { class: 'kit-tip' }, 'Drag pieces onto the board, or click one to add it. Drag a block back here to remove it.'),
    sec('BLOCKS', kit.clauses.map(k => blockEl([k, CLAUSE_LABEL[k]])), 'kit-blocks'),
    h('div', { class: 'pal-sec' }, h('h4', {}, 'TABLES & COLUMNS'), groups.length ? groups : h('div', { class: 'pal-empty' }, 'No tables yet.'),
      ctes.length ? h('div', { class: 'pal-grid' }, ctes.map(n => chip(n, { k: 'tbl', v: n }, 'cte'))) : null,
      others.length ? h('details', { class: 'kit-more' }, h('summary', {}, `OTHER TABLES · ${others.length}`), h('div', { class: 'pal-grid' }, others.map(n => chip(`▦ ${n}`, { k: 'tbl', v: n })))) : null),
    sec('PIECES', kit.pieces.map(p => chip(p.label, p.spec))),
    h('button', { class: 'pal-toggle', dataset: { act: 'pal-all' }, title: 'Show every block and function' }, 'SHOW ALL BLOCKS'));
}

function renderPalette() {
  const body = $('.pal-body', root);
  if (!body) return;
  const q = state.query;
  const kitMode = !!kit && !palAll;
  $('.palette', root).classList.toggle('kit-mode', kitMode);
  if (kitMode) { renderKit(body); return; }
  const block = blockEl;
  const activeQ = state.activeSlot ? queryOfSlot(q, state.activeSlot) : q;
  const srcs = sources(activeQ).filter(s => s.table && !s.cte);
  const tables = state.schema.tables || [];
  const colGroups = srcs.map(s => {
    const t = tables.find(x => x.name === s.table);
    if (!t) return null;
    const cols = t.columns.filter(c => match(c.name) || match(s.table));
    if (!cols.length) return null;
    return h('div', { class: 'pal-col-group' }, h('small', {}, (s.alias ? `${s.table} AS ${s.alias}` : s.table).toUpperCase()),
      h('div', { class: 'pal-grid' }, chip(`${s.alias || s.table}.*`, { k: 'star' }), cols.map(c => chip(c.name, { k: 'col', t: s.table, v: c.name, src: s.id }))));
  }).filter(Boolean);
  const ctes = [...walkQueries(q)].flatMap(x => x.clauses.filter(c => c.type === 'WITH')).map(c => String(c.name || '').replace(/\(.*$/, '').trim()).filter(Boolean);
  const d = dialect();
  body.replaceChildren(
    sec('STATEMENTS', PAL_STATEMENTS.map(block)),
    sec('CLAUSES', PAL_CLAUSES.map(block)),
    h('div', { class: 'pal-sec' }, h('h4', {}, 'COLUMNS'),
      colGroups.length ? colGroups : h('div', { class: 'pal-empty' }, 'Drop a table into FROM: its columns appear here, ready to drag.')),
    sec('TABLES', [...tables.filter(t => match(t.name)).map(t => chip(t.name, { k: 'tbl', v: t.name }, t.view ? 'view' : '')), ...ctes.filter(match).map(n => chip(n, { k: 'tbl', v: n }, 'cte'))]),
    ...Object.entries(FN_GROUPS).map(([g, list]) => sec(g, list.map(f => (Array.isArray(f) ? (match(f[0]) ? chip(f[0], f[1]) : null) : match(f) ? chip(f, { k: 'fn', v: f }) : null)))),
    sec('DATES · ' + d.toUpperCase(), (DATE_FNS[d] || DATE_FNS.sqlite).filter(match).map(f => chip(f, { k: 'fn', v: f }))),
    ...Object.entries(LOGIC).map(([g, list]) => sec(g, list.filter(match).map(v => chip(v, { k: OPS.has(v) ? 'op' : 'kw', v })))),
    sec('VALUES & SHAPE', MISC.filter(([l]) => match(l)).map(([l, s]) => chip(l, s))),
    sec('CASE', CASE_KW.filter(match).map(v => chip(v, { k: 'kw', v }))),
    sec('WINDOW', WINDOW.filter(([l]) => match(l)).map(([l, s]) => chip(l, s))),
    kit ? h('button', { class: 'pal-toggle', dataset: { act: 'pal-all' }, title: 'Back to the pieces of this level' }, 'SHOW LEVEL PIECES ONLY') : null,
  );
}

// ── Rail ──
function renderRail() {
  const scroll = $('.rail-scroll', root);
  const keep = scroll.scrollTop;
  scroll.replaceChildren(renderQuery(state.query, true));
  scroll.scrollTop = keep;
  if (state.activeSlot) { const el = scroll.querySelector(`.slot[data-sid="${CSS.escape(state.activeSlot)}"]`); if (el) el.classList.add('active'); else state.activeSlot = null; }
  if (focusToken) {
    const input = scroll.querySelector(`[data-focus="${CSS.escape(focusToken)}"]`);
    focusToken = null;
    if (input) { input.focus(); input.select && input.select(); }
  }
}

function renderQuery(q, isRoot) {
  const rail = h('div', { class: `rail ${isRoot ? '' : 'sub'} ${q.clauses.length ? '' : 'empty'}`, dataset: { drop: 'rail', q: q.id } });
  if (!q.clauses.length) {
    rail.append(isRoot ? emptyRail() : h('div', { class: 'rail-empty' }, h('b', {}, 'INNER QUERY'), h('p', {}, 'Drag SELECT, FROM, WHERE… here, or drop a table.')));
    return rail;
  }
  const warns = warnings(q);
  for (const c of q.clauses) rail.append(renderClause(c, q, warns.filter(w => w.clause === c.id)));
  return rail;
}

function emptyRail() {
  const all = state.schema.tables || [];
  const tables = (kit ? all.filter(t => kit.words.includes(t.name)) : all).slice(0, 12);
  return h('div', { class: 'rail-empty' },
    h('span', { class: 'drop-ico', html: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 16v3.5h16V16"/></svg>' }),
    h('b', {}, 'DROP A TABLE HERE'),
    h('p', {}, `Drag a table from the ${kit ? 'tray' : 'schema or the palette'} onto this board to start with SELECT * FROM it. Or drag blocks (SELECT, FROM, WHERE…): they snap into the right order on their own.`),
    tables.length ? h('div', { class: 'quick' }, tables.map(t => h('button', { dataset: { quick: t.name }, title: `SELECT * FROM ${t.name}` }, '▦ ' + t.name))) : h('p', { class: 'dim' }, 'This database has no tables yet. Start with a CREATE TABLE block.'));
}

const ORDER_NUM = { WITH: 0, INSERT: 1, UPDATE: 1, DELETE: 1, CREATE: 1, VALUES: 2, SET: 2, SELECT: 5, FROM: 1, JOIN: 2, WHERE: 3, GROUPBY: 4, HAVING: 5, ORDERBY: 6, LIMIT: 7, UNION: 8 };

function renderClause(c, q, warns) {
  const spec = CLAUSES[c.type];
  const head = h('div', { class: 'clause-head', dataset: { drag: 'clause-move', id: c.id }, title: 'Drag to the palette to remove' }, h('span', { class: 'grip' }, '⋮⋮'));
  const body = h('div', { class: 'clause-body' });
  const kw = c.type === 'JOIN' ? (c.join === 'INNER' ? 'JOIN' : `${c.join} JOIN`) : c.type === 'UNION' ? c.setop : spec.label;
  head.append(h('b', { class: 'ckw' }, kw));
  if (c.type === 'SELECT') head.append(h('label', { title: 'Remove duplicate rows' }, h('input', { type: 'checkbox', checked: c.distinct, dataset: { act: 'distinct', id: c.id } }), 'DISTINCT'));
  if (c.type === 'JOIN') head.append(select(['INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS'], c.join, { act: 'join', id: c.id }));
  if (c.type === 'UNION') head.append(select(['UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT'], c.setop, { act: 'setop', id: c.id }));
  if (c.type === 'LIMIT') {
    head.append(h('input', { type: 'text', class: 'limit-in', value: c.limit, placeholder: 'rows', dataset: { act: 'limit', id: c.id }, 'aria-label': 'Row limit' }),
      h('span', { class: 'order' }, 'OFFSET'), h('input', { type: 'text', class: 'limit-in', value: c.offset, placeholder: '0', dataset: { act: 'offset', id: c.id }, 'aria-label': 'Offset' }));
  }
  if (c.type === 'WITH') {
    head.append(h('input', { type: 'text', value: c.name, placeholder: 'name', dataset: { act: 'cte-name', id: c.id }, 'aria-label': 'Name of the CTE', title: 'Name, optionally with columns: team(id)' }), h('span', { class: 'order' }, 'AS ( … )'),
      h('label', { title: 'The query may read its own rows (trees, series)' }, h('input', { type: 'checkbox', checked: c.recursive, dataset: { act: 'recursive', id: c.id } }), 'RECURSIVE'));
  }
  if (c.type === 'CREATE') {
    head.append(h('input', { type: 'text', value: c.name, placeholder: 'table_name', dataset: { act: 'create-name', id: c.id }, 'aria-label': 'Table name' }),
      h('label', {}, h('input', { type: 'checkbox', checked: c.ifNotExists, dataset: { act: 'ifne', id: c.id } }), 'IF NOT EXISTS'));
  }
  head.append(h('span', { class: 'spacer' }));
  if (spec.order >= 10 && family(q) === 'select') head.append(h('span', { class: 'order', title: 'Logical order of work: when this clause runs' }, `STEP ${ORDER_NUM[c.type]}`));
  if (c.type === 'VALUES') head.append(h('button', { class: 'cbtn', dataset: { act: 'add-row', id: c.id }, title: 'Add a row of values' }, '+ ROW'));
  if (c.type === 'CREATE') head.append(h('button', { class: 'cbtn', dataset: { act: 'add-def', id: c.id }, title: 'Add a column' }, '+ COLUMN'));
  head.append(h('button', { class: 'cbtn', dataset: { act: 'codex', type: c.type }, title: 'Open the codex card' }, '?'), h('button', { class: 'cbtn x', dataset: { act: 'remove-clause', id: c.id }, title: 'Remove this clause' }, '×'));

  for (const s of spec.slots || []) {
    if (c.type === 'JOIN' && s.key === 'on' && c.join === 'CROSS') continue;
    const slot = renderSlot(c.slots[s.key], `${c.id}:${s.key}`, s.kind, placeholder(c.type, s));
    body.append(s.label ? h('div', { class: 'slot-row' }, h('span', { class: 'lbl' }, s.label), slot) : slot);
  }
  if (c.type === 'CREATE') body.append(renderDefs(c));
  if (c.query) body.append(renderQuery(c.query, false));
  const el = h('div', { class: `clause cl-c-${c.type}`, dataset: { cid: c.id } }, head);
  if ((spec.slots && spec.slots.length) || c.type === 'CREATE' || c.query) el.append(body);
  for (const w of warns) el.append(h('div', { class: 'clause-warn' }, w.msg));
  return el;
}

function placeholder(type, s) {
  if (s.kind === 'tables') return type === 'FROM' ? 'Drop a table (or a SUBQUERY)' : 'Drop a table';
  if (s.cols) return 'Drop the columns you will fill (optional)';
  if (s.kind === 'rows') return 'Click + ROW, or drop ( ) groups of values';
  if (type === 'SELECT') return 'Drop columns, *, functions — empty means *';
  if (type === 'SET') return 'column = value, column = value';
  if (type === 'GROUPBY') return 'Drop the columns that define a group';
  if (type === 'ORDERBY') return 'Drop columns, then ASC or DESC';
  if (s.key === 'on') return 'a.key = b.key — filled for you when a foreign key links the tables';
  return 'Drop a condition: column, operator, value (AND / OR to combine)';
}

function select(options, value, dataset) {
  return h('select', { dataset }, options.map(o => h('option', { value: o, selected: o === value }, o)));
}

function renderSlot(arr, sid, kind, ph) {
  const slot = h('div', { class: 'slot', dataset: { drop: 'slot', sid, kind, ph } });
  const list = kind === 'list' || kind === 'rows';
  arr.forEach((t, i) => {
    if (i > 0 && list && needsComma(arr[i - 1], t)) slot.append(h('i', { class: 'comma' }, ','));
    slot.append(renderToken(t, sid));
  });
  return slot;
}

function renderToken(t, sid) {
  const base = { class: `tok k-${t.k}`, dataset: { drag: 'tok', id: t.id, tok: '' }, tabindex: '0' };
  const x = h('button', { class: 'tx', dataset: { act: 'remove-tok', id: t.id }, title: 'Remove', tabindex: '-1' }, '×');
  switch (t.k) {
    case 'col': {
      const showQ = qualifies(t, sid);
      return h('span', { ...base, title: `${t.t}.${t.v}` }, showQ ? h('i', { class: 'tq' }, `${showQ}.`) : null, t.v, x);
    }
    case 'tbl':
      return h('span', { ...base, title: `Table ${t.v}` }, '▦ ', t.v, h('input', { class: 'alias', value: t.alias, placeholder: 'as…', size: Math.max(3, (t.alias || '').length + 1), dataset: { act: 'alias', id: t.id }, 'aria-label': `Alias for ${t.v}` }), x);
    case 'fn':
      return h('span', base, h('b', {}, t.v + '('), renderInner(t.args, `${t.id}:args`), h('b', {}, ')'), x);
    case 'grp':
      return h('span', base, h('b', {}, '('), renderInner(t.items, `${t.id}:items`), h('b', {}, ')'), x);
    case 'lit': {
      const text = !/^-?\d+(\.\d+)?$/.test(String(t.v).trim()) && !/^(NULL|TRUE|FALSE)$/i.test(String(t.v).trim()) && !/^'.*'$/.test(String(t.v).trim());
      return h('span', base, text ? h('span', { class: 'q' }, "'") : null,
        h('input', { value: t.v, placeholder: 'value', size: Math.max(4, String(t.v).length + 1), list: `dl-${t.id}`, dataset: { act: 'lit', id: t.id, focus: t.id }, 'aria-label': 'Value' }),
        h('datalist', { id: `dl-${t.id}` }), text ? h('span', { class: 'q' }, "'") : null, x);
    }
    case 'ident':
      return h('span', base, h('input', { value: t.v, placeholder: 'name', size: Math.max(4, String(t.v).length + 1), dataset: { act: 'ident', id: t.id, focus: t.id }, 'aria-label': 'Name' }), x);
    case 'raw':
      return h('span', base, h('input', { value: t.v, placeholder: 'SQL text', size: Math.max(8, String(t.v).length + 1), dataset: { act: 'raw', id: t.id, focus: t.id }, 'aria-label': 'SQL text' }), x);
    case 'sub':
      return h('div', base, h('div', { class: 'sub-head' }, 'SUBQUERY', h('input', { class: 'alias', value: t.alias, placeholder: 'alias', dataset: { act: 'alias', id: t.id } }), x), renderQuery(t.query, false));
    case 'star':
      return h('span', base, '*', x);
    default:
      return h('span', base, t.v, x);
  }
}

function renderInner(arr, sid) {
  const slot = h('span', { class: 'inner', dataset: { drop: 'slot', sid, kind: 'list' } });
  arr.forEach((t, i) => {
    if (i > 0 && needsComma(arr[i - 1], t)) slot.append(h('i', { class: 'comma' }, ','));
    slot.append(renderToken(t, sid));
  });
  return slot;
}

function qualifies(t, sid) {
  const q = queryOfSlot(state.query, sid);
  const srcs = sources(q);
  const s = (t.src && srcs.find(x => x.id === t.src)) || srcs.find(x => x.table === t.t);
  if (!s) return t.t;
  return srcs.length > 1 ? (s.alias || s.table) : '';
}

function renderDefs(c) {
  return h('div', { class: 'defs' },
    h('div', { class: 'def-row def-head' }, h('span', {}, 'COLUMN'), h('span', {}, 'TYPE'), h('span', {}, 'PK'), h('span', {}, 'NOT NULL'), h('span', {}, 'UNIQUE'), h('span', {}, 'DEFAULT'), h('span', {}, 'CHECK'), h('span', {})),
    c.defs.map(d => h('div', { class: 'def-row' },
      h('input', { type: 'text', value: d.name, placeholder: 'column', dataset: { act: 'def', id: c.id, def: d.id, f: 'name' } }),
      h('select', { dataset: { act: 'def', id: c.id, def: d.id, f: 'type' } }, [...new Set([d.type, ...TYPES])].map(t => h('option', { value: t, selected: t === d.type }, t))),
      ...['pk', 'nn', 'uq'].map(f => h('label', {}, h('input', { type: 'checkbox', checked: d[f], dataset: { act: 'def', id: c.id, def: d.id, f } }))),
      h('input', { type: 'text', value: d.dflt, placeholder: '—', dataset: { act: 'def', id: c.id, def: d.id, f: 'dflt' } }),
      h('input', { type: 'text', value: d.check, placeholder: 'e.g. x > 0', dataset: { act: 'def', id: c.id, def: d.id, f: 'check' } }),
      h('button', { class: 'cbtn x', dataset: { act: 'rm-def', id: c.id, def: d.id }, title: 'Remove column' }, '×'))));
}

// ── SQL strip ──
function renderSql() {
  const strip = $('.sql-strip', root);
  const sql = compile(state.query, dialect());
  const steps = state.settings.readout ? readout(state.query) : [];
  const d = state.settings.dialect;
  strip.replaceChildren(
    h('div', { class: 'sql-head' }, h('span', { class: 'tag' }, 'SQL'),
      h('select', { dataset: { act: 'dialect' }, title: 'How the blocks are written for each database', 'aria-label': 'Dialect' },
        [['auto', `AUTO · ${(state.target ? state.target.dialect : 'sqlite').toUpperCase()}`], ['sqlite', 'SQLITE'], ['postgres', 'POSTGRESQL'], ['mysql', 'MYSQL'], ['mssql', 'SQL SERVER']].map(([v, l]) => h('option', { value: v, selected: v === d }, l))),
      h('span', { class: 'spacer' }),
      h('button', { dataset: { act: 'readout' }, 'aria-pressed': String(!!state.settings.readout), title: 'Show the order in which the database does the work' }, 'ORDER OF WORK'),
      h('button', { dataset: { act: 'copy' }, disabled: !sql, title: 'Copy the SQL' }, 'COPY'),
      h('button', { dataset: { act: 'to-code' }, disabled: !sql, title: 'Continue in the CODE editor with this SQL' }, 'EDIT AS CODE')),
    h('div', { class: `sql-body ${steps.length ? '' : 'no-read'}` },
      h('pre', { class: 'sql-code', html: sql ? highlight(sql) : '<span class="dim">-- the SQL of your blocks appears here</span>' }),
      steps.length ? h('ol', { class: 'readout' }, h('span', { class: 'hdr' }, 'ORDER OF WORK'), steps.map(s => h('li', {}, h('b', {}, s.step), h('span', {}, s.text)))) : null));
}

// ── Events ──
function onClick(e) {
  const quick = e.target.closest('[data-quick]');
  if (quick) { startWithTable(quick.dataset.quick); return; }
  const act = e.target.closest('[data-act]');
  const a = act && act.dataset.act;
  if (a && act.tagName === 'BUTTON') {
    const id = act.dataset.id;
    if (a === 'remove-tok') { pushUndo(); removeById(id); commit(); return; }
    if (a === 'remove-clause') { pushUndo(); removeById(id); commit(); return; }
    if (a === 'codex') { emit('codex', CLAUSE_CONCEPT[act.dataset.type]); return; }
    if (a === 'add-row') { pushUndo(); addRow(id); commit(); return; }
    if (a === 'add-def') { pushUndo(); const c = locate(state.query, id).clause; const d = newDef(''); c.defs.push(d); commit(); return; }
    if (a === 'rm-def') { pushUndo(); const c = locate(state.query, id).clause; c.defs = c.defs.filter(d => d.id !== act.dataset.def); commit(); return; }
    if (a === 'copy') { navigator.clipboard.writeText(compile(state.query, dialect())); toast('COPIED', 'SQL is on the clipboard.'); return; }
    if (a === 'to-code') { emit('to-code', compile(state.query, dialect())); return; }
    if (a === 'readout') { state.settings.readout = !state.settings.readout; saveSettings(); renderSql(); return; }
    if (a === 'pal-all') { palAll = !palAll; renderPalette(); $('.pal-body', root).scrollTop = 0; return; }
  }
  const block = e.target.closest('[data-drag="clause"]');
  if (block && root.contains(block)) { addClauseByType(block.dataset.type, state.query); return; }
  const pchip = e.target.closest('[data-drag="pal"]');
  if (pchip) { clickInsert(JSON.parse(pchip.dataset.spec)); return; }
  const slot = e.target.closest('.slot');
  if (slot && (e.target === slot || e.target.classList.contains('comma'))) setActiveSlot(slot.dataset.sid);
  const tok = e.target.closest('.tok');
  if (tok && !e.target.closest('input')) { const s = tok.parentElement.closest('[data-sid]'); if (s) setActiveSlot(s.dataset.sid); }
}

function setActiveSlot(sid) {
  if (state.activeSlot === sid) return;
  state.activeSlot = sid;
  $$('.slot.active, .inner.active', root).forEach(s => s.classList.remove('active'));
  const el = root.querySelector(`[data-sid="${CSS.escape(sid)}"]`);
  if (el) el.classList.add('active');
  renderPalette();
}

function onInput(e) {
  const t = e.target;
  const a = t.dataset.act;
  if (!a) return;
  const id = t.dataset.id;
  if (['lit', 'ident', 'raw', 'alias'].includes(a)) {
    const loc = locate(state.query, id);
    if (!loc) return;
    if (a === 'alias') loc.token.alias = t.value.trim().replace(/\s+/g, '_');
    else loc.token.v = t.value;
    t.size = Math.max(a === 'raw' ? 8 : a === 'alias' ? 3 : 4, t.value.length + 1);
    if (a === 'lit') {
      const tok = t.closest('.tok');
      const text = !/^-?\d+(\.\d+)?$/.test(t.value.trim()) && !/^(NULL|TRUE|FALSE)$/i.test(t.value.trim()) && !/^'.*'$/.test(t.value.trim());
      tok.querySelectorAll('.q').forEach(q => { q.style.visibility = text ? 'visible' : 'hidden'; });
    }
    softUpdate();
    return;
  }
  const c = id && locate(state.query, id) && locate(state.query, id).clause;
  if (!c) return;
  if (a === 'limit') c.limit = t.value.replace(/[^\d]/g, '');
  if (a === 'offset') c.offset = t.value.replace(/[^\d]/g, '');
  if (a === 'cte-name') c.name = t.value;
  if (a === 'create-name') c.name = t.value;
  if (a === 'def' && t.type === 'text') { const d = c.defs.find(x => x.id === t.dataset.def); d[t.dataset.f] = t.value; }
  softUpdate();
}

function onChange(e) {
  const t = e.target;
  const a = t.dataset.act;
  if (!a) return;
  if (a === 'dialect') { state.settings.dialect = t.value; saveSettings(); renderBuilder(); emit('dialect'); return; }
  const c = t.dataset.id && locate(state.query, t.dataset.id) && locate(state.query, t.dataset.id).clause;
  if (!c) { if (['lit', 'ident', 'raw', 'alias'].includes(a)) renderRail(); return; }
  pushUndo();
  if (a === 'distinct') c.distinct = t.checked;
  if (a === 'join') { c.join = t.value; if (t.value === 'CROSS') c.slots.on = []; }
  if (a === 'setop') c.setop = t.value;
  if (a === 'recursive') c.recursive = t.checked;
  if (a === 'ifne') c.ifNotExists = t.checked;
  if (a === 'def') { const d = c.defs.find(x => x.id === t.dataset.def); d[t.dataset.f] = t.type === 'checkbox' ? t.checked : t.value; }
  commit();
}

let softTimer = null;
function softUpdate() {
  renderSql();
  clearTimeout(softTimer);
  softTimer = setTimeout(() => emit('query'), 120);
}

function onKey(e) {
  const tok = e.target.classList && e.target.classList.contains('tok') ? e.target : null;
  if (tok && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); pushUndo(); removeById(tok.dataset.id); commit(); return; }
  if (tok && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.altKey) {
    e.preventDefault();
    const loc = locate(state.query, tok.dataset.id);
    const j = loc.index + (e.key === 'ArrowLeft' ? -1 : 1);
    if (j < 0 || j >= loc.arr.length) return;
    pushUndo();
    loc.arr.splice(loc.index, 1);
    loc.arr.splice(j, 0, loc.token);
    focusToken = null;
    commit();
    const el = root.querySelector(`.tok[data-id="${CSS.escape(loc.token.id)}"]`);
    if (el) el.focus();
    return;
  }
  if (e.key === 'Enter' && e.target.matches('.tok input')) { e.preventDefault(); e.target.blur(); }
}

function onFocusIn(e) {
  const t = e.target;
  if (t.dataset && t.dataset.act === 'lit') suggestValues(t);
}

async function suggestValues(input) {
  const loc = locate(state.query, input.dataset.id);
  if (!loc || !state.target) return;
  let col = null;
  for (let i = loc.index - 1; i >= 0; i--) { if (loc.arr[i].k === 'col') { col = loc.arr[i]; break; } }
  if (!col) {
    const owner = input.closest('.tok.k-grp');
    if (owner) { const gl = locate(state.query, owner.dataset.id); if (gl) for (let i = gl.index - 1; i >= 0; i--) if (gl.arr[i].k === 'col') { col = gl.arr[i]; break; } }
  }
  if (!col || !col.t) return;
  const key = `${state.target.name}:${col.t}.${col.v}`;
  let vals = suggestCache.get(key);
  if (!vals) {
    const d = state.target.dialect;
    const sql = `SELECT DISTINCT ${qi(col.v, d)} FROM ${qname(col.t, d)} WHERE ${qi(col.v, d)} IS NOT NULL ORDER BY 1 LIMIT 40`;
    try {
      const res = await state.target.run(sql, { noSnapshot: true, max: 40 });
      const set = res.results && res.results.find(r => r.columns);
      vals = set ? set.rows.map(r => r[0]) : [];
    } catch { vals = []; }
    suggestCache.set(key, vals);
  }
  const dl = document.getElementById(`dl-${input.dataset.id}`);
  if (dl) dl.replaceChildren(...vals.map(v => h('option', { value: String(v) })));
}
export const clearSuggestions = () => suggestCache.clear();

// ── Model operations shared with drag and drop ──
function removeById(id) {
  const loc = locate(state.query, id);
  if (!loc) return null;
  if (loc.clauses) { loc.clauses.splice(loc.index, 1); return loc.clause; }
  loc.arr.splice(loc.index, 1);
  return loc.token;
}

export function makeToken(spec) {
  switch (spec.k) {
    case 'col': return T.col(spec.t, spec.v, spec.src);
    case 'tbl': return T.tbl(spec.v);
    case 'fn': return T.fn(spec.v, spec.star ? [T.star()] : []);
    case 'kw': return T.kw(spec.v);
    case 'op': return T.op(spec.v);
    case 'lit': return T.lit(spec.v || '');
    case 'ident': return T.ident(spec.v || '');
    case 'grp': return T.grp([]);
    case 'sub': { const q = newQuery(); addClause(q, 'SELECT'); addClause(q, 'FROM'); return T.sub(q); }
    case 'star': return T.star();
    case 'raw': return T.raw(spec.v || '');
    default: return null;
  }
}

function slotSpec(sid) {
  const [owner, key] = sid.split(':');
  const hit = locate(state.query, owner);
  return hit && hit.clause ? (CLAUSES[hit.clause.type].slots || []).find(s => s.key === key) || null : null;
}

function slotKind(sid) {
  const el = root && root.querySelector(`[data-sid="${CSS.escape(sid)}"]`);
  if (el) return el.dataset.kind;
  const [owner, key] = sid.split(':');
  const hit = locate(state.query, owner);
  if (hit && hit.clause) return ((CLAUSES[hit.clause.type].slots || []).find(s => s.key === key) || {}).kind;
  return 'list';
}

export function acceptsToken(kind, k, sid) {
  if (kind === 'tables') {
    const clauseType = (locate(state.query, sid.split(':')[0]) || {}).clause?.type;
    return k === 'tbl' || (k === 'sub' && clauseType === 'FROM');
  }
  if (sid.endsWith(':cols')) return k === 'col';
  if (kind === 'rows') return k === 'grp';
  return k !== 'tbl';
}

export function insertToken(sid, index, payload) {
  const q = state.query;
  const arr = slotArray(q, sid);
  if (!arr) return;
  pushUndo();
  let tok;
  if (payload.move) {
    const loc = locate(q, payload.id);
    if (!loc || !loc.arr) return;
    loc.arr.splice(loc.index, 1);
    if (loc.arr === arr && loc.index < index) index--;
    tok = loc.token;
  } else {
    tok = makeToken(payload.spec);
  }
  if (!tok) return;
  const spec = slotSpec(sid);
  if (spec && spec.max && arr.length >= spec.max) arr.splice(0, arr.length);
  index = Math.max(0, Math.min(index ?? arr.length, arr.length));
  arr.splice(index, 0, tok);
  const level = queryOfSlot(q, sid);
  let focus = null;
  if (tok.k === 'lit' || tok.k === 'raw' || tok.k === 'ident') focus = tok.id;
  if (!payload.move) {
    if (tok.k === 'kw' && tok.v === 'AS') { const id = T.ident(''); arr.splice(index + 1, 0, id); focus = id.id; }
    if (tok.k === 'kw' && (tok.v === 'IN' || tok.v === 'NOT IN') && !(arr[index + 1] && ['grp', 'sub'].includes(arr[index + 1].k))) arr.splice(index + 1, 0, T.grp([]));
    if (tok.k === 'kw' && tok.v === 'BETWEEN') { const a = T.lit(''); arr.splice(index + 1, 0, a, T.kw('AND'), T.lit('')); focus = a.id; }
    if (tok.k === 'kw' && (tok.v === 'EXISTS' || tok.v === 'NOT EXISTS')) { const s = makeToken({ k: 'sub' }); arr.splice(index + 1, 0, s); }
    if (tok.k === 'kw' && tok.v === 'LIKE' && !(arr[index + 1] && arr[index + 1].k === 'lit')) { const a = T.lit('%'); arr.splice(index + 1, 0, a); focus = a.id; }
  }
  if (tok.k === 'col') autoSource(level, tok);
  if (tok.k === 'tbl') autoTable(level, sid, tok);
  commit({ focus });
}

function autoSource(level, tok) {
  if (!state.settings.autoLink || !tok.t) return;
  const srcs = sources(level);
  if (srcs.some(s => s.table === tok.t || s.id === tok.src)) return;
  for (let p = parentQuery(level); p; p = parentQuery(p)) if (sources(p).some(s => s.table === tok.t)) return;
  const fam = family(level);
  if (fam !== 'select' && fam !== 'insert') return;
  const from = level.clauses.find(c => c.type === 'FROM');
  if (!from) {
    const { clause } = addClause(level, 'FROM');
    const t = T.tbl(tok.t);
    clause.slots.main.push(t);
    tok.src = t.id;
    if (!level.clauses.some(c => c.type === 'SELECT')) addClause(level, 'SELECT');
    toast('FROM ADDED', `Columns need a table: FROM ${tok.t} was added for you.`, 'green');
    return;
  }
  if (!from.slots.main.length) { const t = T.tbl(tok.t); from.slots.main.push(t); tok.src = t.id; return; }
  const link = fkLink(tok.t, srcs);
  if (link) {
    const j = newJoin(level, tok.t, link);
    tok.src = j.tblId;
    toast('AUTO-LINK', `${tok.t} joined: ON ${link.text}`, 'violet');
  } else {
    toast('TABLE NOT IN QUERY', `${tok.t} is not in FROM or a JOIN. Add a JOIN with ${tok.t} and an ON condition.`, 'amber');
  }
}

function parentQuery(q) {
  for (const p of walkQueries(state.query)) {
    for (const c of p.clauses) {
      if (c.query === q) return p;
      for (const arr of Object.values(c.slots)) if (findSub(arr, q)) return p;
    }
  }
  return null;
}
function findSub(arr, q) { return arr.some(t => (t.k === 'sub' && t.query === q) || (t.args && findSub(t.args, q)) || (t.items && findSub(t.items, q))); }

function fkLink(table, srcs) {
  const tables = state.schema.tables || [];
  const nt = tables.find(t => t.name === table);
  for (const s of srcs) {
    if (!s.table) continue;
    const st = tables.find(t => t.name === s.table);
    if (!st) continue;
    const a = (nt && nt.fks || []).find(f => f.table === s.table);
    if (a) return { from: { table, col: a.from }, to: { table: s.table, col: a.to, src: s.id }, text: `${table}.${a.from} = ${s.alias || s.table}.${a.to}` };
    const b = (st.fks || []).find(f => f.table === table);
    if (b) return { from: { table, col: b.to }, to: { table: s.table, col: b.from, src: s.id }, text: `${table}.${b.to} = ${s.alias || s.table}.${b.from}` };
  }
  return null;
}

function newJoin(level, table, link) {
  const { clause } = addClause(level, 'JOIN');
  const t = T.tbl(table);
  clause.slots.main.push(t);
  clause.slots.on.push(T.col(link.from.table, link.from.col, t.id), T.op('='), T.col(link.to.table, link.to.col, link.to.src));
  return { clause, tblId: t.id };
}

function autoTable(level, sid, tok) {
  const srcs = sources(level).filter(s => s.id !== tok.id);
  const same = srcs.filter(s => s.table === tok.v);
  if (same.length) {
    const base = tok.v.replace(/[^a-z]/gi, '').slice(0, 1).toLowerCase() || 't';
    same.forEach((s, i) => { if (!s.alias) { const loc = locate(state.query, s.id); if (loc && loc.token) loc.token.alias = `${base}${i + 1}`; } });
    tok.alias = `${base}${same.length + 1}`;
    toast('ALIAS ADDED', `${tok.v} appears twice, so the copies are named ${same.map((s, i) => s.alias || base + (i + 1)).join(', ')} and ${tok.alias}.`, 'violet');
  }
  const [owner] = sid.split(':');
  const hit = locate(state.query, owner);
  if (state.settings.autoLink && hit && hit.clause && hit.clause.type === 'JOIN' && !hit.clause.slots.on.length && hit.clause.join !== 'CROSS') {
    const link = fkLink(tok.v, srcs);
    if (link) {
      hit.clause.slots.on.push(T.col(link.from.table, link.from.col, tok.id), T.op('='), T.col(link.to.table, link.to.col, link.to.src));
      toast('AUTO-LINK', `ON ${link.text}`, 'violet');
    }
  }
}

export function addClauseByType(type, q = state.query, opts = {}) {
  const [base, variant] = type.split(':');
  if (!canAdd(q, base)) {
    if (CLAUSES[base].head && q === state.query) {
      toast('ONE STATEMENT AT A TIME', `The board holds a ${family(q).toUpperCase()} statement.`, 'amber', { label: `CLEAR AND START ${CLAUSES[base].label}`, run: () => { pushUndo(); state.query = newQuery(); addClauseByType(type); } });
    } else toast('NOT HERE', `${CLAUSES[base].label} does not fit a ${family(q).toUpperCase()} statement.`, 'amber');
    return null;
  }
  pushUndo();
  const { clause, existed } = addClause(q, base);
  if (variant) clause.join = variant;
  if (!existed) {
    if (base === 'SELECT' && !q.clauses.some(c => c.type === 'FROM') && family(q) === 'select') addClause(q, 'FROM');
    if (base === 'UPDATE') addClause(q, 'SET');
    if (base === 'INSERT') addClause(q, 'VALUES');
    if (base === 'UNION') { addClause(clause.query, 'SELECT'); addClause(clause.query, 'FROM'); }
    if (base === 'WITH') { addClause(clause.query, 'SELECT'); addClause(clause.query, 'FROM'); if (!q.clauses.some(c => c.type === 'SELECT')) { addClause(q, 'SELECT'); addClause(q, 'FROM'); } }
  }
  commit();
  flash(clause.id);
  if (!opts.quiet && existed) toast(`${CLAUSES[base].label} IS ALREADY HERE`, 'A statement has only one of this clause.', '');
  return clause;
}

export function addClauseToRail(type, qid) {
  const q = [...walkQueries(state.query)].find(x => x.id === qid) || state.query;
  return addClauseByType(type, q);
}

function flash(id) {
  requestAnimationFrame(() => {
    const el = root.querySelector(`.clause[data-cid="${CSS.escape(id)}"]`);
    if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
}

export function startWithTable(table, column) {
  pushUndo();
  const q = newQuery();
  const sel = addClause(q, 'SELECT').clause;
  const from = addClause(q, 'FROM').clause;
  const t = T.tbl(table);
  from.slots.main.push(t);
  if (column) sel.slots.main.push(T.col(table, column, t.id));
  state.query = q;
  state.activeSlot = `${sel.id}:main`;
  commit();
}

export function dropOnEmptyRail(qid, payload) {
  const target = [...walkQueries(state.query)].find(x => x.id === qid);
  if (!target) return;
  const spec = payload.move ? locate(state.query, payload.id)?.token : payload.spec;
  if (!spec) return;
  if (target === state.query && (spec.k === 'tbl' || spec.k === 'col')) {
    if (payload.move) removeById(payload.id);
    startWithTable(spec.k === 'tbl' ? spec.v : spec.t, spec.k === 'col' ? spec.v : null);
    return;
  }
  pushUndo();
  if (payload.move) removeById(payload.id);
  const sel = addClause(target, 'SELECT').clause;
  const from = addClause(target, 'FROM').clause;
  if (spec.k === 'tbl') from.slots.main.push(T.tbl(spec.v));
  else if (spec.k === 'col') { const t = T.tbl(spec.t); from.slots.main.push(t); sel.slots.main.push(T.col(spec.t, spec.v, t.id)); }
  else { const tok = makeToken(spec); if (tok) sel.slots.main.push(tok); }
  commit();
}

export function removeDragged(payload) {
  pushUndo();
  removeById(payload.id);
  commit();
}

function clickInsert(spec) {
  const q = state.query;
  let sid = state.activeSlot;
  if (sid && !slotArray(q, sid)) sid = null;
  if (sid && !acceptsToken(slotKind(sid), spec.k, sid)) sid = null;
  if (!sid) {
    if (spec.k === 'tbl') {
      if (!q.clauses.length) { startWithTable(spec.v); return; }
      const from = q.clauses.find(c => c.type === 'FROM') || (canAdd(q, 'FROM') && addClause(q, 'FROM').clause);
      const head = q.clauses.find(c => ['UPDATE', 'DELETE', 'INSERT'].includes(c.type));
      const target = head && !head.slots.main.length ? head : from;
      if (target) sid = `${target.id}:main`;
      if (target && target.slots.main.length && target === from) {
        const j = addClause(q, 'JOIN').clause;
        sid = `${j.id}:main`;
      }
    } else if (spec.k === 'col' || spec.k === 'fn' || spec.k === 'star') {
      const fam = family(q);
      const clause = fam === 'update' ? q.clauses.find(c => c.type === 'SET') : fam === 'delete' ? q.clauses.find(c => c.type === 'WHERE') || addClause(q, 'WHERE').clause : q.clauses.find(c => c.type === 'SELECT') || (canAdd(q, 'SELECT') ? addClause(q, 'SELECT').clause : null);
      if (clause) sid = `${clause.id}:main`;
    }
  }
  if (!sid) { toast('PICK A SLOT', 'Click a slot on the board first (it lights up), then click pieces to add them there. Or drag the piece.', 'amber'); return; }
  state.activeSlot = sid;
  insertToken(sid, Infinity, { spec, move: false });
}

function addRow(id) {
  const c = locate(state.query, id).clause;
  const ins = state.query.clauses.find(x => x.type === 'INSERT');
  const n = ins && ins.slots.cols.length ? ins.slots.cols.length : 1;
  c.slots.main.push(T.grp(Array.from({ length: n }, () => T.lit(''))));
}

export function previewClause(qid, type) {
  clearPreview();
  const rail = root.querySelector(`.rail[data-q="${CSS.escape(qid)}"]`);
  const q = [...walkQueries(state.query)].find(x => x.id === qid);
  if (!rail || !q) return;
  const base = type.split(':')[0];
  if (!canAdd(q, base) || (!CLAUSES[base].multi && q.clauses.some(c => c.type === base))) return;
  const order = CLAUSES[base].order;
  const clauses = [...rail.children].filter(c => c.classList.contains('clause'));
  let before = null;
  for (const el of clauses) { const c = q.clauses.find(x => x.id === el.dataset.cid); if (c && CLAUSES[c.type].order > order) { before = el; break; } }
  const ghost = h('div', { class: 'clause-ghost' }, `${type.includes(':') ? 'LEFT JOIN' : CLAUSES[base].label} GOES HERE`);
  if (rail.classList.contains('empty')) return;
  rail.insertBefore(ghost, before);
}
export function clearPreview() { if (root) $$('.clause-ghost', root).forEach(g => g.remove()); }

export function queryById(qid) { return [...walkQueries(state.query)].find(x => x.id === qid); }
