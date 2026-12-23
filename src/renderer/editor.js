// CODE view: SQL editor with highlighting, line numbers and schema-aware autocomplete.
import { h, $, highlight } from './dom.js';
import { state, emit } from './state.js';
import { KEYWORDS, FUNCTIONS, formatSql } from '../shared/sqltext.js';

let ta, pre, gutter, ac, wrap;
let items = [];
let sel = 0;
let wordStart = 0;

export function mountEditor(el) {
  wrap = el;
  ta = h('textarea', { spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'SQL editor', placeholder: '', dataset: { drop: 'editor' } });
  pre = h('pre', { 'aria-hidden': 'true' });
  gutter = h('div', { class: 'ed-gutter' });
  ac = h('ul', { class: 'ed-ac', hidden: true, role: 'listbox' });
  el.replaceChildren(h('div', { class: 'editor' }, gutter, h('div', { class: 'ed-area' }, pre, ta, ac),
    h('div', { class: 'ed-foot' },
      h('button', { onclick: () => { setCode(formatSql(ta.value)); }, title: 'Put each clause on its own line' }, 'FORMAT'),
      h('button', { onclick: () => emit('code-to-blocks'), title: 'Back to the blocks' }, 'BLOCKS'))));
  ta.addEventListener('input', () => { state.code = ta.value; paint(); complete(); emit('code'); });
  ta.addEventListener('scroll', sync);
  ta.addEventListener('keydown', onKey);
  ta.addEventListener('blur', () => setTimeout(hideAc, 120));
  ta.addEventListener('click', hideAc);
  ac.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); sel = Number(li.dataset.i); accept(); } });
  setCode(state.code);
}

export function setCode(text) {
  state.code = text;
  if (!ta) return;
  ta.value = text;
  paint();
  emit('code');
}
export const focusEditor = () => ta && ta.focus();

export function insertAtCaret(text) {
  if (!ta) return;
  const s = ta.selectionStart, e = ta.selectionEnd;
  const before = ta.value.slice(0, s);
  const pad = before && !/[\s(.,]$/.test(before) ? ' ' : '';
  ta.focus();
  ta.setRangeText(pad + text, s, e, 'end');
  ta.dispatchEvent(new Event('input'));
  hideAc();
}
export const selectedText = () => (ta && ta.selectionEnd > ta.selectionStart ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : null);

function paint() {
  pre.innerHTML = highlight(ta.value) + '\n';
  const n = ta.value.split('\n').length;
  gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
  sync();
}
function sync() { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; gutter.scrollTop = ta.scrollTop; }

function onKey(e) {
  if (!ac.hidden) {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; drawAc(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; drawAc(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { if (!e.ctrlKey) { e.preventDefault(); accept(); return; } }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideAc(); return; }
  }
  if (e.key === 'Tab') { e.preventDefault(); insert('  '); return; }
  if (e.key === ' ' && e.ctrlKey) { e.preventDefault(); complete(true); return; }
  if (e.key === '/' && e.ctrlKey) { e.preventDefault(); toggleComment(); return; }
  if (e.key === 'Enter' && !e.ctrlKey) {
    const line = ta.value.slice(0, ta.selectionStart).split('\n').pop();
    const ind = (line.match(/^\s*/) || [''])[0];
    if (ind) { e.preventDefault(); insert('\n' + ind); }
  }
}

function insert(text) {
  const s = ta.selectionStart, en = ta.selectionEnd;
  ta.setRangeText(text, s, en, 'end');
  ta.dispatchEvent(new Event('input'));
}

function toggleComment() {
  const v = ta.value;
  const s = v.lastIndexOf('\n', ta.selectionStart - 1) + 1;
  const eIdx = v.indexOf('\n', ta.selectionEnd);
  const end = eIdx < 0 ? v.length : eIdx;
  const lines = v.slice(s, end).split('\n');
  const all = lines.every(l => /^\s*--/.test(l) || !l.trim());
  const out = lines.map(l => (all ? l.replace(/^(\s*)-- ?/, '$1') : l.trim() ? '-- ' + l : l)).join('\n');
  ta.setRangeText(out, s, end, 'select');
  ta.dispatchEvent(new Event('input'));
}

function words() {
  const tables = state.schema.tables || [];
  const text = ta.value.toLowerCase();
  const used = tables.filter(t => new RegExp('\\b' + t.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(text));
  const cols = [];
  for (const t of (used.length ? used : tables)) for (const c of t.columns) cols.push({ w: c.name, kind: t.name, rank: used.includes(t) ? 0 : 2 });
  return [
    ...tables.map(t => ({ w: t.name, kind: t.view ? 'VIEW' : 'TABLE', rank: 1 })),
    ...cols,
    ...KEYWORDS.map(k => ({ w: k, kind: 'KEYWORD', rank: 3 })),
    ...FUNCTIONS.map(f => ({ w: f, kind: 'FUNCTION', rank: 3, fn: true })),
  ];
}

function complete(force) {
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const m = before.match(/([A-Za-z_][A-Za-z0-9_]*)$/);
  const afterDot = /\.\s*[A-Za-z_0-9]*$/.test(before);
  if (!m && !force) { hideAc(); return; }
  const prefix = m ? m[1] : '';
  if (!force && prefix.length < 2 && !afterDot) { hideAc(); return; }
  wordStart = pos - prefix.length;
  const lower = prefix.toLowerCase();
  let pool = words();
  if (afterDot) {
    const q = before.match(/([A-Za-z_][A-Za-z0-9_]*)\.\s*[A-Za-z_0-9]*$/);
    const name = q ? q[1].toLowerCase() : '';
    const alias = new RegExp(`\\b([A-Za-z_][\\w.]*)\\s+(?:AS\\s+)?${name}\\b`, 'i').exec(ta.value);
    const tname = (state.schema.tables || []).find(t => t.name.toLowerCase() === name || (alias && t.name.toLowerCase() === alias[1].toLowerCase()));
    if (tname) pool = tname.columns.map(c => ({ w: c.name, kind: c.type || tname.name, rank: 0 }));
  }
  const seen = new Set();
  items = pool.filter(x => x.w.toLowerCase().startsWith(lower) && x.w.toLowerCase() !== lower && !seen.has(x.w.toLowerCase()) && seen.add(x.w.toLowerCase()))
    .sort((a, b) => a.rank - b.rank || a.w.length - b.w.length).slice(0, 12);
  if (!items.length) { hideAc(); return; }
  sel = 0;
  drawAc();
  placeAc(pos);
}

function drawAc() {
  ac.replaceChildren(...items.map((x, i) => h('li', { class: i === sel ? 'on' : '', dataset: { i }, role: 'option' }, h('b', {}, x.w), h('small', {}, String(x.kind).toUpperCase()))));
  ac.hidden = false;
  const on = ac.children[sel];
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function placeAc(pos) {
  const lines = ta.value.slice(0, pos).split('\n');
  const style = getComputedStyle(ta);
  const lh = parseFloat(style.lineHeight) || 20;
  const cw = measureChar(style);
  const top = 12 + lines.length * lh - ta.scrollTop + 4;
  const left = 16 + (lines[lines.length - 1].length) * cw - ta.scrollLeft;
  const area = ta.parentElement.getBoundingClientRect();
  ac.style.top = Math.min(top, area.height - 60) + 'px';
  ac.style.left = Math.min(left, area.width - 240) + 'px';
}

let charW = 0;
function measureChar(style) {
  if (charW) return charW;
  const c = document.createElement('canvas').getContext('2d');
  c.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  charW = c.measureText('MMMMMMMMMM').width / 10;
  return charW;
}

function accept() {
  const x = items[sel];
  if (!x) return;
  ta.setRangeText(x.w + (x.fn ? '(' : ''), wordStart, ta.selectionStart, 'end');
  hideAc();
  ta.dispatchEvent(new Event('input'));
  hideAc();
}
function hideAc() { if (ac) ac.hidden = true; }
export const editorEl = () => $('.editor', wrap);
