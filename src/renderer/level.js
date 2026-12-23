// LEVEL screen: the goal panel (mission, target result, stars, hints), the guide bot, the drag demo hand and the LEVEL CLEAR overlay.
import { h, $, highlight, openModal, fmtNum } from './dom.js';
import { state, emit } from './state.js';
import { icon, BOT_SVG } from './icons.js';
import { sfx } from './sfx.js';
import { confetti, countUp, pop } from './fx.js';
import { grid, explainError } from './results.js';
import { selectedText } from './editor.js';
import { compile } from '../shared/compile.js';
import { rankOf, xpFor, starsFor, starsOf, nextMission } from '../shared/progress.js';
import { levelNo, worldById, worldOfMission } from '../shared/campaign.js';
import { conceptById } from '../shared/concepts.js';
import { datasetById } from '../shared/datasets.js';
import { formatSql } from '../shared/sqltext.js';
import { kitFor } from '../shared/game.js';

export function currentSql() {
  if (state.view === 'code') return selectedText() || state.code;
  return compile(state.query, state.target ? state.target.dialect : 'sqlite');
}

const TYPE = { build: 'BUILD', repair: 'FIX', write: 'WRITE' };

export function renderGoal() {
  const el = $('#goal');
  const m = state.mission;
  if (!el || !m || m.field) return;
  const d = m.def;
  const w = worldById(worldOfMission(d));
  const best = starsOf(state.progress, d.id);
  const potential = starsFor(m.hints);
  const exp = m.expected && m.expected[0];
  const MAXR = 7;
  const target = exp ? grid({ ...exp, rows: exp.rows.slice(0, MAXR), truncated: false, total: exp.rows.length }) : [];
  const left = d.hints.length - m.hints;
  el.replaceChildren(
    h('div', { class: 'goal-scroll' },
      h('div', { class: 'g-head' },
        h('span', { class: 'g-lv' }, h('small', {}, 'LEVEL'), h('b', {}, levelNo(d.id))),
        h('div', { class: 'g-title' }, h('small', {}, `WORLD ${w.n} · ${w.name}`), h('h2', {}, d.title)),
        h('span', { class: `lc-type t-${d.type}` }, TYPE[d.type])),
      h('div', { class: 'g-stars', title: 'Stars for this run: every hint costs one' },
        [0, 1, 2].map(i => h('i', { class: i < potential ? 'on' : '' }, icon('star'))),
        h('span', { class: 'g-xp' }, m.solved ? `BEST ${best}/3` : `+${xpFor(d, { hints: m.hints, tries: m.tries + 1 })} XP`)),
      h('section', { class: 'g-card g-mission' }, h('h4', {}, icon('target'), 'MISSION'), h('p', {}, d.brief),
        h('div', { class: 'g-db' }, icon('db'), datasetById(d.db).name, h('span', {}, '· fresh copy, nothing real changes'))),
      exp ? h('section', { class: 'g-card g-target' },
        h('h4', {}, icon('eye'), d.type === 'write' ? 'TABLE AFTER YOUR CHANGE' : 'TARGET RESULT'),
        h('div', { class: 'g-meta' }, h('b', {}, `${fmtNum(exp.rows.length)} row${exp.rows.length === 1 ? '' : 's'}`), ` · ${exp.columns.length} column${exp.columns.length === 1 ? '' : 's'}`,
          d.type === 'write' ? '' : d.ordered ? ' · in this order' : ' · any order', d.names ? ' · same column names' : ''),
        h('div', { class: 'g-grid' }, target),
        exp.rows.length > MAXR ? h('button', { class: 'g-more', dataset: { gact: 'target' } }, `SEE ALL ${fmtNum(exp.rows.length)} ROWS`) : null) : null,
      m.hints ? h('section', { class: 'g-card g-hints' }, h('h4', {}, icon('bulb'), 'HINTS'),
        h('ol', {}, d.hints.slice(0, m.hints).map((t, i) => h('li', {}, i === d.hints.length - 1 ? h('code', { html: highlight(t) }) : t)))) : null,
      h('div', { class: 'g-actions' },
        h('button', { class: 'g-hint', dataset: { gact: 'hint' }, disabled: !left, title: 'Each hint costs one star' }, icon('bulb'), left ? `HINT · ${left} LEFT` : 'NO HINTS LEFT', left && potential > 1 ? h('small', {}, '−1 ★') : null),
        h('button', { dataset: { gact: 'reset' }, title: d.type === 'repair' ? 'Load the broken query again' : 'Start this level again' }, icon('reset'), 'RESET'),
        h('button', { dataset: { gact: 'codex' }, title: 'Open the codex card for this skill' }, icon('book'), 'CODEX'))),
    h('div', { class: 'coach', id: 'coach' }, h('span', { class: 'bot', html: BOT_SVG }), h('div', { class: 'bubble' }, h('b', {}, 'LUMA'), h('p', {}))));
  renderCoach();
}

export function mountGoal() {
  $('#goal').addEventListener('click', e => {
    const b = e.target.closest('[data-gact]');
    if (!b) return;
    const a = b.dataset.gact;
    if (a === 'target') { emit('show-target'); return; }
    sfx(a === 'hint' ? 'hint' : 'click');
    emit('brief-action', a);
  });
}

// ── Guide bot ──
let lastLine = '';
export function renderCoach() {
  const el = $('#coach');
  const m = state.mission;
  if (!el || !m || m.field) return;
  const [mood, text] = coachLine();
  el.className = `coach ${mood}`;
  const p = el.querySelector('.bubble p');
  if (text !== lastLine || p.textContent !== text) {
    p.textContent = text;
    if (text !== lastLine) pop(el.querySelector('.bubble'));
    lastLine = text;
  }
  updateDemo();
}

function mainTable() {
  const tables = (state.schema.tables || []).map(t => t.name);
  const kit = kitFor(state.mission.def);
  return kit.words.find(w => tables.includes(w)) || tables[0] || 'a table';
}

function coachLine() {
  const m = state.mission;
  const d = m.def;
  const v = m.verdict;
  const r = state.result;
  if (state.running) return ['think', 'Running your query against the database…'];
  if (v && v.ok) return ['happy', 'Target matched. Level clear!'];
  if (v && r && r.error) return ['sad', `${explainError(r.error) || 'The database rejected that SQL.'} The red box under YOUR RESULT shows the exact message.`];
  if (v && !v.ok) return ['sad', `Not yet. ${v.reason} Compare YOUR RESULT with the TARGET.${m.hints < d.hints.length ? ' Stuck? Take a hint.' : ''}`];
  if (d.type === 'repair' && !m.tries) return ['idle', 'This query is broken. Find what is wrong, fix it in the editor, then press RUN.'];
  if (state.view === 'build' && !state.query.clauses.length) {
    const t = mainTable();
    if (d.type === 'write') return ['idle', `This level changes data. Drag the ${kitFor(d).needed[0] === 'INSERT' ? 'INSERT INTO' : kitFor(d).needed[0] || 'first'} block onto the board, or switch to CODE and type it.`];
    return ['idle', `Drag the ${t} table from the tray onto the board. It becomes SELECT * FROM ${t}. Then add columns and blocks.`];
  }
  if (state.view === 'code' && !String(state.code).trim()) return ['idle', 'Type your SQL in the editor. Suggestions pop up as you type; Tab accepts one.'];
  if (!m.tries) return ['idle', 'Looks ready? Press RUN (Ctrl+Enter). Your result is compared with the target.'];
  return ['idle', 'Changed something? Press RUN again to check it.'];
}

// ── Demo hand: shows the first drag (tray table → board) until the player does it ──
let demoTimer = null;
function updateDemo() {
  const m = state.mission;
  const want = m && !m.field && state.screen === 'level' && state.view === 'build' && !state.query.clauses.length && m.def.type !== 'write' &&
    (state.progress.stats.runs < 4 || levelNo(m.def.id) <= 2) && !document.body.classList.contains('dragging');
  if (!want) { stopDemo(); return; }
  if (demoTimer) return;
  const cycle = () => {
    const src = document.querySelector('.palette .kit-table [data-drag="pal"]');
    const dst = document.querySelector('.rail.empty');
    if (!src || !dst || document.body.classList.contains('dragging')) return;
    const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const hand = h('div', { class: 'demo-hand' }, h('span', { class: 'dh-chip' }, src.textContent.trim()), h('span', { class: 'dh-ptr', html: '<svg viewBox="0 0 24 24"><path d="M9 3.5v10.2l-2.1-2a1.6 1.6 0 0 0-2.3 2.2l4.6 5.1c.8.9 1.9 1.5 3.2 1.5h3.3a4 4 0 0 0 4-4v-5.2a1.5 1.5 0 0 0-3 0V10a1.5 1.5 0 0 0-3 0v-.6a1.5 1.5 0 0 0-3 0V3.5a1.5 1.5 0 0 0-3 0Z"/></svg>' }));
    document.getElementById('drag-layer').append(hand);
    const x0 = a.left + Math.min(30, a.width / 2), y0 = a.top + a.height / 2, x1 = b.left + b.width / 2 - 30, y1 = b.top + b.height / 2 - 40;
    const anim = hand.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 0 },
      { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1, offset: 0.12 },
      { transform: `translate(${x0}px, ${y0}px) scale(.92)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${x1}px, ${y1}px) scale(.92)`, opacity: 1, offset: 0.72 },
      { transform: `translate(${x1}px, ${y1}px) scale(1)`, opacity: 1, offset: 0.82 },
      { transform: `translate(${x1}px, ${y1}px) scale(1)`, opacity: 0 },
    ], { duration: 2600, easing: 'ease-in-out' });
    anim.onfinish = () => hand.remove();
  };
  cycle();
  demoTimer = setInterval(cycle, 3400);
}
export function stopDemo() {
  clearInterval(demoTimer);
  demoTimer = null;
  document.querySelectorAll('.demo-hand').forEach(x => x.remove());
}

// ── LEVEL CLEAR ──
export function showClear({ m, out, before, sql, medals = [] }) {
  const d = m.def;
  const after = rankOf(state.progress.xp);
  const next = nextMission(state.progress, d.id);
  const rankUp = after.index > before.index;
  const title = out.first ? 'LEVEL CLEAR' : out.improved ? 'NEW BEST' : 'CLEARED AGAIN';
  openModal((box, close) => {
    const xpEl = h('b', {}, '0');
    const bar = h('i', { style: { width: `${Math.round((rankUp ? 0 : before.pct) * 100)}%` } });
    box.append(
      h('div', { class: 'clear' },
        h('div', { class: 'clear-rays', 'aria-hidden': 'true' }),
        h('small', { class: 'clear-kicker' }, `LEVEL ${levelNo(d.id)} · ${d.title.toUpperCase()}`),
        h('h2', { class: 'clear-title' }, title),
        h('div', { class: 'clear-stars' }, [0, 1, 2].map(i => h('span', { class: `cs ${i < out.stars ? 'on' : 'off'}`, style: { '--d': `${0.35 + i * 0.38}s` } }, icon('star')))),
        h('div', { class: 'clear-xp' }, '+', xpEl, h('small', {}, ' XP')),
        h('div', { class: 'clear-rank' },
          h('div', { class: 'cr-line' }, h('b', {}, after.name), h('small', {}, after.next ? `${fmtNum(after.next - after.xp)} XP to ${after.nextName}` : 'top rank')),
          h('span', { class: 'xp-bar' }, bar),
          rankUp ? h('div', { class: 'rank-up' }, `RANK UP · ${after.name}`) : null),
        h('div', { class: 'clear-skills' }, d.c.map(c => h('span', {}, conceptById(c).name, h('b', {}, `${out.before[c]}% → ${out.after[c]}%`)))),
        medals.length ? h('div', { class: 'clear-medals' }, medals.map((md, i) => h('span', { title: md.text, style: { '--d': `${2.6 + i * 0.35}s` } }, icon(md.icon), `MEDAL · ${md.name}`))) : null,
        h('p', { class: 'clear-note' }, d.note),
        h('details', { class: 'clear-sol' }, h('summary', {}, 'SHOW THE REFERENCE SOLUTION'),
          h('pre', { class: 'cx-code', html: highlight(formatSql(d.sql)) }),
          sql.trim() && formatSql(sql) !== formatSql(d.sql) ? [h('h4', {}, 'YOUR QUERY'), h('pre', { class: 'cx-code', html: highlight(formatSql(sql)) })] : null)),
      h('div', { class: 'm-foot clear-foot' },
        h('button', { onclick: () => { close(); emit('replay-level', d.id); } }, icon('replay'), 'REPLAY'),
        h('button', { onclick: () => { close(); emit('to-world', d.id); } }, icon('map'), 'MAP'),
        next ? h('button', { class: 'primary next', onclick: () => { close(); emit('play-level', next.id); } }, `NEXT · LEVEL ${levelNo(next.id)}`, icon('next')) : h('button', { class: 'primary', onclick: () => { close(); emit('to-world', d.id); } }, 'ALL CLEAR')));
    sfx('clear');
    confetti();
    [0, 1, 2].forEach(i => setTimeout(() => sfx(i < out.stars ? 'star' : 'nostar', i), 350 + i * 380));
    setTimeout(() => {
      countUp(xpEl, 0, out.xp, 800, () => sfx('tick'));
      bar.style.width = `${Math.round(after.pct * 100)}%`;
      if (rankUp) setTimeout(() => { sfx('rankup'); confetti({ count: 220, spread: 1.4 }); }, 900);
    }, 1400);
    medals.forEach((_, i) => setTimeout(() => sfx('medal'), 2600 + i * 350));
    const nb = box.querySelector('.clear-foot .primary');
    if (nb) setTimeout(() => nb.focus(), 50);
  }, { cls: 'clear-box' });
}
