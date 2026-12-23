// DATABASE modal: built-in databases, files (SQLite, CSV, SQL script) and PostgreSQL / MySQL connections.
import { h, openModal, modalHead, toast } from './dom.js';
import { state, saveConnections, emit } from './state.js';
import { DATASETS } from '../shared/datasets.js';
import { SqliteEngine, RemoteEngine, datasetImage } from './engine.js';
import { qi } from '../shared/compile.js';

export function openDbPicker(start = 'builtin') {
  let tab = start;
  openModal((box, close) => {
    const draw = () => {
      box.replaceChildren(modalHead('DATABASE', close),
        h('div', { class: 'm-tabs', role: 'tablist' }, [['builtin', 'BUILT-IN'], ['file', 'FILE'], ['connect', 'CONNECT']].map(([id, l]) =>
          h('button', { role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; draw(); } }, l))),
        h('div', { class: 'm-body' }, tab === 'builtin' ? builtin(close) : tab === 'file' ? files(close) : connect(close)));
    };
    draw();
  }, { wide: true });
}

function builtin(close) {
  return [h('p', { class: 'form-note' }, 'Generated from a fixed seed: every reset gives the same rows. Missions run on their own fresh copy, so changes here never break them.'),
    h('div', { class: 'db-grid' }, DATASETS.map(d => h('button', { class: 'db-opt', 'aria-current': String(state.engine && state.engine.dataset === d.id), onclick: async () => { close(); await useBuiltin(d.id); } },
      h('b', {}, d.name), h('span', {}, d.blurb), h('small', {}, 'SQLITE · IN MEMORY'))))];
}

export async function useBuiltin(id, { quiet = false } = {}) {
  const d = DATASETS.find(x => x.id === id);
  const e = await SqliteEngine.fromDataset('main', d);
  await swap(e);
  if (!quiet) toast('DATABASE READY', `${d.name} is loaded.`, 'green');
}

async function swap(e) {
  const old = state.engine;
  if (old && old !== e && !old.local) await old.close().catch(() => {});
  state.engine = e;
  emit('engine', e);
}

function files(close) {
  const opt = (title, text, run) => h('button', { class: 'db-opt', onclick: async () => { try { await run(); close(); } catch (err) { toast('COULD NOT OPEN', err.message, 'red'); } } }, h('b', {}, title), h('span', {}, text), h('small', {}, 'CHOOSE FILE'));
  return [h('div', { class: 'file-opts' },
    opt('SQLITE FILE', 'Open a .db / .sqlite file. It is copied into memory: the file on disk is never changed. Use SAVE AS to keep changes.', openSqliteFile),
    opt('CSV AS TABLE', 'Turn a CSV or TSV file into a table of a new database (or the current one).', () => importCsv(true)),
    opt('SQL SCRIPT', 'Run a .sql script (CREATE + INSERT…) into a new empty database.', openSqlScript)),
    h('p', { class: 'form-note' }, 'Files stay on this computer. Nothing is uploaded.')];
}

async function openSqliteFile() {
  const f = await window.ql.open('sqlite');
  if (!f) return;
  const head = new TextDecoder().decode(f.bytes.slice(0, 15));
  if (head !== 'SQLite format 3') throw new Error(`${f.name} is not a SQLite database.`);
  const e = await SqliteEngine.fromBytes('main', f.name, f.bytes, 'file');
  await swap(e);
  toast('FILE OPENED', `${f.name} · ${(f.size / 1024 / 1024).toFixed(1)} MB in memory.`, 'green');
}

async function openSqlScript() {
  const f = await window.ql.open('sql');
  if (!f) return;
  const e = await SqliteEngine.fromBytes('main', f.name.replace(/\.sql$/i, ''), null, 'file');
  const res = await e.run(f.text, { timeout: 60000 });
  await swap(e);
  if (res.error) toast('SCRIPT STOPPED', res.error, 'amber');
  else toast('SCRIPT LOADED', `${res.results.length} statements ran.`, 'green');
}

export function parseCsv(text) {
  const sep = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

export async function importCsv(newDb) {
  const f = await window.ql.open('csv');
  if (!f) return;
  const rows = parseCsv(f.text.replace(/^﻿/, ''));
  if (rows.length < 2) throw new Error('The file needs a header row and at least one data row.');
  const used = new Set();
  const cols = rows[0].map((c, i) => {
    let n = c.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || `col_${i + 1}`;
    if (/^\d/.test(n)) n = 'c_' + n;
    while (used.has(n)) n += '_2';
    used.add(n);
    return n;
  });
  const data = rows.slice(1).map(r => cols.map((_, i) => (r[i] ?? '').trim()));
  const types = cols.map((_, i) => {
    const vals = data.map(r => r[i]).filter(v => v !== '');
    if (vals.length && vals.every(v => /^-?\d+$/.test(v))) return 'INTEGER';
    if (vals.length && vals.every(v => /^-?\d+(\.\d+)?$/.test(v))) return 'REAL';
    return 'TEXT';
  });
  const table = (f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'imported').replace(/^(\d)/, 't_$1');
  let e = state.engine;
  if (newDb || !e || !e.local) e = await SqliteEngine.fromBytes('main', table, null, 'file');
  const lit = (v, t) => (v === '' ? 'NULL' : t === 'TEXT' ? "'" + v.replace(/'/g, "''") + "'" : v);
  let sql = `CREATE TABLE ${qi(table)} (${cols.map((c, i) => `${qi(c)} ${types[i]}`).join(', ')});\n`;
  for (let i = 0; i < data.length; i += 300) {
    sql += `INSERT INTO ${qi(table)} VALUES ${data.slice(i, i + 300).map(r => '(' + r.map((v, j) => lit(v, types[j])).join(', ') + ')').join(', ')};\n`;
  }
  const res = await e.run(sql, { timeout: 60000 });
  if (res.error) throw new Error(res.error);
  if (e !== state.engine) await swap(e); else emit('engine', e);
  toast('CSV IMPORTED', `${data.length} rows → table ${table} (${cols.length} columns).`, 'green');
}

function connect(close, preset = null) {
  const saved = state.savedConnections;
  const f = { engine: 'postgres', host: 'localhost', port: '5432', user: '', password: '', database: '', ssl: false, safe: true, remember: true, ...(preset || {}) };
  f.port = String(f.port);
  const status = h('span', { class: 'form-status' });
  const field = (label, key, cls, type = 'text') => h('label', { class: cls }, label, h('input', { type, value: f[key], autocomplete: 'off', spellcheck: 'false', oninput: e => { f[key] = e.target.value; } }));
  const portInput = () => document.querySelector('#conn-port');
  const form = h('div', { class: 'form-grid' },
    h('label', { class: 'span2' }, 'ENGINE', h('select', { onchange: e => { f.engine = e.target.value; f.port = e.target.value === 'mysql' ? '3306' : '5432'; const p = portInput(); if (p) p.value = f.port; } },
      h('option', { value: 'postgres', selected: f.engine === 'postgres' }, 'PostgreSQL'), h('option', { value: 'mysql', selected: f.engine === 'mysql' }, 'MySQL / MariaDB'))),
    field('HOST', 'host', 'span3'),
    h('label', { class: 'span1' }, 'PORT', h('input', { id: 'conn-port', type: 'text', value: f.port, oninput: e => { f.port = e.target.value; } })),
    field('DATABASE', 'database', 'span2'), field('USER', 'user', 'span2'), field('PASSWORD', 'password', 'span2', 'password'),
    h('label', { class: 'check span2' }, h('input', { type: 'checkbox', checked: true, onchange: e => { f.safe = e.target.checked; } }), 'SAFE MODE (READ-ONLY)'),
    h('label', { class: 'check span2' }, h('input', { type: 'checkbox', checked: !!f.ssl, onchange: e => { f.ssl = e.target.checked; } }), 'SSL'),
    h('label', { class: 'check span2' }, h('input', { type: 'checkbox', checked: true, onchange: e => { f.remember = e.target.checked; } }), 'REMEMBER (NO PASSWORD)'));
  const go = async () => {
    status.className = 'form-status';
    status.textContent = 'CONNECTING…';
    try {
      const e = await RemoteEngine.connect(f);
      if (f.remember) {
        const entry = { engine: f.engine, host: f.host, port: f.port, user: f.user, database: f.database, ssl: f.ssl };
        state.savedConnections = [entry, ...saved.filter(s => JSON.stringify({ ...s }) !== JSON.stringify(entry))].slice(0, 8);
        saveConnections();
      }
      close();
      await swap(e);
      toast('CONNECTED', `${e.name} · ${e.version}${e.safe ? ' · SAFE MODE' : ''}`, 'green');
    } catch (err) {
      status.className = 'form-status bad';
      status.textContent = err.message;
    }
  };
  return [
    saved.length ? [h('h3', {}, 'SAVED'), h('div', { class: 'saved-list' }, saved.map(s => h('button', { onclick: () => { const body = document.querySelector('.modal .m-body'); body.replaceChildren(...connect(close, s).flat(Infinity).filter(Boolean)); const pw = body.querySelector('input[type="password"]'); if (pw) pw.focus(); } },
      h('b', {}, `${s.engine === 'mysql' ? 'MySQL' : 'PostgreSQL'} · ${s.database || '(default)'}`), h('small', {}, `${s.user ? s.user + '@' : ''}${s.host}:${s.port}`))))] : null,
    h('h3', {}, 'NEW CONNECTION'), form,
    h('p', { class: 'form-note warn' }, 'SAFE MODE runs every statement inside a read-only transaction and rolls it back, and refuses INSERT, UPDATE, DELETE, CREATE and the rest before they are sent. Keep it on for shared or production databases.'),
    h('p', { class: 'form-note' }, 'Passwords are kept only while the app is open. Queries time out after 30 s; results show the first 2,000 rows.'),
    h('div', { class: 'm-foot' }, status, h('span', { class: 'spacer' }), h('button', { class: 'primary', onclick: go }, 'CONNECT'))];
}

export { datasetImage };
