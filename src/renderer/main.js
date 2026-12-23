// QueryLuma renderer entry: boot, screens (home, campaign, level, skills, workbench), the run flow, drag-and-drop rules and shortcuts.
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/orbitron';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './app.css';
import './game.css';
import { h, $, $$, toast, modalOpen, closeModal } from './dom.js';
import { state, on, emit, loadProfile, applySettings, saveSettings, saveProgress, persistProgress, undo, redo, pushUndo, normalizeSchema, dialect } from './state.js';
import { initDnd } from './dnd.js';
import { mountBuilder, renderBuilder, commit, insertToken, acceptsToken, addClauseToRail, previewClause, clearPreview, dropOnEmptyRail, removeDragged, startWithTable, queryById, setHintBlocks, setKit, clearSuggestions } from './builder.js';
import { mountEditor, setCode, focusEditor, insertAtCaret } from './editor.js';
import { mountDock, renderDock, showTab, setPipeline, setPlan, resetSetPick, currentTab } from './results.js';
import { mountSidebar, renderSidebar, showPane, currentPane, keyOf } from './sidebar.js';
import { openMission, leaveMission, prepareRun, checkRun, revealHint, renderBrief, hintBlocksFor, buildFieldOps, openField, saveDraft } from './missions.js';
import { renderHome, mountHome } from './home.js';
import { mountWorld, showWorld, renderWorld } from './world.js';
import { renderGoal, mountGoal, renderCoach, stopDemo, showClear, currentSql } from './level.js';
import { sfx, setSound } from './sfx.js';
import { shake } from './fx.js';
import { icon } from './icons.js';
import { renderMap } from './map.js';
import { openCodex, closeCodex, codexOpen, renderCodex } from './codex.js';
import { startDrill, reorderDrill } from './drill.js';
import { openDbPicker, useBuiltin, importCsv } from './dbpicker.js';
import { openSettings } from './settings.js';
import { stopEngine, setStallHandler, lastResultSet } from './engine.js';
import { compile, newQuery, pipeline, CLAUSES, canAdd, locate, qi, qname } from '../shared/compile.js';
import { splitStatements, firstKeyword, stripComments } from '../shared/sqltext.js';
import { rankOf, streak, recordRun, nextMission } from '../shared/progress.js';
import { levelNo, worldById, worldOfMission } from '../shared/campaign.js';
import { missionById } from '../shared/missions.js';
import { checkMedals, totalStars, kitFor } from '../shared/game.js';
import { CLAUSE_CONCEPT } from '../shared/concepts.js';

async function boot() {
  await loadProfile();
  applySettings();
  const bootEl = $('#boot');
  if (!state.settings.boot) bootEl.hidden = true;
  mountBuilder($('#view-build'));
  mountEditor($('#view-code'));
  mountDock();
  mountSidebar();
  mountHome($('#home'));
  mountWorld($('#world'));
  mountGoal();
  setSound(state.settings.sound);
  wire();
  initDnd({ payload, accept, drop, hover, leave: () => clearPreview(), start: dragStart, end: dragEnd });
  setStallHandler(() => { state.running = false; setBusy(false); });
  try {
    const last = state.settings.lastDb && ['market', 'crew', 'starport', 'scratch'].includes(state.settings.lastDb) ? state.settings.lastDb : 'market';
    await useBuiltin(last, { quiet: true });
  } catch (e) {
    toast('ENGINE ERROR', e.message, 'red', null, 12000);
  }
  setScreen('home');
  setTimeout(() => { bootEl.classList.add('done'); setTimeout(() => { bootEl.hidden = true; }, 500); }, state.settings.boot ? 900 : 0);
  window.__ql = { state, emit, run, commit, startWithTable, openMission: playLevel, insertToken, addClauseToRail, setCode, setView, setScreen, showTab, showPane, compile, useBuiltin, leaveMission, openCodex, startDrill, buildFieldOps, openField, openDbPicker, openSettings };
}

// ── Medals: shown on the LEVEL CLEAR overlay when one is open, otherwise as toasts once no dialog is open ──
const medalQueue = [];
function flushMedals() {
  if (!medalQueue.length) return;
  if (modalOpen()) { setTimeout(flushMedals, 900); return; }
  const md = medalQueue.shift();
  sfx('medal');
  toast(`MEDAL · ${md.name}`, md.text, 'gold');
  if (medalQueue.length) setTimeout(flushMedals, 900);
}

// ── Screens ──
const BACK = { level: 'MAP', world: 'HOME', skills: 'HOME', bench: 'HOME' };
export function setScreen(name) {
  const prev = state.screen;
  state.screen = name;
  document.body.dataset.screen = name;
  $('#home').hidden = name !== 'home';
  $('#world').hidden = name !== 'world';
  $('#skills').hidden = name !== 'skills';
  $('#workspace').hidden = name !== 'level' && name !== 'bench';
  $('#hud').hidden = name !== 'bench';
  $('#goal').hidden = name !== 'level';
  if (name !== 'level') stopDemo();
  if (name === 'home') renderHome($('#home'));
  if (name === 'skills') renderSkills();
  if (name === 'bench') { setKit(null); setHintBlocks([]); renderSidebar(); }
  if (name === 'level' || name === 'bench') { renderBuilder(); renderDock(); renderBrief(); updateRunHint(); }
  if (prev !== name && codexOpen() && (name === 'home' || name === 'world')) closeCodex();
  updateTopbar();
}

function renderSkills() {
  const el = $('#skills');
  el.replaceChildren(h('div', { class: 'skills-screen' }, h('div', { class: 'view-map-host' })));
  renderMap(el.querySelector('.view-map-host'));
}

async function goBack() {
  sfx('back');
  if (state.screen === 'level') { emit('to-world', state.mission && !state.mission.field ? state.mission.def.id : null); return; }
  if (state.screen === 'bench' && state.mission && state.mission.field) { state.mission = null; renderBrief(); }
  setScreen('home');
}

async function playLevel(id) {
  try {
    if (state.mission && state.mission.field) state.mission = null;
    await openMission(id);
  } catch (e) {
    toast('LEVEL ERROR', e.message, 'red');
  }
}

function updateTopbar() {
  const e = state.target || state.engine;
  const m = state.mission;
  const scr = state.screen;
  const back = $('#btn-back');
  back.hidden = scr === 'home';
  back.querySelector('span').textContent = BACK[scr] || 'HOME';
  $('#db-chip').hidden = scr !== 'bench';
  const crumb = $('#crumb');
  if (scr === 'level' && m && !m.field) {
    const w = worldById(worldOfMission(m.def));
    crumb.replaceChildren(h('span', { class: 'cr-world' }, `WORLD ${w.n} · ${w.name}`), h('i', {}, '›'), h('b', {}, `LEVEL ${levelNo(m.def.id)}`));
  } else crumb.replaceChildren(scr === 'home' ? '' : h('b', {}, { world: 'CAMPAIGN', skills: 'SKILL MAP', bench: 'WORKBENCH' }[scr] || ''));
  $('#star-n').textContent = totalStars(state.progress);
  $('#rank-n').textContent = rankOf(state.progress.xp).index + 1;
  $('#btn-sound').replaceChildren(icon(state.settings.sound ? 'sound' : 'mute'));
  $('#btn-sound').setAttribute('aria-pressed', String(!!state.settings.sound));
  $('#db-chip-name').textContent = e ? e.name : '—';
  $('#db-chip-kind').textContent = (e ? e.kind : 'sqlite').toUpperCase();
  const safe = $('#db-chip-safe');
  safe.hidden = !e || e.local;
  if (e && !e.local) { safe.textContent = e.safe ? 'SAFE' : 'WRITE'; safe.classList.toggle('off', !e.safe); }
  const r = rankOf(state.progress.xp);
  $('#rank-name').textContent = r.name;
  $('#rank-fill').style.width = `${Math.round(r.pct * 100)}%`;
  $('#rank-xp').textContent = `${state.progress.xp} XP`;
  const s = streak(state.progress);
  $('#streak-n').textContent = s;
  $('#streak').classList.toggle('zero', !s);
}

// ── Views ──
export function setView(v) {
  if (v === 'map') { setScreen('skills'); return; }
  if (v === state.view) return;
  state.view = v;
  $$('#view-switch [data-view]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.view === v)));
  for (const id of ['build', 'code']) $(`#view-${id}`).hidden = id !== v;
  if (v === 'code') setTimeout(focusEditor, 30);
  if (v === 'build') renderBuilder();
  updateRunHint();
  renderDock();
  renderCoach();
}

function updateRunHint() {
  const el = $('#run-hint');
  const m = state.mission;
  el.className = 'run-hint';
  const live = currentSql();
  $('#btn-run').classList.toggle('ready', !!(m && !m.verdict && live && stripComments(live).trim()));
  if (m && m.verdict) {
    el.textContent = m.verdict.ok ? '✓ MATCHES THE TARGET' : `✗ ${m.verdict.reason}`;
    el.classList.add(m.verdict.ok ? 'ok' : 'bad');
    return;
  }
  const sql = currentSql();
  const e = state.target;
  el.textContent = sql ? `${splitStatements(sql).length} statement(s) on ${e ? e.name : '—'}${e && !e.local && e.safe ? ' · read-only' : ''}` : state.view === 'build' ? 'Drop blocks on the board to build a query' : 'Type SQL, then Ctrl+Enter';
}

// ── Running ──
function setBusy(on) {
  $('#busy').hidden = !on;
  $('#btn-run').disabled = on;
}

async function run() {
  if (state.running) return;
  if (state.screen !== 'level' && state.screen !== 'bench') return;
  const sql = currentSql();
  if (!sql || !stripComments(sql).trim()) { sfx('nostar'); toast('NOTHING TO RUN', state.view === 'build' ? 'Put some blocks on the board first.' : 'The editor is empty.', 'amber'); return; }
  const e = state.target;
  if (!e) return;
  if (!e.local && !e.safe) {
    const writes = splitStatements(sql).map(firstKeyword).filter(k => !['SELECT', 'WITH', 'SHOW', 'EXPLAIN', 'DESCRIBE', 'VALUES'].includes(k));
    if (writes.length && !confirmWrite(writes)) return;
  }
  state.running = true;
  sfx('run');
  setBusy(true);
  renderDock();
  renderCoach();
  let res;
  try {
    await prepareRun();
    res = await e.run(sql);
  } catch (err) {
    res = { results: [], error: err.message, ms: 0 };
  }
  res.engine = e.kind;
  state.running = false;
  setBusy(false);
  recordRun(state.progress, !res.error);
  saveProgress();
  const set = lastResultSet(res);
  state.history.unshift({ sql, error: res.error, rows: set ? set.total ?? set.rows.length : null, ms: res.ms || 0 });
  state.history = state.history.slice(0, 60);
  state.result = res;
  resetSetPick();
  setPlan(null);
  setPipeline(null);
  if (state.mission) {
    const v = await checkRun(sql, res);
    state.mission.verdictSql = sql;
    if (v && !v.ok) { sfx(res.error ? 'error' : 'fail'); shake(document.querySelector(state.view === 'code' ? '#view-code' : '.rail-scroll')); }
    else if (v && v.ok && state.mission.field) sfx('ok');
  } else if (res.error) sfx('error');
  else sfx('drop');
  if (!state.mission && splitStatements(sql).some(s => /^(CREATE|DROP|ALTER)$/.test(firstKeyword(s)) || /^(INSERT|UPDATE|DELETE)$/.test(firstKeyword(s)))) {
    await refreshSchema();
    clearSuggestions();
  }
  if (currentTab() === 'target' || currentTab() === 'history') showTab('result');
  renderDock();
  renderBrief();
  renderGoal();
  updateRunHint();
  updateTopbar();
  if (currentTab() === 'pipeline') computePipeline();
}

let writeArmed = 0;
function confirmWrite(writes) {
  if (Date.now() - writeArmed < 6000) { writeArmed = 0; return true; }
  writeArmed = Date.now();
  toast('WRITE TO A LIVE DATABASE?', `${[...new Set(writes)].join(', ')} will change ${state.target.name}. Press RUN again within 6 s to go ahead.`, 'red', null, 6000);
  return false;
}

async function refreshSchema() {
  const e = state.target;
  if (!e) return;
  try { state.schema = normalizeSchema(await e.schema()); } catch (err) { toast('SCHEMA', err.message, 'red'); }
  renderSidebar();
  renderBuilder();
}

async function computePipeline() {
  const e = state.target;
  if (!e || state.view !== 'build') return;
  const stages = pipeline(state.query, e.dialect);
  if (!stages.length) return;
  const key = JSON.stringify(stages.map(s => s.sql));
  const counts = [];
  for (const s of stages) {
    if (s.same) { counts.push(null); continue; }
    try {
      const r = await e.run(s.sql, { noSnapshot: true, max: 1 });
      const set = lastResultSet(r);
      counts.push(r.error || !set ? '—' : Number(set.rows[0][0]));
    } catch { counts.push('—'); }
  }
  setPipeline({ key, counts });
}

async function computePlan() {
  const e = state.target;
  const sql = splitStatements(currentSql()).filter(s => ['SELECT', 'WITH'].includes(firstKeyword(s))).pop();
  if (!e || !sql) { setPlan({ error: 'Plans are shown for SELECT queries.' }); return; }
  const q = e.kind === 'sqlite' ? `EXPLAIN QUERY PLAN ${sql}` : `EXPLAIN ${sql}`;
  const r = await e.run(q, { noSnapshot: true, max: 500 });
  const set = lastResultSet(r);
  if (r.error || !set) { setPlan({ error: r.error || 'No plan.' }); return; }
  setPlan(e.kind === 'sqlite' ? { kind: 'sqlite', rows: set.rows, sql } : { kind: e.kind, set, sql });
}

// ── Missions ──

function afterMissionOpen({ draft, codeFirst, starter }) {
  const m = state.mission;
  state.undo = [];
  state.redo = [];
  if (draft) {
    state.query = draft.query || newQuery();
    setCode(draft.code || starter || '');
    setView(draft.view === 'map' ? 'build' : draft.view || 'build');
  } else {
    state.query = newQuery();
    setCode(starter || '');
    setView(codeFirst ? 'code' : 'build');
  }
  state.activeSlot = null;
  state.result = null;
  if (m && !m.field) {
    setKit(kitFor(m.def));
    setHintBlocks(m.hints >= 2 ? hintBlocksFor(m.def) : []);
    setScreen('level');
    renderGoal();
    showTab('result');
    sfx('open');
  } else {
    setKit(null);
    setHintBlocks([]);
    renderBrief();
    renderBuilder();
    renderSidebar();
    showTab('target');
  }
  updateTopbar();
  updateRunHint();
  if (codexOpen() && m && !m.field) openCodex(m.def.c[0]);
}

function briefAction(act) {
  const m = state.mission;
  if (!m) return;
  if (act === 'hint') { revealHint(); setHintBlocks(m.hints >= 2 ? hintBlocksFor(m.def) : []); renderBrief(); renderGoal(); }
  if (act === 'codex') openCodex(m.def.c[0]);
  if (act === 'reset') {
    pushUndo();
    state.query = newQuery();
    setCode(m.def.starter || '');
    if (!m.field) delete state.progress.drafts[m.def.id];
    m.verdict = null;
    state.result = null;
    renderBuilder(); renderBrief(); renderGoal(); renderDock(); updateRunHint();
  }
  if (act === 'next') { const n = nextMission(state.progress, m.def.id); if (n) playLevel(n.id); }
  if (act === 'close') { if (m.field) { state.mission = null; renderBrief(); updateRunHint(); } else leaveMission(); }
  if (act === 'show-ref') { m.reveal = !m.reveal; renderBrief(); }
}

// ── Drag and drop rules ──
function payload(el) {
  const d = el.dataset.drag;
  if (d === 'clause') return { kind: 'clause', type: el.dataset.type, move: false };
  if (d === 'clause-move') return { kind: 'clause', id: el.dataset.id, move: true };
  if (d === 'pal') return { kind: 'token', spec: JSON.parse(el.dataset.spec), move: false };
  if (d === 'tbl') return { kind: 'token', spec: { k: 'tbl', v: el.dataset.table }, move: false };
  if (d === 'col') return { kind: 'token', spec: { k: 'col', t: el.dataset.table, v: el.dataset.col }, move: false };
  if (d === 'tok') { const loc = locate(state.query, el.dataset.id); return loc && loc.token ? { kind: 'token', id: el.dataset.id, spec: { k: loc.token.k }, move: true, el } : null; }
  if (d === 'order') return { kind: 'order', idx: Number(el.dataset.idx), el };
  return null;
}

function accept(p, zone) {
  const z = zone.dataset.drop;
  if (p.kind === 'order') return z === 'list' && zone.contains(p.el);
  if (z === 'editor') return state.view === 'code' && !p.move && (p.kind === 'clause' || p.kind === 'token');
  if (state.view !== 'build' && z !== 'trash' && z !== 'list') {
    if (!$('#view-build').contains(zone)) return false;
  }
  if (z === 'trash') return !!p.move;
  if (z === 'rail') {
    const q = queryById(zone.dataset.q);
    if (!q) return false;
    if (p.kind === 'clause') return !p.move && canAdd(q, p.type.split(':')[0]);
    if (p.kind === 'token' && !q.clauses.length) return ['tbl', 'col', 'fn', 'star'].includes(p.spec.k) && !(p.move && p.el && p.el.contains(zone));
    return false;
  }
  if (z === 'slot') {
    if (p.kind !== 'token') return false;
    if (p.move && p.el && p.el.contains(zone)) return false;
    return acceptsToken(zone.dataset.kind, p.spec.k, zone.dataset.sid);
  }
  return false;
}

function drop(p, zone, index) {
  const z = zone.dataset.drop;
  if (p.kind === 'order') { reorderDrill(zone, p.idx, index); return; }
  if (z === 'editor') { insertAtCaret(snippet(p)); return; }
  if (z === 'trash') { removeDragged(p); return; }
  if (z === 'rail') {
    if (p.kind === 'clause') addClauseToRail(p.type, zone.dataset.q);
    else dropOnEmptyRail(zone.dataset.q, p);
    return;
  }
  if (z === 'slot') insertToken(zone.dataset.sid, index ?? Infinity, p);
}

function snippet(p) {
  if (p.kind === 'clause') {
    const [base, v] = p.type.split(':');
    const label = v ? `${v} JOIN` : CLAUSES[base].label;
    return { SELECT: 'SELECT ', FROM: 'FROM ', JOIN: `${label} `, WHERE: 'WHERE ', GROUPBY: 'GROUP BY ', HAVING: 'HAVING ', ORDERBY: 'ORDER BY ', LIMIT: 'LIMIT 10',
      WITH: 'WITH name AS (\n  \n)\n', UNION: '\nUNION\n', INSERT: 'INSERT INTO ', VALUES: 'VALUES ()', UPDATE: 'UPDATE ', SET: 'SET ', DELETE: 'DELETE FROM ', CREATE: 'CREATE TABLE name (\n  id INTEGER PRIMARY KEY\n);' }[base] || label + ' ';
  }
  const s = p.spec;
  const d = state.target ? state.target.dialect : 'sqlite';
  if (s.k === 'tbl') return qname(s.v, d) + ' ';
  if (s.k === 'col') return qi(s.v, d);
  if (s.k === 'fn') return s.star ? `${s.v}(*)` : `${s.v}(`;
  if (s.k === 'lit') return "''";
  if (s.k === 'grp') return '()';
  if (s.k === 'sub') return '(SELECT  FROM )';
  if (s.k === 'star') return '*';
  if (s.k === 'raw') return '';
  return ` ${s.v} `;
}

function hover(p, zone) {
  if (p.kind === 'clause' && !p.move && zone.dataset.drop === 'rail') previewClause(zone.dataset.q, p.type);
  else clearPreview();
}
function dragStart(p) { sfx('pick'); stopDemo(); if (p.move && p.kind !== 'order') $('.palette').classList.add('trash-on'); }
function dragEnd(p, zone) {
  clearPreview();
  const pal = $('.palette');
  if (pal) pal.classList.remove('trash-on');
  sfx(!zone ? 'back' : zone.dataset.drop === 'trash' ? 'remove' : 'drop');
  setTimeout(renderCoach, 30);
}

// ── Wiring ──
function wire() {
  $('#view-switch').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
  $('#btn-run').addEventListener('click', run);
  $('#btn-stop').addEventListener('click', () => { stopEngine(); toast('STOPPED', 'The running query was cancelled.', 'amber'); });
  $('#btn-undo').addEventListener('click', doUndo);
  $('#btn-redo').addEventListener('click', doRedo);
  $('#btn-clear').addEventListener('click', () => {
    if (state.view === 'code') { setCode(''); focusEditor(); return; }
    if (!state.query.clauses.length) return;
    pushUndo(); state.query = newQuery(); state.activeSlot = null; commit();
    toast('RAIL CLEARED', 'Ctrl+Z brings the blocks back.', '');
  });
  $('#db-chip').addEventListener('click', () => openDbPicker());
  $('#rank-chip').addEventListener('click', () => { sfx('click'); setScreen('skills'); });
  $('#brand').addEventListener('click', async () => { if (state.screen === 'home') return; sfx('back'); if (state.screen === 'level') await leaveMission(); setScreen('home'); });
  $('#btn-back').addEventListener('click', goBack);
  $('#btn-sound').addEventListener('click', () => { state.settings.sound = !state.settings.sound; setSound(state.settings.sound); saveSettings(); updateTopbar(); sfx('click'); });
  $('#btn-codex').addEventListener('click', () => (codexOpen() ? closeCodex() : openCodex(state.mission && !state.mission.field ? state.mission.def.c[0] : null)));
  $('#btn-settings').addEventListener('click', openSettings);
  $('#brief').addEventListener('click', e => { const b = e.target.closest('[data-bact]'); if (b) briefAction(b.dataset.bact); });
  on('brief-action', a => briefAction(a));
  on('show-target', () => showTab('target'));
  on('play-level', id => playLevel(id));
  on('replay-level', id => { delete state.progress.drafts[id]; if (state.mission && state.mission.def.id === id) state.mission = null; playLevel(id); });
  on('to-world', async id => { if (state.mission && !state.mission.field) await leaveMission(); setScreen('world'); showWorld(id ? worldOfMission(missionById(id)) : null, id); });
  on('level-clear', data => { renderGoal(); updateTopbar(); showClear({ ...data, medals: medalQueue.splice(0) }); });
  on('home-go', async go => {
    if (go === 'continue') { const n = nextMission(state.progress); if (n) playLevel(n.id); }
    if (go === 'world') { setScreen('world'); showWorld(); }
    if (go === 'drill') emit('start-drill');
    if (go === 'skills') setScreen('skills');
    if (go === 'codex') openCodex(null);
    if (go === 'bench') setScreen('bench');
    if (go === 'field') {
      setScreen('bench');
      showPane('field');
      if (!state.fieldOps || state.fieldOps.db !== keyOf(state.engine)) emit('side-act', { act: 'gen-field' });
    }
  });

  const staleVerdict = () => {
    const m = state.mission;
    if (m && m.verdict && m.verdictSql !== currentSql()) { m.verdict = null; renderBrief(); renderDock(); }
    updateRunHint();
    renderCoach();
  };
  on('query', () => { staleVerdict(); if (currentTab() === 'pipeline') computePipeline(); });
  on('code', staleVerdict);
  on('dialect', () => updateRunHint());
  on('settings', () => updateTopbar());
  on('to-code', sql => { setCode(sql); setView('code'); });
  on('code-to-blocks', () => setView('build'));
  on('codex', id => openCodex(id));
  on('need-pipeline', () => computePipeline());
  on('need-plan', () => computePlan());
  on('load-history', item => { if (item) { setCode(item.sql); setView('code'); } });
  on('open-mission', id => playLevel(id));
  on('open-field', id => openField(id).catch(e => toast('OP ERROR', e.message, 'red')));
  on('mission-open', afterMissionOpen);
  on('mission-close', () => {
    state.query = newQuery(); setCode(''); setKit(null); setHintBlocks([]); state.undo = []; state.redo = [];
    stopDemo();
    renderBrief(); renderBuilder(); renderSidebar(); renderDock(); updateTopbar(); updateRunHint();
  });
  on('mission-hint', () => { renderBrief(); renderGoal(); });
  on('open-map', () => setScreen('skills'));
  on('start-drill', () => startDrill().catch(e => toast('DRILL ERROR', e.message, 'red')));
  on('quick-table', t => { setView('build'); startWithTable(t); });
  on('progress', () => {
    const won = checkMedals(state.progress);
    if (won.length) {
      persistProgress();
      medalQueue.push(...won);
      setTimeout(flushMedals, 1500);
    }
    updateTopbar();
    if (state.screen === 'bench') renderSidebar();
    if (state.screen === 'skills') renderSkills();
    if (state.screen === 'home') renderHome($('#home'));
    if (state.screen === 'world') renderWorld();
    renderCodex();
  });
  on('try-example', async sql => {
    if (state.mission) await leaveMission();
    if (!state.engine || state.engine.dataset !== 'market') await useBuiltin('market');
    setScreen('bench');
    setCode(sql); setView('code'); run();
  });
  on('engine', async e => {
    if (!state.mission || state.mission.field) {
      if (state.mission && state.mission.field) { state.mission = null; renderBrief(); }
      state.target = e;
      state.schema = normalizeSchema(await e.schema());
      state.result = null;
      state.fieldOps = null;
      clearSuggestions();
      if (e.local && e.source === 'builtin') { state.settings.lastDb = e.dataset; saveSettings(); }
    }
    renderSidebar(); renderBuilder(); renderDock(); updateTopbar(); updateRunHint();
  });
  on('side-act', async ({ act }) => {
    try {
      if (act === 'switch-db') openDbPicker();
      if (act === 'leave-mission') await leaveMission();
      if (act === 'reset-db' && state.engine.dataset) { await useBuiltin(state.engine.dataset); }
      if (act === 'export-db') {
        const bytes = await state.engine.export();
        const name = (state.engine.name || 'database').toLowerCase().replace(/[^a-z0-9_-]+/g, '_') + '.sqlite';
        const path = await window.ql.save({ name, bytes });
        if (path) toast('SAVED', path, 'green');
      }
      if (act === 'import-csv') await importCsv(false);
      if (act === 'toggle-safe') { state.engine.safe = !state.engine.safe; toast(state.engine.safe ? 'SAFE MODE ON' : 'WRITES ALLOWED', state.engine.safe ? 'Read-only again.' : 'Statements can now change real data. RUN asks twice before each write.', state.engine.safe ? 'green' : 'red'); renderSidebar(); updateTopbar(); }
      if (act === 'refresh-schema') await refreshSchema();
      if (act === 'gen-field') {
        toast('SCANNING', `Reading tables of ${state.engine.name}…`, '');
        if (state.mission && !state.mission.field) await leaveMission();
        await buildFieldOps();
        showPane('field');
        toast('FIELD OPS READY', `${state.fieldOps.list.length} ops built from your data.`, 'violet');
      }
    } catch (e) { toast('ERROR', e.message, 'red'); }
  });

  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', () => { saveDraft(); });
}

function doUndo() { if (state.view === 'build' && undo()) { commit(); } }
function doRedo() { if (state.view === 'build' && redo()) { commit(); } }

function onKey(e) {
  const typing = e.target.closest('input, textarea, select, [contenteditable]');
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!modalOpen()) run(); return; }
  if (modalOpen()) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); $('#db-chip').click(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); return; }
  if (typing) return;
  const work = state.screen === 'level' || state.screen === 'bench';
  if (work && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
  if (work && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && codexOpen()) { closeCodex(); return; }
  if (e.key === 'Escape' && (state.screen === 'world' || state.screen === 'skills')) { goBack(); return; }
  if (e.key.toLowerCase() === 'k') { codexOpen() ? closeCodex() : openCodex(state.mission && !state.mission.field ? state.mission.def.c[0] : null); return; }
  if (e.key.toLowerCase() === 'm') { setScreen('skills'); return; }
  if (!work) return;
  if (e.key === '1') setView('build');
  else if (e.key === '2') setView('code');
  else if (e.key === '/' && state.view === 'build') { const i = $('.palette:not(.kit-mode) input'); if (i) { e.preventDefault(); i.focus(); } }
  else if (e.key.toLowerCase() === 'h' && state.mission && !state.mission.field) { sfx('hint'); briefAction('hint'); }
}

boot();
export { CLAUSES, CLAUSE_CONCEPT, closeModal, dialect, h, keyOf, currentPane };
