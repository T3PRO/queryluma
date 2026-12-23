// Ranks, XP, per-skill mastery and the review schedule (Leitner boxes).
import { CONCEPTS, SECTORS, conceptById } from './concepts.js';
import { MISSIONS } from './missions.js';
import { CAMPAIGN } from './campaign.js';

export const RANKS = [
  { name: 'CADET', xp: 0 }, { name: 'PATHFINDER', xp: 150 }, { name: 'OPERATOR', xp: 400 }, { name: 'ANALYST', xp: 800 }, { name: 'ENGINEER', xp: 1400 },
  { name: 'ARCHITECT', xp: 2200 }, { name: 'VANGUARD', xp: 3200 }, { name: 'GRANDMASTER', xp: 4500 },
];
const INTERVALS = [0, 1, 2, 4, 8, 16, 32];

export const today = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export function emptyProgress() {
  return { version: 1, xp: 0, solved: {}, tries: {}, concepts: {}, field: {}, medals: {}, stats: { runs: 0, errors: 0, drills: 0, drillsRight: 0, missions: 0 }, days: [], drafts: {} };
}

export function normalize(p) {
  const base = emptyProgress();
  if (!p || typeof p !== 'object') return base;
  return { ...base, ...p, stats: { ...base.stats, ...(p.stats || {}) } };
}

export function rankOf(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const cur = RANKS[i], next = RANKS[i + 1];
  return { index: i, name: cur.name, xp, floor: cur.xp, next: next ? next.xp : null, nextName: next ? next.name : null, pct: next ? (xp - cur.xp) / (next.xp - cur.xp) : 1 };
}

export function missionTier(m) {
  const tiers = m.c.map(id => (SECTORS.find(s => s.id === conceptById(id).sector) || { tier: 1 }).tier);
  return Math.max(...tiers);
}
export const baseXp = m => [0, 20, 30, 45, 60, 80][missionTier(m)] + (m.type === 'repair' ? 5 : 0);

export function xpFor(m, { hints = 0, tries = 1 }) {
  const factor = Math.max(0.25, 1 - hints * 0.25);
  return Math.round(baseXp(m) * factor) + (tries <= 1 && hints === 0 ? 10 : 0);
}

export function touchDay(p) {
  const d = today();
  if (!p.days.includes(d)) p.days = [...p.days, d].slice(-400);
}

export function streak(p) {
  const days = new Set(p.days);
  let n = 0;
  let d = today();
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

function bump(p, conceptId, good) {
  const s = p.concepts[conceptId] || { box: 0, due: today(), seen: 0, right: 0 };
  s.seen++;
  if (good) { s.right++; s.box = Math.min(INTERVALS.length - 1, s.box + 1); }
  else s.box = Math.max(0, s.box - 2);
  s.due = addDays(today(), INTERVALS[s.box]);
  s.last = today();
  p.concepts[conceptId] = s;
}

export const starsFor = hints => Math.max(1, 3 - hints);
export const starsOf = (p, id) => { const s = p.solved[id]; return s ? s.stars ?? starsFor(s.hints || 0) : 0; };

export function recordMission(p, m, { hints = 0, tries = 1 }) {
  touchDay(p);
  const prev = p.solved[m.id];
  const first = !prev;
  const stars = starsFor(hints);
  const prevStars = first ? 0 : starsOf(p, m.id);
  const improved = !first && stars > prevStars;
  const xp = first ? xpFor(m, { hints, tries }) : improved ? 5 * (stars - prevStars) : 0;
  const before = Object.fromEntries(m.c.map(c => [c, mastery(p, c)]));
  if (first) {
    p.solved[m.id] = { at: today(), hints, tries, stars };
    p.stats.missions++;
  } else if (improved) {
    p.solved[m.id] = { ...prev, hints: Math.min(prev.hints ?? hints, hints), stars };
  }
  p.xp += xp;
  for (const c of m.c) bump(p, c, hints < 2);
  const after = Object.fromEntries(m.c.map(c => [c, mastery(p, c)]));
  return { xp, first, improved, stars, prevStars, before, after };
}

export function recordFieldOp(p, key, ok) {
  touchDay(p);
  if (ok && !p.field[key]) { p.field[key] = today(); p.xp += 15; return 15; }
  return 0;
}

export function recordDrill(p, conceptId, ok) {
  touchDay(p);
  p.stats.drills++;
  if (ok) p.stats.drillsRight++;
  bump(p, conceptId, ok);
  if (ok) p.xp += 5;
  return ok ? 5 : 0;
}

export function recordRun(p, ok) {
  p.stats.runs++;
  if (!ok) p.stats.errors++;
  touchDay(p);
}

export function mastery(p, conceptId) {
  const ms = MISSIONS.filter(m => m.c.includes(conceptId));
  const solved = ms.filter(m => p.solved[m.id]);
  const clean = solved.filter(m => p.solved[m.id].hints === 0).length;
  const part = ms.length ? (solved.length + clean) / (ms.length * 2) : 0;
  const s = p.concepts[conceptId];
  const review = s ? Math.min(1, s.box / 4) : 0;
  return Math.round(part * 70 + review * 30);
}

export const stars = pct => Math.min(5, Math.floor(pct / 20));

export function unlocked(p, conceptId) {
  const c = conceptById(conceptId);
  return c.deps.every(d => mastery(p, d) >= 25 || MISSIONS.some(m => m.c[0] === d && p.solved[m.id]));
}

export function due(p) {
  const t = today();
  return CONCEPTS.filter(c => p.concepts[c.id] && p.concepts[c.id].due <= t).map(c => c.id);
}

export function overall(p) {
  const total = MISSIONS.length;
  const done = MISSIONS.filter(m => p.solved[m.id]).length;
  const avg = Math.round(CONCEPTS.reduce((s, c) => s + mastery(p, c.id), 0) / CONCEPTS.length);
  return { total, done, avg };
}

export function nextMission(p, after) {
  const order = CAMPAIGN;
  const at = after ? order.findIndex(m => m.id === after) : -1;
  if (at >= 0) {
    for (let i = 1; i < order.length; i++) {
      const m = order[(at + i) % order.length];
      if (!p.solved[m.id]) return m;
    }
    return null;
  }
  return order.find(m => !p.solved[m.id] && m.c.every(c => unlocked(p, c))) || order.find(m => !p.solved[m.id]) || null;
}
