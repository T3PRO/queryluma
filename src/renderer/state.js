// App state, events and persistence (progress and settings live in the profile folder).
import { emptyProgress, normalize } from '../shared/progress.js';
import { newQuery, cloneQuery } from '../shared/compile.js';

const listeners = new Map();
export const on = (evt, fn) => { (listeners.get(evt) || listeners.set(evt, []).get(evt)).push(fn); };
export const emit = (evt, data) => { for (const fn of listeners.get(evt) || []) { try { fn(data); } catch (e) { console.error(e); } } };

export const THEMES = [
  { id: 'arc', name: 'Arc Reactor', accent: '#38e6ff', bg: '#02060b', mode: 'dark' },
  { id: 'hotrod', name: 'Hot Rod', accent: '#ffb547', bg: '#0d0607', mode: 'dark' },
  { id: 'frost', name: 'Frost', accent: '#9fd2ff', bg: '#060a12', mode: 'dark' },
  { id: 'stealth', name: 'Stealth', accent: '#d7e0e8', bg: '#08090b', mode: 'dark' },
  { id: 'emerald', name: 'Emerald', accent: '#35f5a0', bg: '#04100a', mode: 'dark' },
  { id: 'nebula', name: 'Nebula', accent: '#c48bff', bg: '#0a0614', mode: 'dark' },
  { id: 'crimson', name: 'Crimson', accent: '#ff4d6a', bg: '#100406', mode: 'dark' },
  { id: 'white', name: 'White', accent: '#0a7bd6', bg: '#ffffff', mode: 'light' },
  { id: 'light', name: 'Light', accent: '#0b8ea3', bg: '#eef2f5', mode: 'light' },
  { id: 'silver', name: 'Silver', accent: '#2d5b85', bg: '#d9dee3', mode: 'light' },
  { id: 'paper', name: 'Paper', accent: '#a85d18', bg: '#f7f1e6', mode: 'light' },
];
export const DEFAULT_SETTINGS = { theme: 'arc', fx: 'full', size: 14, dialect: 'auto', boot: true, readout: false, dockH: 260, autoLink: true, sound: true, layout: 2 };

export const state = {
  engine: null,
  target: null,
  schema: { tables: [] },
  screen: 'home',
  view: 'build',
  query: newQuery(),
  code: '',
  undo: [],
  redo: [],
  mission: null,
  result: null,
  history: [],
  settings: { ...DEFAULT_SETTINGS },
  progress: emptyProgress(),
  activeSlot: null,
  fieldOps: null,
  running: false,
  savedConnections: [],
};

export async function loadProfile() {
  const [p, s, c] = await Promise.all([window.ql.read('progress'), window.ql.read('settings'), window.ql.read('connections')]);
  state.progress = normalize(p);
  state.settings = { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
  if (state.settings.layout !== 2) Object.assign(state.settings, { layout: 2, size: DEFAULT_SETTINGS.size, readout: DEFAULT_SETTINGS.readout, dockH: DEFAULT_SETTINGS.dockH });
  state.savedConnections = Array.isArray(c) ? c : [];
}

let saveTimer = null;
export function saveProgress() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => window.ql.write('progress', state.progress), 250);
  emit('progress');
}
export function persistProgress() { clearTimeout(saveTimer); saveTimer = setTimeout(() => window.ql.write('progress', state.progress), 250); }
export function saveSettings() { window.ql.write('settings', state.settings); }
export function saveConnections() { window.ql.write('connections', state.savedConnections); }

export function applySettings() {
  const s = state.settings;
  const t = THEMES.find(x => x.id === s.theme) || THEMES[0];
  const root = document.documentElement;
  root.dataset.theme = t.id;
  root.dataset.mode = t.mode;
  root.dataset.fx = s.fx;
  root.style.setProperty('--fs', `${s.size}px`);
  root.style.setProperty('--dock-h', `${s.dockH}px`);
}

export function pushUndo() {
  state.undo.push(JSON.stringify(state.query));
  if (state.undo.length > 120) state.undo.shift();
  state.redo = [];
}
export function undo() {
  if (!state.undo.length) return false;
  state.redo.push(JSON.stringify(state.query));
  state.query = JSON.parse(state.undo.pop());
  return true;
}
export function redo() {
  if (!state.redo.length) return false;
  state.undo.push(JSON.stringify(state.query));
  state.query = JSON.parse(state.redo.pop());
  return true;
}

export function normalizeSchema(schema) {
  const byName = new Map(schema.tables.map(t => [t.name, t]));
  for (const t of schema.tables) {
    t.pk = t.pk || (t.columns.find(c => c.pk) || {}).name || null;
    for (const fk of t.fks || []) if (!fk.to) fk.to = (byName.get(fk.table) || {}).pk || 'id';
  }
  return schema;
}

export const dialect = () => (state.settings.dialect === 'auto' ? (state.target ? state.target.dialect : 'sqlite') : state.settings.dialect);
export const snapshotQuery = () => cloneQuery(state.query);
