// Game layer: level state, world stats, medals and the level kit (the blocks and pieces a level puts in the tray).
import { CAMPAIGN, WORLDS, levelsOf } from './campaign.js';
import { MISSIONS } from './missions.js';
import { unlocked, streak, rankOf, RANKS, starsOf, today, missionTier } from './progress.js';
import { tokenize } from './sqltext.js';

export const MAX_STARS = CAMPAIGN.length * 3;
export const totalStars = p => CAMPAIGN.reduce((n, m) => n + starsOf(p, m.id), 0);

export function levelState(p, m) {
  if (p.solved[m.id]) return 'done';
  return m.c.every(c => unlocked(p, c)) ? 'open' : 'locked';
}

export function worldStats(p, wid) {
  const ls = levelsOf(wid);
  const done = ls.filter(m => p.solved[m.id]).length;
  const stars = ls.reduce((n, m) => n + starsOf(p, m.id), 0);
  return { total: ls.length, done, stars, maxStars: ls.length * 3, open: ls.some(m => levelState(p, m) !== 'locked') };
}

// The first unsolved mission that blocks a locked level (so the level card can say what to clear first).
export function blockerOf(p, m) {
  for (const x of CAMPAIGN) if (!p.solved[x.id] && x.id !== m.id && levelState(p, x) === 'open' && CAMPAIGN.indexOf(x) < CAMPAIGN.indexOf(m)) return x;
  return null;
}

const solvedCount = p => CAMPAIGN.filter(m => p.solved[m.id]).length;

export const MEDALS = [
  { id: 'first-run', name: 'FIRST CONTACT', text: 'Run your first query', icon: 'bolt', test: p => p.stats.runs >= 1 },
  { id: 'liftoff', name: 'LIFTOFF', text: 'Clear level 1', icon: 'rocket', test: p => !!p.solved[CAMPAIGN[0].id] },
  { id: 'sharp', name: 'SHARPSHOOTER', text: 'Clear a level on the first run with no hints', icon: 'target', test: p => Object.values(p.solved).some(s => s.tries === 1 && !s.hints) },
  { id: 'ten', name: 'TEN DOWN', text: 'Clear 10 levels', icon: 'ten', test: p => solvedCount(p) >= 10 },
  { id: 'perfect', name: 'PERFECTIONIST', text: 'Earn 3 stars on 10 levels', icon: 'star', test: p => CAMPAIGN.filter(m => starsOf(p, m.id) === 3).length >= 10 },
  { id: 'bughunter', name: 'BUG HUNTER', text: 'Clear 3 FIX levels', icon: 'wrench', test: p => MISSIONS.filter(m => m.type === 'repair' && p.solved[m.id]).length >= 3 },
  { id: 'streak3', name: 'ON FIRE', text: 'Play 3 days in a row', icon: 'flame', test: p => streak(p) >= 3 },
  { id: 'streak7', name: 'UNSTOPPABLE', text: 'Play 7 days in a row', icon: 'flame2', test: p => streak(p) >= 7 },
  { id: 'drills', name: 'DRILL SERGEANT', text: 'Answer 25 drill cards right', icon: 'cards', test: p => p.stats.drillsRight >= 25 },
  { id: 'field', name: 'FIELD AGENT', text: 'Clear a field op on your own database', icon: 'radar', test: p => Object.keys(p.field || {}).length >= 1 },
  { id: 'runs100', name: 'CENTURION', text: 'Run 100 queries', icon: 'hundred', test: p => p.stats.runs >= 100 },
  { id: 'half', name: 'HALFWAY THERE', text: `Clear ${Math.ceil(CAMPAIGN.length / 2)} levels`, icon: 'half', test: p => solvedCount(p) >= Math.ceil(CAMPAIGN.length / 2) },
  ...WORLDS.map(w => ({ id: `world-${w.id}`, name: `${w.name} CLEARED`, text: `Clear every level of world ${w.n}`, icon: 'crown', world: w.id, test: p => levelsOf(w.id).every(m => p.solved[m.id]) })),
  { id: 'top', name: 'GRANDMASTER', text: 'Reach the top rank', icon: 'gem', test: p => rankOf(p.xp).index === RANKS.length - 1 },
];

export function checkMedals(p) {
  if (!p.medals) p.medals = {};
  const won = [];
  for (const m of MEDALS) if (!p.medals[m.id] && m.test(p)) { p.medals[m.id] = today(); won.push(m); }
  return won;
}

// ── Level kit ──
const CLAUSE_TESTS = [['WITH', /\bWITH\b/], ['SELECT', /\bSELECT\b/], ['FROM', /\bFROM\b/], ['JOIN:LEFT', /\bLEFT (OUTER )?JOIN\b/], ['JOIN', /(?<!LEFT (OUTER )?)\bJOIN\b/], ['WHERE', /\bWHERE\b/],
  ['GROUPBY', /\bGROUP BY\b/], ['HAVING', /\bHAVING\b/], ['ORDERBY', /\bORDER BY\b(?![^(]*\))/], ['LIMIT', /\bLIMIT\b/], ['UNION', /\b(UNION|EXCEPT|INTERSECT)\b/],
  ['INSERT', /\bINSERT\b/], ['VALUES', /\bVALUES\b/], ['UPDATE', /\bUPDATE\b/], ['SET', /\bSET\b/], ['DELETE', /\bDELETE\b/], ['CREATE', /\bCREATE TABLE\b/]];
export const CLAUSE_ORDER = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'WITH', 'FROM', 'JOIN', 'JOIN:LEFT', 'WHERE', 'GROUPBY', 'HAVING', 'ORDERBY', 'LIMIT', 'VALUES', 'SET', 'UNION'];
const DECOYS = ['WHERE', 'ORDERBY', 'LIMIT', 'GROUPBY', 'JOIN', 'HAVING'];

export function clausesIn(sql) {
  const up = String(sql).replace(/'(?:[^']|'')*'/g, "''").toUpperCase();
  return CLAUSE_TESTS.filter(([, re]) => re.test(up)).map(([k]) => k);
}

const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const COMPARE = ['=', '<>', '<', '>', '<=', '>='];

// What a level puts in the tray: clause blocks (needed + a few decoys from tier 2 on), the words that may be tables, and the pieces (operators, keywords, functions, values).
export function kitFor(m) {
  const needed = clausesIn(m.sql);
  const decoys = [];
  const selectOnly = needed.includes('SELECT') && !needed.some(k => ['INSERT', 'UPDATE', 'DELETE', 'CREATE'].includes(k));
  if (missionTier(m) >= 2 && m.type === 'build' && selectOnly) {
    const pool = DECOYS.filter(d => !needed.includes(d) && !(d === 'JOIN' && needed.includes('JOIN:LEFT')));
    let h = hash(m.id);
    while (decoys.length < 2 && pool.length) { decoys.push(pool.splice(h % pool.length, 1)[0]); h = Math.floor(h / 7) + 3; }
  }
  const clauses = CLAUSE_ORDER.filter(k => needed.includes(k) || decoys.includes(k));
  const { pieces, words } = piecesIn(m.sql);
  return { clauses, needed, decoys, words, pieces };
}

function piecesIn(sql) {
  const toks = tokenize(sql).filter(t => t.k !== 'space' && t.k !== 'comment');
  const out = new Map();
  const words = new Set();
  const add = (label, spec) => { if (!out.has(label)) out.set(label, spec); };
  const up = i => (toks[i] ? toks[i].t.toUpperCase() : '');
  let overDepth = -1, depth = 0, compare = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], u = up(i), prev = up(i - 1);
    if (t.k === 'word' || t.k === 'ident') words.add(t.t.replace(/^["`[]|["`\]]$/g, '').toLowerCase());
    if (t.k === 'number' || t.k === 'string') { add('VALUE', { k: 'lit' }); continue; }
    if (t.k === 'fn') {
      if (u === 'COUNT' && toks[i + 2] && toks[i + 2].t === '*') add('COUNT(*)', { k: 'fn', v: 'COUNT', star: true });
      else add(u, { k: 'fn', v: u });
      continue;
    }
    if (t.k === 'punct') {
      const two = t.t + (toks[i + 1] ? toks[i + 1].t : '');
      if (['<=', '>=', '<>', '!=', '||'].includes(two)) { const op = two === '!=' ? '<>' : two; add(op, { k: 'op', v: op }); if (op !== '||') compare = true; i++; continue; }
      if (t.t === '(') {
        depth++;
        const next = up(i + 1);
        if (prev === 'OVER') { overDepth = depth; continue; }
        if (next === 'SELECT' && prev !== 'AS' && prev !== 'EXISTS') add('SUBQUERY', { k: 'sub' });
        else if (next !== 'SELECT' && !['IN', 'OVER', 'EXISTS'].includes(prev) && !(toks[i - 1] && ['fn', 'word', 'ident'].includes(toks[i - 1].k))) add('( )', { k: 'grp' });
        continue;
      }
      if (t.t === ')') { if (depth === overDepth) overDepth = -1; depth--; continue; }
      if (t.t === '*') {
        if (prev === '(' && toks[i - 2] && toks[i - 2].k === 'fn') continue;
        if (['SELECT', ',', '.', '(', 'DISTINCT'].includes(prev)) add('*', { k: 'star' });
        else add('*', { k: 'op', v: '*' });
        continue;
      }
      if (['=', '<', '>', '+', '-', '/', '%'].includes(t.t)) { add(t.t, { k: 'op', v: t.t }); if (['=', '<', '>'].includes(t.t)) compare = true; }
      continue;
    }
    if (t.k !== 'kw') continue;
    if (u === 'NOT' && ['IN', 'EXISTS'].includes(up(i + 1))) { add(`NOT ${up(i + 1)}`, { k: 'kw', v: `NOT ${up(i + 1)}` }); i++; continue; }
    if (u === 'IS') { const not = up(i + 1) === 'NOT'; add(not ? 'IS NOT NULL' : 'IS NULL', { k: 'kw', v: not ? 'IS NOT NULL' : 'IS NULL' }); i += not ? 2 : 1; continue; }
    if (u === 'PARTITION' && up(i + 1) === 'BY') { add('PARTITION BY', { k: 'kw', v: 'PARTITION BY' }); i++; continue; }
    if (u === 'ORDER' && up(i + 1) === 'BY' && overDepth > 0) { add('ORDER BY ', { k: 'kw', v: 'ORDER BY' }); i++; continue; }
    if (u === 'DISTINCT' && prev === 'SELECT') continue;
    if (u === 'AND' && toks.slice(Math.max(0, i - 3), i).some(x => x.t.toUpperCase() === 'BETWEEN')) continue;
    if (['AND', 'OR', 'NOT', 'IN', 'BETWEEN', 'LIKE', 'EXISTS', 'AS', 'ASC', 'DESC', 'DISTINCT', 'NULL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'OVER'].includes(u)) {
      if (u === 'AS' && toks[i + 1] && toks[i + 1].t === '(') continue;
      add(u, { k: 'kw', v: u });
    }
    if (['TRUE', 'FALSE'].includes(u)) add('VALUE', { k: 'lit' });
  }
  if (compare) for (const op of COMPARE) add(op, { k: 'op', v: op });
  if (out.has('AND') && !out.has('OR')) add('OR', { k: 'kw', v: 'OR' });
  if (out.has('ASC') !== out.has('DESC')) { add('ASC', { k: 'kw', v: 'ASC' }); add('DESC', { k: 'kw', v: 'DESC' }); }
  const rank = s => ({ star: 0, op: 1, kw: 2, fn: 3, lit: 4, grp: 5, sub: 6 }[s.k] ?? 9);
  const pieces = [...out.entries()].map(([label, spec]) => ({ label: label.trim(), spec })).sort((a, b) => rank(a.spec) - rank(b.spec));
  return { pieces, words: [...words] };
}
