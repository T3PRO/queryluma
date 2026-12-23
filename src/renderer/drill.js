// Drill session: clause order (drag to sort), row-count prediction and quick recall cards, fed by the review schedule.
import { h, highlight, openModal, modalHead } from './dom.js';
import { state, saveProgress, emit } from './state.js';
import { planReview, predictDrill } from '../shared/drills.js';
import { recordDrill } from '../shared/progress.js';
import { conceptById } from '../shared/concepts.js';
import { missionById } from '../shared/missions.js';
import { SqliteEngine, datasetImage, lastResultSet } from './engine.js';

let drillEngine = null;
let session = null;

export async function startDrill() {
  const plan = planReview(state.progress, 6);
  for (let i = 0; i < plan.length; i++) {
    if (plan[i].kind === 'predict-pending') {
      const m = missionById(plan[i].mission);
      try {
        if (!drillEngine) drillEngine = new SqliteEngine('drill', { name: 'drill', source: 'mission' });
        await drillEngine.load(await datasetImage(m.db));
        const res = await drillEngine.run(m.sql, { noSnapshot: true, max: 20000 });
        const set = lastResultSet(res);
        plan[i] = set ? predictDrill(m, set.rows.length) : null;
      } catch { plan[i] = null; }
    }
  }
  session = { plan: plan.filter(Boolean), i: 0, results: [], xp: 0 };
  openModal((box, close) => { session.box = box; session.close = close; draw(); }, { wide: true, onClose: () => { session = null; emit('progress'); } });
}

function draw() {
  const s = session;
  const box = s.box;
  if (s.i >= s.plan.length) return summary();
  const d = s.plan[s.i];
  const concept = conceptById(d.concept);
  const kind = { order: 'CLAUSE ORDER', predict: 'PREDICT THE ROWS', recall: 'QUICK RECALL' }[d.kind];
  const body = h('div', { class: 'drill' },
    h('div', { class: 'drill-progress' }, s.plan.map((_, i) => h('i', { class: i < s.i ? (s.results[i] ? 'done' : 'miss') : i === s.i ? 'cur' : '' }))),
    h('div', { class: 'drill-kind' }, `${kind} · ${concept.name}`));
  const foot = h('div', { class: 'm-foot' }, h('span', { class: 'spacer muted' }, `${s.i + 1} / ${s.plan.length}`));
  if (d.kind === 'order') {
    body.append(h('div', { class: 'drill-q' }, `Drag the clauses into a working order. ${d.brief}`));
    const list = h('ul', { class: 'order-list', dataset: { drop: 'list', order: '1' } }, d.mixed.map((p, i) => h('li', { class: 'order-item', dataset: { drag: 'order', item: '', idx: i } }, p)));
    body.append(list);
    foot.append(h('button', { class: 'primary', onclick: () => answerOrder(d, list, foot) }, 'CHECK ORDER'));
  } else if (d.kind === 'predict') {
    body.append(h('div', { class: 'drill-q' }, `How many rows does this query return? (${d.title})`), h('pre', { class: 'cx-code', html: highlight(d.sql) }));
    body.append(h('div', { class: 'drill-opts' }, d.options.map(o => h('button', { onclick: e => answerPick(d, o, e.currentTarget, foot) }, o.text))));
  } else {
    body.append(h('div', { class: 'drill-q' }, d.q), h('div', { class: 'drill-opts' }, d.options.map(o => h('button', { onclick: e => answerPick(d, o, e.currentTarget, foot) }, o.text))));
  }
  box.replaceChildren(modalHead('DRILL', s.close), body, foot);
}

export function reorderDrill(list, from, to) {
  const items = [...list.children];
  const el = items[from];
  if (!el) return;
  const ref = items[to] || null;
  list.insertBefore(el, ref === el ? el.nextSibling : ref);
  [...list.children].forEach((c, i) => { c.dataset.idx = i; });
}

function answerOrder(d, list, foot) {
  const got = [...list.children].map(li => li.textContent);
  const ok = got.every((t, i) => t === d.parts[i]);
  [...list.children].forEach((li, i) => li.classList.add(li.textContent === d.parts[i] ? 'right' : 'wrong'));
  finish(d, ok, foot, ok ? 'Right order.' : 'Not quite. Working order:', ok ? null : d.parts.join('\n'));
}

function answerPick(d, o, btn, foot) {
  if (session.answered) return;
  const ok = o.right;
  btn.classList.add(ok ? 'right' : 'wrong');
  if (!ok) [...btn.parentElement.children].forEach((b, i) => { if (d.options[i].right) b.classList.add('right'); });
  finish(d, ok, foot, ok ? 'Correct.' : `The answer is ${d.options.find(x => x.right).text}.`);
}

function finish(d, ok, foot, text, detail) {
  const s = session;
  if (s.answered) return;
  s.answered = true;
  s.results[s.i] = ok;
  s.xp += recordDrill(state.progress, d.concept, ok);
  saveProgress();
  foot.previousElementSibling.append(h('div', { class: `drill-feedback ${ok ? 'ok' : 'bad'}` }, text, detail ? h('pre', {}, detail) : null));
  foot.querySelectorAll('button').forEach(b => b.remove());
  const next = h('button', { class: 'primary', onclick: () => { s.i++; s.answered = false; draw(); } }, s.i + 1 < s.plan.length ? 'NEXT ▸' : 'FINISH');
  foot.append(next);
  next.focus();
}

function summary() {
  const s = session;
  const right = s.results.filter(Boolean).length;
  s.box.replaceChildren(modalHead('DRILL COMPLETE', s.close),
    h('div', { class: 'debrief' }, h('h2', {}, `${right} / ${s.plan.length}`), h('div', { class: 'xp' }, `+${s.xp}`, h('small', {}, 'XP')),
      h('p', { class: 'muted' }, right === s.plan.length ? 'Clean sweep. These skills move to a longer interval.' : 'Missed skills come back sooner; the right ones wait longer.')),
    h('div', { class: 'm-foot' }, h('button', { onclick: s.close }, 'CLOSE'), h('button', { class: 'primary', onclick: () => { s.close(); startDrill(); } }, 'ANOTHER ROUND')));
}
