// Small DOM helpers, toasts, modal shell and SQL highlighting.
import { tokenize } from '../shared/sqltext.js';

const clean = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false);
const nativeReplace = Element.prototype.replaceChildren;
const nativeAppend = Element.prototype.append;
Element.prototype.replaceChildren = function (...kids) { return nativeReplace.apply(this, clean(kids)); };
Element.prototype.append = function (...kids) { return nativeAppend.apply(this, clean(kids)); };

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function highlight(sql) {
  return tokenize(sql || '').map(({ t, k }) => (k === 'space' ? esc(t) : k === 'word' ? esc(t) : `<span class="hl-${k}">${esc(t)}</span>`)).join('');
}

export function toast(title, text = '', tone = '', action = null, ms = 4200) {
  const box = $('#toasts');
  const el = h('div', { class: `toast ${tone ? 'tone-' + tone : ''}` }, h('b', {}, title), text ? h('span', {}, text) : null);
  if (action) el.append(h('button', { onclick: () => { action.run(); close(); } }, action.label));
  box.append(el);
  while (box.children.length > 4) box.firstChild.remove();
  let timer = setTimeout(close, action ? ms * 2 : ms);
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { timer = setTimeout(close, 1800); });
  function close() { el.classList.add('out'); setTimeout(() => el.remove(), 300); }
  return close;
}

let modalClose = null;
export function openModal(build, { wide = false, onClose, cls = '' } = {}) {
  closeModal();
  const root = $('#modal');
  const box = h('div', { class: `modal-box ${wide ? 'wide' : ''} ${cls}`, role: 'dialog', 'aria-modal': 'true' });
  root.replaceChildren(box);
  root.hidden = false;
  const close = () => {
    root.hidden = true;
    root.replaceChildren();
    document.removeEventListener('keydown', onKey, true);
    modalClose = null;
    if (onClose) onClose();
  };
  const onKey = e => { if (e.key === 'Escape' && !document.body.classList.contains('dragging')) { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  root.onmousedown = e => { if (e.target === root) close(); };
  modalClose = close;
  build(box, close);
  return close;
}
export function closeModal() { if (modalClose) modalClose(); }
export const modalOpen = () => !$('#modal').hidden;

export function modalHead(title, close) {
  return h('div', { class: 'm-head' }, h('h2', {}, title), h('button', { class: 'close', 'aria-label': 'Close', onclick: close }, '×'));
}

export const fmtNum = n => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US'));
export const fmtMs = ms => (ms < 1 ? '<1 MS' : ms < 1000 ? `${ms.toFixed(ms < 10 ? 1 : 0)} MS` : `${(ms / 1000).toFixed(2)} S`);

export function tableIcon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 14 14');
  s.setAttribute('class', 'ti');
  s.innerHTML = '<path d="M1.5 2.5h11v9h-11zM1.5 5.5h11M5.5 5.5v6"/>';
  return s;
}
