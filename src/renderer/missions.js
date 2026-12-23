// Mission flow: open on a fresh copy, compute the target, check every run, hints; field ops on the user's own database.
import { h, $, highlight, toast, fmtNum } from './dom.js';
import { state, emit, saveProgress, normalizeSchema } from './state.js';
import { SqliteEngine, datasetImage, lastResultSet, sampleTables } from './engine.js';
import { MISSIONS, missionById } from '../shared/missions.js';
import { conceptById } from '../shared/concepts.js';
import { compare, mustUseMissing, missRows } from '../shared/check.js';
import { recordMission, recordFieldOp, rankOf } from '../shared/progress.js';
import { formatSql, splitStatements } from '../shared/sqltext.js';
import { datasetById } from '../shared/datasets.js';
import { generateOps } from '../shared/generate.js';
import { keyOf } from './sidebar.js';
import { clausesIn } from '../shared/game.js';

let missionEngine = null;
let refEngine = null;
const expectedCache = new Map();

async function engines() {
  if (!missionEngine) missionEngine = new SqliteEngine('mission', { name: 'mission', source: 'mission' });
  if (!refEngine) refEngine = new SqliteEngine('ref', { name: 'ref', source: 'mission' });
  return { missionEngine, refEngine };
}

async function runSets(engine, sql) {
  const res = await engine.run(sql, { noSnapshot: true, max: 20000 });
  if (res.error) throw new Error(res.error);
  return res;
}

async function expectedFor(m) {
  if (expectedCache.has(m.id)) return expectedCache.get(m.id);
  const { refEngine: ref } = await engines();
  await ref.load(await datasetImage(m.db));
  let sets;
  if (m.type === 'write') {
    await runSets(ref, m.sql);
    sets = [];
    for (const q of [].concat(m.check)) sets.push(lastResultSet(await runSets(ref, q)));
  } else sets = [lastResultSet(await runSets(ref, m.sql))];
  expectedCache.set(m.id, sets);
  return sets;
}

export async function openMission(id) {
  const m = missionById(id);
  if (!m) return;
  saveDraft();
  const { missionEngine: me } = await engines();
  const bytes = await datasetImage(m.db);
  await me.load(bytes);
  missionEngine.name = datasetById(m.db).name;
  missionEngine.dataset = m.db;
  const expected = await expectedFor(m);
  state.mission = { def: m, field: false, expected, tries: 0, hints: 0, solved: !!state.progress.solved[m.id], verdict: null, bytes };
  state.target = missionEngine;
  state.schema = normalizeSchema(await missionEngine.schema());
  state.result = null;
  const draft = state.progress.drafts[m.id];
  const codeFirst = m.type === 'repair' || m.code || (m.type === 'write' && !/^(INSERT|UPDATE|DELETE)/i.test(m.sql) && !/^CREATE TABLE/i.test(m.sql));
  emit('mission-open', { draft, codeFirst, starter: m.starter || '' });
}

export async function leaveMission() {
  saveDraft();
  state.mission = null;
  state.target = state.engine;
  state.schema = normalizeSchema(state.engine ? await state.engine.schema() : { tables: [] });
  state.result = null;
  emit('mission-close');
}

export function saveDraft() {
  const m = state.mission;
  if (!m || m.field) return;
  state.progress.drafts[m.def.id] = { view: state.view, code: state.code, query: state.query };
  const keys = Object.keys(state.progress.drafts);
  if (keys.length > 40) delete state.progress.drafts[keys[0]];
  saveProgress();
}

export async function prepareRun() {
  const m = state.mission;
  if (m && !m.field) await missionEngine.load(m.bytes);
}

export async function checkRun(sql, res) {
  const m = state.mission;
  if (!m) return null;
  if (res.error) { m.verdict = { ok: false, reason: 'The query has an error. Fix it and run again.' }; return m.verdict; }
  m.tries++;
  let verdict;
  if (m.field) {
    let want = m.expected;
    try { want = [lastResultSet(await runSets(state.target, m.def.sql))]; m.expected = want; } catch { }
    verdict = compare(lastResultSet(res), want[0], { ordered: m.def.ordered });
    if (!verdict.ok) { const miss = missRows(lastResultSet(res), want[0], { ordered: m.def.ordered }); if (miss && miss.size) res.mark = miss; }
  } else if (m.def.type === 'write') {
    const got = [];
    for (const q of [].concat(m.def.check)) {
      try { got.push(lastResultSet(await runSets(missionEngine, q))); } catch (e) { got.push(null); }
    }
    res.after = got[0] ? { title: [].concat(m.def.check)[0], set: got[0] } : null;
    verdict = { ok: true };
    for (let i = 0; i < got.length; i++) {
      const v = got[i] ? compare(got[i], m.expected[i], { ordered: true }) : { ok: false, reason: 'The table the mission checks does not exist or cannot be read.' };
      if (!v.ok) { verdict = { ...v, reason: `After your change: ${v.reason}` }; break; }
    }
    if (verdict.ok && m.def.mustUse) {
      const miss = mustUseMissing(sql, m.def.mustUse);
      if (miss.length) verdict = { ok: false, reason: `Right data, but the mission asks you to use ${miss.join(' and ')}.` };
    }
  } else {
    verdict = compare(lastResultSet(res), m.expected[0], { ordered: m.def.ordered, names: m.def.names });
    if (!verdict.ok && m.def.type === 'repair' && splitStatements(sql).length === 0) verdict.reason = 'Nothing to run.';
    if (!verdict.ok) {
      const miss = missRows(lastResultSet(res), m.expected[0], { ordered: m.def.ordered });
      if (miss && miss.size) { res.mark = miss; verdict.reason += ` ${miss.size} of your rows (marked red) ${m.def.ordered && !/Row count/.test(verdict.reason) ? 'are in the wrong place or' : ''} do not match the target.`.replace(/\s+/g, ' '); }
    }
  }
  m.verdict = verdict;
  if (verdict.ok && !m.solvedNow) {
    m.solvedNow = true;
    if (m.field) {
      const key = keyOf(state.engine) + '|' + m.def.key;
      const xp = recordFieldOp(state.progress, key, true);
      saveProgress();
      toast('FIELD OP COMPLETE', xp ? `+${xp} XP` : 'Already done before.', 'green');
    } else {
      const before = rankOf(state.progress.xp);
      const out = recordMission(state.progress, m.def, { hints: m.hints, tries: m.tries });
      m.solved = true;
      saveProgress();
      setTimeout(() => emit('level-clear', { m, out, before, sql }), 450);
    }
  }
  return verdict;
}

export function revealHint() {
  const m = state.mission;
  if (!m || m.field) return;
  if (m.hints >= m.def.hints.length) return;
  m.hints++;
  emit('mission-hint');
}

export function hintBlocksFor(m) {
  return clausesIn(m.sql).map(k => (k === 'JOIN:LEFT' ? 'LEFT JOIN' : k));
}

export function renderBrief() {
  const el = $('#brief');
  const m = state.mission;
  if (!m || !m.field) { el.hidden = true; el.replaceChildren(); return; }
  el.hidden = false;
  el.className = `${m.field ? 'field' : ''} ${m.solved || m.solvedNow ? 'solved' : ''}`;
  const d = m.def;
  const exp = m.expected && m.expected[0];
  const v = m.verdict;
  el.replaceChildren(
      h('div', { class: 'brief-head' }, h('span', { class: 'brief-tag' }, `FIELD OP · ${state.engine.name}`), h('b', {}, d.title),
        h('span', { class: 'chips' }, h('span', {}, (conceptById(d.c[0]) || {}).name), m.solvedNow || state.progress.field[keyOf(state.engine) + '|' + d.key] ? h('span', { class: 'ok' }, 'DONE') : null),
        h('span', { class: 'spacer' }), h('button', { dataset: { bact: 'show-ref' }, title: 'Show a reference query' }, 'REVEAL'), h('button', { dataset: { bact: 'close' }, title: 'Close this op' }, '×')),
      h('p', { class: 'brief-text' }, d.brief),
      meta(exp, v, d), m.reveal ? h('pre', { class: 'cx-code', html: highlight(formatSql(d.sql)) }) : null);
}

function meta(exp, v, d) {
  return h('div', { class: 'brief-meta' },
    exp ? h('span', {}, 'TARGET ', h('b', {}, `${exp.columns.length} col · ${fmtNum(exp.rows.length)} row${exp.rows.length === 1 ? '' : 's'}`), d.ordered || d.type === 'write' ? ' · order matters' : ' · any order') : null,
    d.type === 'write' ? h('span', {}, 'CHECKED ON ', h('b', {}, 'the table after your change')) : null,
    h('span', {}, 'SEE ', h('b', {}, 'TARGET'), ' tab below'),
    v ? h('span', { class: `verdict ${v.ok ? 'ok' : 'bad'}` }, v.ok ? '✓ MATCHES THE TARGET' : `✗ ${v.reason}`) : null);
}

export async function buildFieldOps() {
  const e = state.engine;
  if (!e) return;
  const schema = normalizeSchema(await e.schema());
  const samples = await sampleTables(e, schema, 14);
  const list = generateOps(schema, samples, e.dialect);
  state.fieldOps = { db: keyOf(e), list };
}

export async function openField(id) {
  const op = state.fieldOps && state.fieldOps.list.find(o => o.id === id);
  if (!op) return;
  saveDraft();
  if (state.mission && !state.mission.field) { state.target = state.engine; state.schema = normalizeSchema(await state.engine.schema()); }
  let expected = null;
  try { expected = [lastResultSet(await runSets(state.engine, op.sql))]; } catch (e) { toast('OP UNAVAILABLE', e.message, 'red'); return; }
  state.mission = { def: op, field: true, expected, tries: 0, hints: 0, solved: false, verdict: null };
  state.target = state.engine;
  state.result = null;
  emit('mission-open', { draft: null, codeFirst: false, starter: '' });
}

export function missionCount() { return MISSIONS.length; }
