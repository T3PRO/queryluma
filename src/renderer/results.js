// Results dock: RESULT grid, TARGET (mission), PIPELINE (rows after each step), PLAN and HISTORY.
import { h, $, $$, fmtNum, fmtMs, highlight } from './dom.js';
import { state, emit, saveSettings } from './state.js';
import { pipeline } from '../shared/compile.js';

let tab = 'result';
let pickSet = null;
let pipeData = null;
let planData = null;

export function mountDock() {
  $('#dock-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-dtab]');
    if (b) { tab = b.dataset.dtab; renderDock(); if (tab === 'pipeline') emit('need-pipeline'); if (tab === 'plan') emit('need-plan'); }
  });
  $('#dock-body').addEventListener('click', e => {
    const s = e.target.closest('[data-set]');
    if (s) { pickSet = Number(s.dataset.set); renderDock(); }
    const hi = e.target.closest('[data-hist]');
    if (hi) emit('load-history', state.history[Number(hi.dataset.hist)]);
  });
  const grip = $('.resize-row');
  grip.addEventListener('pointerdown', e => {
    e.preventDefault();
    grip.classList.add('dragging');
    const y0 = e.clientY, h0 = $('#dock').getBoundingClientRect().height;
    const max = $('#stage').getBoundingClientRect().height - 180;
    const move = ev => { const v = Math.max(120, Math.min(max, h0 - (ev.clientY - y0))); document.documentElement.style.setProperty('--dock-h', v + 'px'); state.settings.dockH = Math.round(v); };
    const up = () => { grip.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); saveSettings(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  renderDock();
}

export function showTab(name) { tab = name; renderDock(); }
export const currentTab = () => tab;
export function setPipeline(data) { pipeData = data; if (tab === 'pipeline') renderDock(); }
export function setPlan(data) { planData = data; if (tab === 'plan') renderDock(); }
export function resetSetPick() { pickSet = null; }

export function renderDock() {
  const r = state.result;
  const m = state.mission;
  const level = state.screen === 'level';
  const tabs = (level ? [['result', 'YOUR RESULT'], ['target', 'TARGET'], ['pipeline', 'ROW FLOW']] : [['result', 'RESULT'], m && m.expected ? ['target', 'TARGET'] : null, ['pipeline', 'PIPELINE'], ['plan', 'PLAN'], ['history', 'HISTORY']]).filter(Boolean);
  if (!tabs.some(t => t[0] === tab)) tab = 'result';
  let status = '';
  if (state.running) status = '<b>RUNNING…</b>';
  else if (r) {
    const sets = r.results.filter(x => x.columns);
    const last = sets[sets.length - 1];
    const writes = r.results.filter(x => !x.columns).reduce((s, x) => s + (x.changes || 0), 0);
    status = (r.error ? '<span class="err">ERROR</span> · ' : '') + (last ? `<b>${fmtNum(last.total ?? last.rows.length)}</b> ROWS` : writes ? `<b>${fmtNum(writes)}</b> CHANGED` : `${r.results.length} STATEMENT${r.results.length === 1 ? '' : 'S'}`) +
      ` · ${fmtMs(r.ms || 0)} · ${(r.engine || 'sqlite').toUpperCase()}`;
  }
  $('#dock-tabs').replaceChildren(...tabs.map(([id, label]) => h('button', { class: 'dt', role: 'tab', 'aria-selected': String(id === tab), dataset: { dtab: id } }, label,
    id === 'history' && state.history.length ? h('span', { class: 'n' }, state.history.length) : null)), h('span', { class: 'status', html: status }));
  const body = $('#dock-body');
  body.replaceChildren(...(tab === 'result' ? resultView(r) : tab === 'target' ? targetView(m) : tab === 'pipeline' ? pipeView() : tab === 'plan' ? planView() : historyView()));
}

function resultView(r) {
  if (!r) return [h('div', { class: 'dock-empty' }, h('b', {}, 'NO RESULT YET'), h('span', {}, 'Build a query and press RUN (Ctrl + Enter).'))];
  const out = [];
  const v = state.mission && state.mission.verdict;
  if (v) out.push(h('div', { class: `verdict-banner ${v.ok ? 'ok' : 'bad'}` }, h('b', {}, v.ok ? '✓ MATCH' : '✗ NOT YET'), h('span', {}, v.ok ? 'Your result matches the target.' : v.reason)));
  const sets = r.results.map((x, i) => ({ ...x, i }));
  const withRows = sets.filter(x => x.columns);
  if (sets.length > 1) {
    out.push(h('div', { class: 'res-bar' }, sets.map(x => h('button', { dataset: { set: x.i }, 'aria-pressed': String((pickSet ?? (withRows.at(-1) || sets.at(-1)).i) === x.i) },
      `#${x.i + 1} ${x.columns ? `${(x.sql.match(/^\s*(\w+)/) || ['', 'QUERY'])[1].toUpperCase()} · ${fmtNum(x.total ?? x.rows.length)} rows` : `${x.command || 'OK'}${x.changes ? ` · ${x.changes} changed` : ''}`}`))));
  }
  if (r.error) out.push(errorBox(r.error));
  const pick = sets.find(x => x.i === pickSet) || withRows.at(-1);
  if (pick && pick.columns) out.push(...grid(pick, r.mark));
  else if (!r.error) {
    const msgs = sets.filter(x => !x.columns);
    out.push(...msgs.map(x => h('div', { class: 'msg ok' }, h('b', {}, `${x.command || 'DONE'} `), x.changes != null ? `${fmtNum(x.changes)} row(s) changed.` : 'Done.', h('br'), h('code', {}, x.sql.slice(0, 300)))));
    if (!msgs.length) out.push(h('div', { class: 'dock-empty' }, h('b', {}, 'NO ROWS'), h('span', {}, 'The statement ran without returning rows.')));
  }
  if (r.after) out.push(h('div', { class: 'res-note' }, `TABLE AFTER YOUR CHANGE — ${r.after.title}`), ...grid(r.after.set));
  return out;
}

export function grid(set, mark) {
  const cols = set.columns;
  const rows = set.rows;
  const isNum = v => typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && v.length < 24);
  const numeric = cols.map((_, j) => rows.slice(0, 40).some(r => r[j] !== null && r[j] !== undefined) && rows.slice(0, 40).every(r => r[j] === null || r[j] === undefined || isNum(r[j])));
  const table = h('table', { class: 'grid' },
    h('thead', {}, h('tr', {}, h('th', { class: 'rn' }, '#'), cols.map(c => h('th', {}, c)))),
    h('tbody', {}, rows.map((r, i) => h('tr', { class: mark && mark.has(i) ? 'bad' : '' }, h('td', { class: 'rn' }, i + 1),
      r.map((v, j) => v === null || v === undefined ? h('td', { class: 'null' }, 'NULL') : h('td', { class: numeric[j] ? 'num' : '', title: String(v).length > 40 ? String(v) : null }, fmtCell(v)))))));
  const out = [table];
  if (set.truncated) out.push(h('div', { class: 'res-note' }, `Showing ${fmtNum(rows.length)} of ${set.capped ? 'more than ' : ''}${fmtNum(set.total)} rows.`));
  if (!rows.length) out.push(h('div', { class: 'res-note' }, '0 rows. The columns above are what the query would return.'));
  return out;
}

const fmtCell = v => (typeof v === 'number' && !Number.isInteger(v) ? String(Math.round(v * 1e6) / 1e6) : String(v));

const EXPLAIN = [
  [/no such column: ([\w.]+)/i, m => `The database does not know the column ${m[1]}. Check the spelling, or which table it belongs to.`],
  [/no such table: ([\w.]+)/i, m => `There is no table ${m[1]} in this database. Look at the SCHEMA tab.`],
  [/ambiguous column name: (\w+)/i, m => `Several joined tables have a column ${m[1]}. Say which one: table.${m[1]}.`],
  [/misuse of aggregate/i, () => 'An aggregate (COUNT, SUM…) is used where rows are not grouped yet, for example in WHERE. Move the test to HAVING, or compute it in a subquery.'],
  [/near "(\w+)": syntax error/i, m => `The database got confused at "${m[1]}". A clause may be out of order, or a comma or parenthesis is missing just before it.`],
  [/incomplete input/i, () => 'The statement ends too early: a value, a closing parenthesis or a clause is missing.'],
  [/must appear in the GROUP BY clause/i, () => 'Every selected column must be in GROUP BY or inside an aggregate.'],
  [/UNIQUE constraint failed: ([\w.]+)/i, m => `${m[1]} must be unique, and this value already exists.`],
  [/NOT NULL constraint failed: ([\w.]+)/i, m => `${m[1]} cannot be empty. Give it a value.`],
  [/CHECK constraint failed/i, () => 'A CHECK rule of the table rejected the value.'],
  [/FOREIGN KEY constraint failed/i, () => 'The value points at a row that does not exist (or rows still point at the one you remove).'],
  [/SELECTs to the left and right of UNION do not have the same number of result columns/i, () => 'Both sides of UNION / EXCEPT must return the same number of columns.'],
  [/already exists/i, () => 'An object with that name exists. Use another name, DROP it first, or add IF NOT EXISTS.'],
  [/SAFE MODE/i, () => 'Safe mode protects this connection from changes.'],
];

export function explainError(msg) {
  const hit = EXPLAIN.find(([re]) => re.test(msg));
  return hit ? hit[1](msg.match(hit[0])) : null;
}

function errorBox(msg) {
  const why = explainError(msg);
  return h('div', { class: 'msg err' }, h('b', {}, 'ERROR'), h('code', {}, msg), why ? h('div', { class: 'why' }, why) : null);
}

function targetView(m) {
  if (!m || !m.expected) return [h('div', { class: 'dock-empty' }, h('b', {}, 'NO TARGET'))];
  const out = [];
  const sets = m.expected;
  sets.forEach((set, i) => {
    const label = m.def.type === 'write' ? `TABLE STATE AFTER THE CHANGE${sets.length > 1 ? ` · CHECK ${i + 1}` : ''} — ${[].concat(m.def.check)[i]}` : `THE RESULT YOUR QUERY MUST RETURN${m.def.ordered ? ' · IN THIS ORDER' : ' · ANY ORDER'}${m.def.names ? ' · WITH THESE COLUMN NAMES' : ''}`;
    out.push(h('div', { class: 'res-note' }, label), ...grid({ ...set, rows: set.rows.slice(0, 200), truncated: set.rows.length > 200, total: set.rows.length }));
  });
  return out;
}

function pipeView() {
  if (state.view === 'code') return [h('div', { class: 'dock-empty' }, h('b', {}, 'PIPELINE NEEDS BLOCKS'), h('span', {}, 'The row counts after each step are computed from the BLOCKS view.'))];
  const stages = pipeline(state.query, state.target ? state.target.dialect : 'sqlite');
  if (!stages.length) return [h('div', { class: 'dock-empty' }, h('b', {}, 'NO PIPELINE'), h('span', {}, 'Build a SELECT with a FROM table. The pipeline shows how many rows survive each step, in the order the database works.'))];
  const counts = pipeData && pipeData.key === JSON.stringify(stages.map(s => s.sql)) ? pipeData.counts : null;
  if (!counts) emit('need-pipeline');
  const top = counts ? Math.max(1, ...counts.filter(n => typeof n === 'number')) : 1;
  const nodes = [];
  stages.forEach((s, i) => {
    if (i) nodes.push(h('span', { class: 'pipe-link' }));
    let n = counts ? counts[i] : null;
    if (s.same && counts) n = counts[i - 1];
    nodes.push(h('div', { class: 'pipe-node' }, h('b', {}, s.step), h('span', { class: 'pn-n' }, n === null ? '…' : typeof n === 'number' ? fmtNum(n) : '—'),
      h('small', {}, s.groups ? 'groups' : 'rows'), h('div', { class: 'pn-bar' }, h('i', { style: { width: typeof n === 'number' ? `${Math.max(2, (n / top) * 100)}%` : '0' } }))));
  });
  return [h('div', { class: 'pipe' }, nodes), h('div', { class: 'pipe-note' }, 'The database reads FROM and JOIN first, filters with WHERE, groups, filters groups with HAVING, then computes SELECT, sorts, and cuts with LIMIT. A sudden jump at a JOIN usually means a missing or wrong ON condition.')];
}

function planView() {
  if (!planData) { emit('need-plan'); return [h('div', { class: 'dock-empty' }, h('b', {}, 'PLAN'), h('span', {}, 'Run a SELECT to see how the database plans to read the data.'))]; }
  if (planData.error) return [errorBox(planData.error)];
  if (planData.kind === 'sqlite') {
    const depth = new Map();
    const lines = planData.rows.map(([id, parent, , detail]) => { const d = (depth.get(parent) ?? -1) + 1; depth.set(id, d); return { d, detail }; });
    return [h('div', { class: 'res-note' }, h('span', { html: highlight(planData.sql.slice(0, 180)) })), h('ul', { class: 'plan' }, lines.map(l => h('li', { class: /USING (COVERING )?INDEX|PRIMARY KEY/.test(l.detail) ? 'idx' : /^SCAN/.test(l.detail) ? 'scan' : '', style: { '--d': l.d } }, l.detail))),
      h('div', { class: 'pipe-note' }, 'SCAN reads every row of a table. SEARCH … USING INDEX jumps to the matching rows. Indexes on the columns you filter and join on turn scans into searches.')];
  }
  return [...grid(planData.set)];
}

function historyView() {
  if (!state.history.length) return [h('div', { class: 'dock-empty' }, h('b', {}, 'NO HISTORY'), h('span', {}, 'Every query you run is kept here for this session.'))];
  return [h('ul', { class: 'history' }, state.history.map((x, i) => h('li', {}, h('button', { dataset: { hist: i }, title: 'Open in the CODE editor' }, h('code', {}, x.sql.replace(/\s+/g, ' ').slice(0, 160)),
    h('small', { class: x.error ? 'err' : '' }, x.error ? 'ERROR' : `${x.rows ?? '—'} rows · ${fmtMs(x.ms)}`)))))];
}

export const dockTabs = () => $$('#dock-tabs .dt').map(b => b.dataset.dtab);
