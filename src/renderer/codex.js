// CODEX panel: a card per skill with syntax, example, notes, pitfalls, mastery and its missions.
import { h, $, highlight } from './dom.js';
import { state, emit } from './state.js';
import { CONCEPTS, SECTORS, conceptById } from '../shared/concepts.js';
import { MISSIONS } from '../shared/missions.js';
import { mastery, stars } from '../shared/progress.js';

let current = null;
let filter = '';

export function openCodex(id) {
  current = id && conceptById(id) ? id : null;
  const panel = $('#panel');
  panel.hidden = false;
  $('#btn-codex').setAttribute('aria-pressed', 'true');
  renderCodex();
}
export function closeCodex() {
  $('#panel').hidden = true;
  $('#btn-codex').setAttribute('aria-pressed', 'false');
}
export const codexOpen = () => !$('#panel').hidden;

export function renderCodex() {
  const box = $('#panel-content');
  if ($('#panel').hidden) return;
  const bar = h('div', { class: 'panel-bar' }, h('span', { class: 'tag' }, 'CODEX'), current ? h('button', { onclick: () => { current = null; renderCodex(); } }, '◂ ALL') : null,
    h('button', { onclick: closeCodex, 'aria-label': 'Close' }, '×'));
  if (!current) {
    const hit = c => !filter || (c.name + ' ' + c.codex.what).toLowerCase().includes(filter);
    box.replaceChildren(bar,
      h('div', { class: 'find' }, h('input', { type: 'search', placeholder: 'FIND A CLAUSE OR TOPIC', value: filter, oninput: e => { filter = e.target.value.toLowerCase(); renderCodex(); const i = box.querySelector('input'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } })),
      ...SECTORS.map(s => {
        const cs = CONCEPTS.filter(c => c.sector === s.id && hit(c));
        if (!cs.length) return null;
        return [h('h3', {}, s.name), h('ul', { class: 'codex-list' }, cs.map(c => h('li', {}, h('button', { onclick: () => { current = c.id; renderCodex(); } }, c.name, h('small', {}, '★'.repeat(stars(mastery(state.progress, c.id))))))))];
      }));
    return;
  }
  const c = conceptById(current);
  const m = mastery(state.progress, c.id);
  const ms = MISSIONS.filter(x => x.c.includes(c.id));
  const sector = SECTORS.find(s => s.id === c.sector);
  box.replaceChildren(bar,
    h('div', { class: 'cx-meta' }, h('span', {}, sector.name), h('span', { class: 'stars' }, '★'.repeat(stars(m)) + '☆'.repeat(5 - stars(m))), h('span', {}, `${m}% MASTERY`)),
    h('h2', { class: 'cx-title' }, c.name),
    h('div', { class: 'cx-what' }, c.codex.what),
    h('h3', {}, 'SYNTAX'), h('pre', { class: 'cx-code', html: highlight(c.codex.syntax) }),
    h('h3', {}, 'EXAMPLE · NEON MARKET'), h('pre', { class: 'cx-code', html: highlight(c.codex.example) }),
    h('div', { class: 'cx-actions' },
      h('button', { class: 'primary', onclick: () => emit('try-example', c.codex.example), title: 'Open the example in the CODE editor on NEON MARKET' }, 'RUN THIS EXAMPLE')),
    h('h3', {}, 'NOTES'), h('ul', { class: 'cx-list' }, c.codex.notes.map(n => h('li', {}, n))),
    h('h3', {}, 'PITFALLS'), h('ul', { class: 'cx-list pit' }, c.codex.pitfalls.map(n => h('li', {}, n))),
    c.deps.length ? [h('h3', {}, 'BUILDS ON'), h('div', { class: 'cx-actions' }, c.deps.map(d => h('button', { onclick: () => { current = d; renderCodex(); } }, conceptById(d).name)))] : null,
    h('h3', {}, `MISSIONS · ${ms.filter(x => state.progress.solved[x.id]).length}/${ms.length}`),
    h('div', { class: 'cx-missions' }, ms.map(x => h('button', { class: `mrow ${state.progress.solved[x.id] ? 'done' : ''}`, onclick: () => emit('open-mission', x.id), title: x.brief },
      h('i'), h('span', {}, x.title), h('span', { class: `mt ${x.type}` }, x.type === 'repair' ? 'FIX' : x.type === 'write' ? 'WRITE' : 'BUILD')))));
  box.scrollTop = 0;
}
