// Campaign order: nine worlds (skill sectors, easiest first) and their levels, numbered 1…N across the whole campaign.
import { MISSIONS } from './missions.js';
import { conceptById } from './concepts.js';

export const WORLDS = [
  { id: 'retrieve', name: 'RETRIEVE', tag: 'Pull rows and columns out of a table', icon: 'grid' },
  { id: 'filter', name: 'FILTER', tag: 'Keep only the rows you want', icon: 'funnel' },
  { id: 'shape', name: 'SHAPE', tag: 'Compute, label and clean values', icon: 'wand' },
  { id: 'aggregate', name: 'AGGREGATE', tag: 'Count, sum and group rows', icon: 'sigma' },
  { id: 'combine', name: 'COMBINE', tag: 'Join tables together', icon: 'link' },
  { id: 'write', name: 'WRITE', tag: 'Insert, update and delete rows', icon: 'pen' },
  { id: 'nest', name: 'NEST', tag: 'Queries inside queries', icon: 'nest' },
  { id: 'define', name: 'DEFINE', tag: 'Create tables, keys, indexes and views', icon: 'cube' },
  { id: 'analyze', name: 'ANALYZE', tag: 'Rank and compare rows with window functions', icon: 'chart' },
].map((w, i) => ({ ...w, n: i + 1 }));

export const worldOfMission = m => conceptById(m.c[0]).sector;
export const worldById = id => WORLDS.find(w => w.id === id);
export const levelsOf = wid => CAMPAIGN.filter(m => worldOfMission(m) === wid);

export const CAMPAIGN = WORLDS.flatMap(w => MISSIONS.filter(m => worldOfMission(m) === w.id));
const LEVEL = new Map(CAMPAIGN.map((m, i) => [m.id, i + 1]));
export const levelNo = id => LEVEL.get(id) || 0;
