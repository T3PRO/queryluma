// HOME screen: the player card (rank, XP, stars, streak), the big PLAY button, the mode tiles and the medal case.
import { h, fmtNum } from './dom.js';
import { state, emit } from './state.js';
import { icon } from './icons.js';
import { sfx } from './sfx.js';
import { rankOf, nextMission, streak, due, overall, RANKS } from '../shared/progress.js';
import { CAMPAIGN, WORLDS, levelNo, worldById, worldOfMission } from '../shared/campaign.js';
import { MEDALS, totalStars, MAX_STARS, worldStats } from '../shared/game.js';

export function emblemSvg(rankIndex, size = 120) {
  const pips = Array.from({ length: RANKS.length }, (_, i) => {
    const a = (i / RANKS.length) * Math.PI * 2 - Math.PI / 2;
    return `<circle cx="${60 + Math.cos(a) * 54}" cy="${60 + Math.sin(a) * 54}" r="3.6" class="${i <= rankIndex ? 'on' : ''}"/>`;
  }).join('');
  return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" class="emblem" aria-hidden="true">
    <circle class="em-ring fx-spin-slow" cx="60" cy="60" r="46"/>
    <path class="em-hex" d="M60 18 96 39V81L60 102 24 81V39Z"/><path class="em-in" d="M60 34 82 46.5V73.5L60 86 38 73.5V46.5Z"/>
    <text x="60" y="69" text-anchor="middle">${rankIndex + 1}</text><g class="em-pips">${pips}</g></svg>`;
}

export function renderHome(el) {
  const p = state.progress;
  const r = rankOf(p.xp);
  const next = nextMission(p);
  const o = overall(p);
  const fresh = !o.done && !p.stats.runs;
  const stars = totalStars(p);
  const dueN = due(p).length;
  const medals = MEDALS.filter(m => p.medals && p.medals[m.id]).length;
  const nextWorld = next ? worldById(worldOfMission(next)) : null;
  const worldsOpen = WORLDS.filter(w => worldStats(p, w.id).open).length;

  const tile = (go, ic, title, sub, extra = {}) => h('button', { class: `tile-btn ${extra.cls || ''}`, dataset: { go }, style: extra.style || null },
    h('span', { class: 'tb-ico' }, icon(ic)), h('span', { class: 'tb-text' }, h('b', {}, title), h('small', {}, sub)), extra.badge ? h('span', { class: 'tb-badge' }, extra.badge) : null);

  const root = h('div', { class: 'home' },
    h('div', { class: 'home-hero' },
      h('div', { class: 'hero-card hud-frame' },
        h('span', { class: 'hero-emblem', html: emblemSvg(r.index, 132) }),
        h('div', { class: 'hero-text' },
          h('small', {}, fresh ? 'WELCOME, RECRUIT' : 'RANK ' + (r.index + 1) + ' OF ' + RANKS.length),
          h('h1', {}, r.name),
          h('div', { class: 'xp-line' }, h('span', { class: 'xp-bar' }, h('i', { style: { width: `${Math.round(r.pct * 100)}%` } })),
            h('small', {}, r.next ? `${fmtNum(p.xp - r.floor)} / ${fmtNum(r.next - r.floor)} XP to ${r.nextName}` : `${fmtNum(p.xp)} XP · top rank`)),
          h('div', { class: 'hero-stats' },
            stat('map', `${o.done}/${CAMPAIGN.length}`, 'LEVELS'), stat('star', `${stars}/${MAX_STARS}`, 'STARS'),
            stat('flame', streak(p), 'DAY STREAK'), stat('medal', `${medals}/${MEDALS.length}`, 'MEDALS')))),
      next ? h('button', { class: 'play-big', dataset: { go: 'continue' } },
        h('span', { class: 'pb-ring' }, icon('play')),
        h('span', { class: 'pb-text' },
          h('b', {}, fresh ? 'START' : 'CONTINUE'),
          h('small', {}, `LEVEL ${levelNo(next.id)} · ${next.title.toUpperCase()}`),
          h('em', {}, `WORLD ${nextWorld.n} · ${nextWorld.name}`)))
        : h('div', { class: 'play-big done' }, h('span', { class: 'pb-ring' }, icon('crown')), h('span', { class: 'pb-text' }, h('b', {}, 'ALL CLEAR'), h('small', {}, 'Every level is cleared. Chase 3 stars, run drills, or open your own database.')))),
    fresh ? h('div', { class: 'howto' },
      step(1, 'PICK A LEVEL', 'Each level asks for one result from a small database.'),
      step(2, 'DRAG BLOCKS', 'Drag tables, columns and blocks onto the board. They snap into the right order.'),
      step(3, 'PRESS RUN', 'Your result is compared with the target. Match it to clear the level and earn stars.')) : null,
    h('div', { class: 'tiles' },
      tile('world', 'map', 'CAMPAIGN', `${worldsOpen} of ${WORLDS.length} worlds open · ★ ${stars}`),
      tile('drill', 'cards', 'DAILY DRILL', dueN ? `${dueN} skill${dueN === 1 ? '' : 's'} due for a refresh` : 'A quick round of 6 cards', { badge: dueN ? String(dueN) : null }),
      tile('skills', 'nodes', 'SKILL MAP', `Mastery of 40 skills · average ${o.avg}%`),
      tile('field', 'radar', 'FIELD OPS', 'Missions built from your own database'),
      tile('bench', 'bench', 'WORKBENCH', 'Free SQL on any database: SQLite, PostgreSQL, MySQL'),
      tile('codex', 'book', 'CODEX', 'A card for every clause: syntax, example, mistakes')),
    h('div', { class: 'medal-case' },
      h('h3', {}, `MEDALS · ${medals} / ${MEDALS.length}`),
      h('div', { class: 'medals' }, MEDALS.map(m => {
        const got = p.medals && p.medals[m.id];
        return h('span', { class: `medal ${got ? 'got' : ''}`, title: `${m.name} — ${m.text}${got ? ` · earned ${got}` : ''}` }, icon(m.icon), h('small', {}, m.name));
      }))));
  el.replaceChildren(root);
}

const stat = (ic, v, l) => h('span', { class: 'hs' }, icon(ic), h('b', {}, v), h('small', {}, l));
const step = (n, t, d) => h('div', { class: 'howto-step' }, h('i', {}, n), h('b', {}, t), h('span', {}, d));

export function mountHome(el) {
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    sfx('click');
    emit('home-go', b.dataset.go);
  });
  el.addEventListener('pointerover', e => { const b = e.target.closest('.tile-btn, .play-big'); if (b && !b.contains(e.relatedTarget)) sfx('hover'); });
}
