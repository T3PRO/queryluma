// CAMPAIGN screen: world list on the left, the selected world's level path (snake of level nodes) and a level card with PLAY.
import { h } from './dom.js';
import { state, emit } from './state.js';
import { icon } from './icons.js';
import { sfx } from './sfx.js';
import { nextMission, xpFor, starsOf } from '../shared/progress.js';
import { WORLDS, levelsOf, levelNo, worldById, worldOfMission } from '../shared/campaign.js';
import { worldStats, levelState, blockerOf, totalStars, MAX_STARS } from '../shared/game.js';
import { conceptById } from '../shared/concepts.js';
import { datasetById } from '../shared/datasets.js';

let current = null;
let picked = null;
let root = null;
const PER_ROW = 5, ROW_H = 150, TOP = 78;

export function mountWorld(el) {
  root = el;
  el.addEventListener('click', e => {
    const w = e.target.closest('[data-world]');
    if (w) { if (w.classList.contains('locked')) sfx('nostar'); else sfx('click'); current = w.dataset.world; picked = null; renderWorld(); return; }
    const l = e.target.closest('[data-level]');
    if (l) { sfx('open'); picked = l.dataset.level; renderWorld(); return; }
    const p = e.target.closest('[data-play]');
    if (p) { sfx('click'); emit('play-level', p.dataset.play); return; }
    if (e.target.closest('[data-close-card]')) { picked = null; renderWorld(); }
  });
  el.addEventListener('dblclick', e => { const l = e.target.closest('[data-level]'); if (l && !l.classList.contains('locked')) emit('play-level', l.dataset.level); });
}

export function showWorld(wid, levelId) {
  const next = nextMission(state.progress);
  current = wid || current || (next ? worldOfMission(next) : WORLDS[0].id);
  picked = levelId || null;
  renderWorld();
}

export function renderWorld() {
  if (!root) return;
  const p = state.progress;
  const w = worldById(current) || WORLDS[0];
  const levels = levelsOf(w.id);
  const next = nextMission(p);
  const st = worldStats(p, w.id);
  if (!picked) picked = (levels.find(m => next && m.id === next.id) || levels.find(m => levelState(p, m) === 'open') || levels[0]).id;

  const list = h('nav', { class: 'world-list' },
    h('div', { class: 'wl-head' }, h('b', {}, 'CAMPAIGN'), h('span', {}, icon('star'), `${totalStars(p)} / ${MAX_STARS}`)),
    WORLDS.map(x => {
      const s = worldStats(p, x.id);
      const cls = [x.id === w.id ? 'on' : '', s.open ? '' : 'locked', s.done === s.total ? 'clear' : ''].join(' ');
      return h('button', { class: `wl-item ${cls}`, dataset: { world: x.id } },
        h('span', { class: 'wl-ico' }, icon(s.open ? x.icon : 'lock')),
        h('span', { class: 'wl-text' }, h('small', {}, `WORLD ${x.n}`), h('b', {}, x.name),
          h('span', { class: 'wl-bar' }, h('i', { style: { width: `${(s.done / s.total) * 100}%` } }))),
        h('span', { class: 'wl-stars' }, s.done === s.total ? icon('crown') : null, `${s.stars}/${s.maxStars}`));
    }));

  const rows = Math.ceil(levels.length / PER_ROW);
  const pos = levels.map((_, i) => {
    const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
    const x = row % 2 ? PER_ROW - 1 - col : col;
    return { x: 100 + x * 200, y: TOP + row * ROW_H };
  });
  const height = TOP + (rows - 1) * ROW_H + 110;
  let path = '';
  for (let i = 1; i < pos.length; i++) {
    const a = pos[i - 1], b = pos[i];
    const lit = !!p.solved[levels[i - 1].id];
    path += `<line class="lp ${lit ? 'lit' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" vector-effect="non-scaling-stroke"/>`;
  }
  const board = h('div', { class: 'path-board', style: { height: `${height}px` } },
    h('div', { class: 'path-svg', html: `<svg viewBox="0 0 1000 ${height}" preserveAspectRatio="none">${path}</svg>` }),
    levels.map((m, i) => {
      const s = levelState(p, m);
      const isNext = next && next.id === m.id;
      const stars = starsOf(p, m.id);
      return h('button', { class: `lvl ${s} ${isNext ? 'current' : ''} ${picked === m.id ? 'picked' : ''} ${m.type}`, dataset: { level: m.id }, style: { left: `${pos[i].x / 10}%`, top: `${pos[i].y}px` },
        title: `${m.title}${s === 'locked' ? ' (locked)' : ''}` },
        isNext ? h('span', { class: 'you' }, 'PLAY') : null,
        h('span', { class: 'lvl-core' }, s === 'locked' ? icon('lock') : h('b', {}, levelNo(m.id))),
        m.type !== 'build' ? h('span', { class: 'lvl-type' }, icon(m.type === 'repair' ? 'wrench' : 'pen')) : null,
        h('span', { class: 'lvl-stars' }, [0, 1, 2].map(k => h('i', { class: k < stars ? 'on' : '' }, icon('star')))));
    }));

  const main = h('div', { class: 'world-main' },
    h('header', { class: 'world-head' },
      h('span', { class: 'wh-ico' }, icon(w.icon)),
      h('div', {}, h('small', {}, `WORLD ${w.n} OF ${WORLDS.length}`), h('h2', {}, w.name), h('p', {}, w.tag)),
      h('span', { class: 'spacer' }),
      h('div', { class: 'wh-stats' }, h('b', {}, `${st.done}/${st.total}`), h('small', {}, 'CLEARED'), h('b', {}, `★ ${st.stars}/${st.maxStars}`), h('small', {}, 'STARS'))),
    h('div', { class: 'path-scroll' }, board));

  root.replaceChildren(h('div', { class: 'world' }, list, main, levelCard(levels.find(m => m.id === picked))));
  const sel = root.querySelector('.lvl.picked');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function levelCard(m) {
  if (!m) return null;
  const p = state.progress;
  const s = levelState(p, m);
  const stars = starsOf(p, m.id);
  const blocker = s === 'locked' ? blockerOf(p, m) : null;
  const type = { build: ['BUILD', 'Build a query that returns the target result.'], repair: ['FIX', 'A query is broken. Find the bug and fix it.'], write: ['WRITE', 'Change the data. The table is checked after your change.'] }[m.type];
  return h('aside', { class: `level-card hud-frame ${s}` },
    h('div', { class: 'lc-top' }, h('span', { class: 'lc-no' }, h('small', {}, 'LEVEL'), h('b', {}, levelNo(m.id))), h('span', { class: `lc-type t-${m.type}` }, type[0]),
      h('button', { class: 'lc-x', dataset: { closeCard: '1' }, 'aria-label': 'Close' }, '×')),
    h('h3', { class: 'lc-title' }, m.title),
    h('div', { class: 'lc-stars' }, [0, 1, 2].map(k => h('i', { class: k < stars ? 'on' : '' }, icon('star'))), h('small', {}, stars ? `BEST ${stars}/3` : 'NOT CLEARED')),
    h('p', { class: 'lc-brief' }, m.brief),
    h('div', { class: 'lc-meta' },
      h('span', {}, icon('db'), datasetById(m.db).name), h('span', {}, icon('nodes'), m.c.map(c => conceptById(c).name).join(' · ')),
      h('span', {}, icon('bolt'), s === 'done' ? 'Cleared · replay for more stars' : `+${xpFor(m, { hints: 0, tries: 1 })} XP for a clean clear`)),
    h('p', { class: 'lc-how' }, type[1], ' Hints cost a star each.'),
    s === 'locked' ? h('div', { class: 'lc-lock' }, icon('lock'), h('span', {}, 'LOCKED. ', blocker ? `Clear level ${levelNo(blocker.id)} · ${blocker.title} first.` : 'Clear earlier levels first.')) : null,
    h('div', { class: 'lc-actions' },
      h('button', { class: `primary play ${s === 'locked' ? '' : 'glow'}`, dataset: { play: m.id } }, icon(s === 'done' ? 'replay' : 'play'), s === 'done' ? 'REPLAY' : s === 'locked' ? 'PLAY ANYWAY' : 'PLAY')));
}
