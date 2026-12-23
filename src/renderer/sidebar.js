// Workbench left panel: SCHEMA (draggable tables and columns) and FIELD OPS (missions generated for the current database).
import { h, $, $$, fmtNum, tableIcon } from './dom.js';
import { state, emit } from './state.js';
import { CONCEPTS, conceptById } from '../shared/concepts.js';
import { datasetById } from '../shared/datasets.js';

let tab = 'schema';
const openTables = new Set();
let filter = '';

export function mountSidebar() {
  $('.hud-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) showPane(b.dataset.tab); });
  const content = $('#hud .hud-content');
  content.addEventListener('click', e => {
    const tw = e.target.closest('[data-toggle]');
    if (tw) { const n = tw.dataset.toggle; openTables.has(n) ? openTables.delete(n) : openTables.add(n); renderSchema(); return; }
    const act = e.target.closest('[data-act]');
    if (act) emit('side-act', { act: act.dataset.act, value: act.dataset.value });
    const f = e.target.closest('[data-field]');
    if (f) emit('open-field', f.dataset.field);
  });
  content.addEventListener('dblclick', e => {
    const t = e.target.closest('.t-row[data-table]');
    if (t) emit('quick-table', t.dataset.table);
  });
  content.addEventListener('input', e => {
    if (e.target.id === 'schema-find') { filter = e.target.value.trim().toLowerCase(); renderSchemaList(); }
  });
}

export function showPane(name) {
  tab = name;
  $$('.hud-tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  $$('#hud [data-pane]').forEach(p => { p.hidden = p.dataset.pane !== name; });
  renderSidebar();
}
export const currentPane = () => tab;

export function renderSidebar() {
  if (tab === 'schema') renderSchema();
  if (tab === 'field') renderField();
}

function dbCard() {
  const m = state.mission;
  const e = state.target;
  if (!e) return h('div', { class: 'db-card' }, h('b', {}, 'NO DATABASE'));
  if (m && !m.field) {
    return h('div', { class: 'db-card mission-db' }, h('b', {}, datasetById(m.def.db).name), h('small', {}, 'MISSION COPY · fresh for every run · your own database is untouched'),
      h('div', { class: 'row' }, h('button', { dataset: { act: 'leave-mission' } }, 'BACK TO MY DATABASE')));
  }
  const kind = e.kind === 'sqlite' ? (e.source === 'builtin' ? 'BUILT-IN SQLITE' : e.source === 'file' ? 'SQLITE FILE (IN MEMORY)' : 'SQLITE') : `${e.kind.toUpperCase()}${e.version ? ' · ' + e.version : ''}`;
  return h('div', { class: 'db-card' }, h('b', {}, e.name), h('small', {}, kind),
    !e.local ? h('small', { class: e.safe ? '' : 'warn-text' }, e.safe ? 'SAFE MODE ON · read-only, nothing can change' : 'SAFE MODE OFF · statements change real data') : null,
    h('div', { class: 'row' },
      h('button', { dataset: { act: 'switch-db' } }, 'SWITCH'),
      e.local && e.source === 'builtin' ? h('button', { dataset: { act: 'reset-db' }, title: 'Throw away your changes and reload the original rows' }, 'RESET') : null,
      e.local ? h('button', { dataset: { act: 'export-db' }, title: 'Save this database as a .sqlite file' }, 'SAVE AS…') : null,
      e.local ? h('button', { dataset: { act: 'import-csv' }, title: 'Load a CSV file as a new table' }, '+ CSV') : null,
      !e.local ? h('button', { dataset: { act: 'toggle-safe' } }, e.safe ? 'ALLOW WRITES' : 'SAFE MODE ON') : null,
      h('button', { dataset: { act: 'refresh-schema' }, title: 'Read the tables again' }, 'REFRESH')));
}

function renderSchema() {
  const pane = $('#hud [data-pane="schema"]');
  const tables = state.schema.tables || [];
  pane.replaceChildren(
    h('h3', {}, 'DATABASE'), dbCard(),
    h('h3', {}, `TABLES · ${tables.length}`),
    tables.length > 6 ? h('div', { class: 'find' }, h('input', { id: 'schema-find', type: 'search', placeholder: 'FIND TABLE OR COLUMN', value: filter, autocomplete: 'off', spellcheck: 'false' })) : null,
    h('ul', { class: 'tables', id: 'schema-list' }),
    h('p', { class: 'hud-note' }, 'Drag a table or a column onto the rail. Double-click a table to start SELECT * FROM it. PK = primary key, FK = foreign key (joins fill their ON from these).'));
  renderSchemaList();
}

function renderSchemaList() {
  const list = $('#schema-list');
  if (!list) return;
  const tables = state.schema.tables || [];
  const hit = t => !filter || t.name.toLowerCase().includes(filter) || t.columns.some(c => c.name.toLowerCase().includes(filter));
  list.replaceChildren(...tables.filter(hit).map(t => {
    const open = openTables.has(t.name) || (filter && !t.name.toLowerCase().includes(filter));
    const fkMap = new Map((t.fks || []).map(f => [f.from, f]));
    return h('li', { class: open ? 't-open' : '' },
      h('div', { class: 't-row', dataset: { drag: 'tbl', table: t.name }, title: `Drag ${t.name} onto the board` },
        h('span', { class: 'tw', dataset: { toggle: t.name } }, '▸'), tableIcon(), h('b', {}, t.name), t.view ? h('span', { class: 'view-tag' }, 'VIEW') : null,
        h('small', {}, t.rows === null || t.rows === undefined ? '' : fmtNum(t.rows))),
      h('ul', { class: 'cols' }, t.columns.map(c => {
        const fk = fkMap.get(c.name);
        return h('li', { class: 'c-row', dataset: { drag: 'col', table: t.name, col: c.name }, title: `${t.name}.${c.name}${c.type ? ' · ' + c.type : ''}${fk ? ` → ${fk.table}.${fk.to}` : ''}` },
          h('span', { class: `ck ${c.pk ? 'pk' : fk ? 'fk' : ''}` }, c.pk ? 'PK' : fk ? 'FK' : '·'), h('span', {}, c.name), fk ? h('small', { class: 'fk-to' }, `→ ${fk.table}`) : h('small', {}, c.type || ''));
      })));
  }));
}

function ring(pct, big, small) {
  const C = 2 * Math.PI * 60;
  return h('div', { class: 'progress', role: 'img', 'aria-label': small, html: `
    <svg class="g-ticks fx-spin-slow" viewBox="0 0 160 160"><circle cx="80" cy="80" r="76"/></svg>
    <svg class="g-main" viewBox="0 0 160 160"><circle class="g-ring" cx="80" cy="80" r="68"/><circle class="ring-bg" cx="80" cy="80" r="60"/>
      <circle class="ring-fg" cx="80" cy="80" r="60" style="stroke-dasharray:${(C * pct).toFixed(1)} 400"/><circle class="g-core" cx="80" cy="80" r="40"/></svg>
    <svg class="g-seg fx-spin-rev" viewBox="0 0 160 160"><circle cx="80" cy="80" r="49"/></svg>
    <div class="ring-label"><b>${big}</b><small>${small}</small></div>` });
}

function renderField() {
  const pane = $('#hud [data-pane="field"]');
  const e = state.engine;
  const ops = state.fieldOps;
  const p = state.progress;
  const kids = [h('h3', {}, 'FIELD OPS'), h('p', { class: 'hud-note' }, `Missions built from the tables of ${e ? e.name : 'your database'}. The target result is computed live from your data${e && !e.local ? ' with read-only queries' : ''}.`)];
  if (!e) kids.push(h('p', { class: 'hud-note' }, 'Open a database first.'));
  else if (!ops || ops.db !== keyOf(e)) kids.push(h('button', { class: 'primary next-btn', dataset: { act: 'gen-field' } }, 'GENERATE FIELD OPS'));
  else if (!ops.list.length) kids.push(h('p', { class: 'hud-note' }, 'No ops could be built: the database has no tables with rows.'));
  else {
    const done = ops.list.filter(o => p.field[ops.db + '|' + o.key]).length;
    kids.push(ring(done / ops.list.length, `${done}`, `OF ${ops.list.length} OPS DONE`),
      h('ul', { class: 'mlist' }, ops.list.map(o => h('li', {}, h('button', { class: `mrow ${p.field[ops.db + '|' + o.key] ? 'done' : ''}`, dataset: { field: o.id }, 'aria-current': String(state.mission && state.mission.def.id === o.id), title: o.brief },
        h('i'), h('span', {}, o.title), h('span', { class: 'mt' }, (conceptById(o.c[0]) || {}).name || ''))))),
      h('button', { class: 'next-btn', dataset: { act: 'gen-field' } }, 'REBUILD FROM CURRENT DATA'));
  }
  pane.replaceChildren(...kids);
}

export const keyOf = e => `${e.kind}:${e.source}:${e.name}`;
export { CONCEPTS };
