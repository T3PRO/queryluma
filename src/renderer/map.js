// MAP view: rank, stats, review queue and the skill constellation (mastery ring per skill, lines from prerequisites).
import { h, fmtNum } from './dom.js';
import { state, emit } from './state.js';
import { SECTORS, CONCEPTS, conceptById } from '../shared/concepts.js';
import { MISSIONS } from '../shared/missions.js';
import { rankOf, mastery, stars, unlocked, due, overall, streak, RANKS } from '../shared/progress.js';

const COLUMNS = [['retrieve'], ['filter'], ['shape', 'aggregate'], ['combine', 'write'], ['nest', 'define'], ['analyze']];

export function renderMap(el) {
  const p = state.progress;
  const rank = rankOf(p.xp);
  const o = overall(p);
  const dueList = due(p);
  const acc = p.stats.runs ? Math.round(((p.stats.runs - p.stats.errors) / p.stats.runs) * 100) : 0;
  const pips = Array.from({ length: RANKS.length }, (_, i) => {
    const a = (i / RANKS.length) * Math.PI * 2 - Math.PI / 2;
    return `<circle cx="${43 + Math.cos(a) * 38}" cy="${43 + Math.sin(a) * 38}" r="3" style="fill:${i <= rank.index ? 'var(--accent)' : 'rgba(var(--accent-rgb),.18)'}"/>`;
  }).join('');
  const emblem = `<svg viewBox="0 0 86 86"><path d="M43 10 71 26V60L43 76 15 60V26Z" style="fill:rgba(var(--accent-rgb),.1);stroke:var(--accent);stroke-width:1.6"/>
    <path d="M43 24 59 33V53L43 62 27 53V33Z" style="fill:var(--accent);opacity:.25"/><text x="43" y="48" text-anchor="middle" style="fill:var(--strong);font:700 16px var(--font-display)">${rank.index + 1}</text>${pips}</svg>`;
  el.replaceChildren(h('div', { class: 'map-wrap' },
    h('div', { class: 'map-top' },
      h('div', { class: 'tile rank-card' }, h('span', { html: emblem }),
        h('div', {}, h('div', { class: 'rk-name' }, rank.name), h('div', { class: 'rk-sub' }, `${fmtNum(p.xp)} XP${rank.next ? ` · ${fmtNum(rank.next - p.xp)} to ${rank.nextName}` : ' · top rank'}`),
          h('div', { class: 'rk-bar' }, h('i', { style: { width: `${Math.round(rank.pct * 100)}%` } })))),
      h('div', { class: 'tile' }, h('h4', {}, 'SERVICE RECORD'), h('div', { class: 'stat-grid' },
        stat(`${o.done}/${o.total}`, 'MISSIONS'), stat(`${o.avg}%`, 'AVG MASTERY'), stat(`${acc}%`, 'CLEAN RUNS'),
        stat(streak(p), 'DAY STREAK'), stat(`${p.stats.drillsRight}/${p.stats.drills}`, 'DRILLS RIGHT'), stat(fmtNum(p.stats.runs), 'QUERIES RUN'))),
      h('div', { class: 'tile review-card' }, h('h4', {}, 'DAILY OPS'),
        h('div', { class: 'due-n' }, dueList.length), h('p', {}, dueList.length ? `skill${dueList.length === 1 ? '' : 's'} due for a refresh: ${dueList.slice(0, 4).map(id => conceptById(id).name).join(', ')}${dueList.length > 4 ? '…' : ''}.` :
          Object.keys(p.concepts).length ? 'Nothing due. Skills come back here on a schedule (1, 2, 4, 8… days) so they stick.' : 'Solve a few missions: their skills come back here on a schedule so they stick.'),
        h('button', { class: 'primary', onclick: () => emit('start-drill') }, dueList.length ? 'START DRILL' : 'QUICK DRILL'))),
    constellation(p),
    h('div', { class: 'map-legend' },
      h('span', {}, h('i', { style: { '--c': 'var(--dim)' } }), 'NEEDS PREREQUISITES'), h('span', {}, h('i', { style: { '--c': 'var(--accent)' } }), 'OPEN'),
      h('span', {}, h('i', { style: { '--c': 'var(--amber)' } }), 'DUE FOR REVIEW'), h('span', {}, h('i', { style: { '--c': 'var(--green)' } }), 'MASTERED (80%+)'),
      h('span', {}, '★ = 20% MASTERY'), h('span', {}, 'CLICK A SKILL FOR ITS CODEX CARD AND MISSIONS'))));
}

const stat = (v, l) => h('div', { class: 'stat' }, h('b', {}, v), h('small', {}, l));

function constellation(p) {
  const colW = 200, nodeH = 64, top = 56;
  const pos = new Map();
  const boxes = [];
  let height = 0;
  COLUMNS.forEach((secs, ci) => {
    let y = top;
    const cx = 110 + ci * colW;
    for (const sid of secs) {
      const nodes = CONCEPTS.filter(c => c.sector === sid);
      const y0 = y;
      nodes.forEach((c, i) => pos.set(c.id, { x: cx + (i % 2 ? 42 : -42), y: y + 34 + i * nodeH }));
      y += 34 + nodes.length * nodeH + 10;
      boxes.push({ sid, x: cx - 92, y: y0 - 26, w: 184, h: y - y0 + 6 });
      y += 40;
    }
    height = Math.max(height, y);
  });
  const dueSet = new Set(due(p));
  let svg = `<svg class="map-svg" viewBox="0 0 ${110 + (COLUMNS.length - 1) * colW + 110} ${height}" role="img" aria-label="Skill map">`;
  for (const b of boxes) {
    const s = SECTORS.find(x => x.id === b.sid);
    svg += `<g class="map-sector"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/><text x="${b.x + b.w / 2}" y="${b.y + 18}">${s.name}</text></g>`;
  }
  for (const c of CONCEPTS) {
    const a = pos.get(c.id);
    for (const d of c.deps) {
      const b = pos.get(d);
      if (!b) continue;
      const lit = mastery(p, d) >= 25;
      const mx = (a.x + b.x) / 2;
      svg += `<path class="map-edge ${lit ? 'lit' : ''}" d="M${b.x} ${b.y} C${mx} ${b.y} ${mx} ${a.y} ${a.x} ${a.y}"/>`;
    }
  }
  const R = 22, C = 2 * Math.PI * R;
  for (const c of CONCEPTS) {
    const { x, y } = pos.get(c.id);
    const m = mastery(p, c.id);
    const cls = [unlocked(p, c.id) ? '' : 'locked', m >= 80 ? 'mastered' : '', dueSet.has(c.id) ? 'due' : ''].join(' ');
    const solved = MISSIONS.filter(x2 => x2.c.includes(c.id) && p.solved[x2.id]).length;
    const total = MISSIONS.filter(x2 => x2.c.includes(c.id)).length;
    svg += `<g class="map-node ${cls}" tabindex="0" data-concept="${c.id}" role="button" aria-label="${c.name} ${m}%">
      <title>${c.name} · ${m}% · ${solved}/${total} missions${dueSet.has(c.id) ? ' · due for review' : ''}</title>
      <circle class="mn-glow" cx="${x}" cy="${y}" r="${R + 10}"/><circle class="mn-bg" cx="${x}" cy="${y}" r="${R}"/><circle class="mn-ring" cx="${x}" cy="${y}" r="${R - 5}"/>
      <circle class="mn-arc" cx="${x}" cy="${y}" r="${R - 5}" style="stroke-dasharray:${((C * (R - 5)) / R * m / 100).toFixed(1)} 400"/>
      <text class="mn-pct" x="${x}" y="${y}">${m}</text>
      <text class="mn-name" x="${x}" y="${y + R + 13}">${c.name}</text>
      <text class="mn-stars" x="${x}" y="${y + R + 24}">${'★'.repeat(stars(m))}${'☆'.repeat(5 - stars(m))}</text></g>`;
  }
  svg += '</svg>';
  const wrap = h('div', { html: svg });
  wrap.addEventListener('click', e => { const n = e.target.closest('[data-concept]'); if (n) emit('codex', n.dataset.concept); });
  wrap.addEventListener('keydown', e => { const n = e.target.closest('[data-concept]'); if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); emit('codex', n.dataset.concept); } });
  return wrap;
}
