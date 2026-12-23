// Drill cards for the review queue: clause order, row-count prediction and quick recall.
import { CONCEPTS, conceptById } from './concepts.js';
import { MISSIONS } from './missions.js';
import { topLevelClauses, splitStatements, formatSql } from './sqltext.js';
import { due } from './progress.js';

export function shuffle(arr, r = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function orderDrill(m) {
  if (m.type === 'write' || splitStatements(m.sql).length !== 1) return null;
  const parts = topLevelClauses(m.sql);
  if (parts.length < 3 || parts.length > 8 || new Set(parts).size !== parts.length) return null;
  if (parts.some(x => /^(WITH|UNION|INTERSECT|EXCEPT)\b/i.test(x))) return null;
  let mixed = shuffle(parts);
  for (let i = 0; i < 5 && mixed.every((p, j) => p === parts[j]); i++) mixed = shuffle(parts);
  return { kind: 'order', concept: m.c[0], mission: m.id, db: m.db, title: m.title, brief: m.brief, parts, mixed };
}

export function recallDrill(conceptId, r = Math.random) {
  const c = conceptById(conceptId);
  if (!c || !c.recall.length) return null;
  const card = c.recall[Math.floor(r() * c.recall.length)];
  const options = card.options.map((text, i) => ({ text, right: i === card.a }));
  return { kind: 'recall', concept: conceptId, q: card.q, options: shuffle(options, r) };
}

export function predictDrill(m, rows) {
  const n = rows;
  const pool = new Set([n]);
  const cand = [n + 1, n - 1, n * 2, Math.round(n / 2), n + 3, 0, 1, n + 10, Math.max(0, n - 5)];
  for (const x of shuffle(cand)) { if (pool.size >= 4) break; if (x >= 0 && !pool.has(x)) pool.add(x); }
  return { kind: 'predict', concept: m.c[0], mission: m.id, db: m.db, title: m.title, sql: formatSql(m.sql), options: shuffle([...pool]).map(v => ({ text: String(v), right: v === n })) };
}

export function planReview(p, size = 6) {
  const dueIds = due(p);
  const seen = CONCEPTS.filter(c => p.concepts[c.id]).map(c => c.id);
  const pool = dueIds.length ? dueIds : seen.length ? seen : ['select', 'columns', 'where', 'orderby'];
  const plan = [];
  const kinds = ['order', 'recall', 'predict'];
  let i = 0;
  for (const id of shuffle(pool)) {
    if (plan.length >= size) break;
    const kind = kinds[i++ % kinds.length];
    const ms = MISSIONS.filter(m => m.c.includes(id) && m.type !== 'write');
    if (kind === 'order') {
      const d = ms.map(orderDrill).find(Boolean);
      plan.push(d || recallDrill(id));
    } else if (kind === 'predict' && ms.length) {
      const m = ms[Math.floor(Math.random() * ms.length)];
      plan.push({ kind: 'predict-pending', concept: id, mission: m.id });
    } else plan.push(recallDrill(id));
  }
  while (plan.length < Math.min(size, 3)) plan.push(recallDrill(shuffle(pool)[0]) || recallDrill('select'));
  return plan.filter(Boolean);
}
