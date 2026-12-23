import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../src/shared/missions.js';
import { CAMPAIGN, WORLDS, levelNo, levelsOf, worldOfMission } from '../src/shared/campaign.js';
import { kitFor, clausesIn, checkMedals, MEDALS, levelState, worldStats, totalStars, MAX_STARS, CLAUSE_ORDER } from '../src/shared/game.js';
import { emptyProgress, recordMission, recordRun, nextMission, starsFor, starsOf } from '../src/shared/progress.js';
import { CLAUSES } from '../src/shared/compile.js';

test('campaign holds every mission once, numbered 1..N, worlds in order', () => {
  assert.equal(CAMPAIGN.length, MISSIONS.length);
  assert.equal(new Set(CAMPAIGN.map(m => m.id)).size, MISSIONS.length);
  CAMPAIGN.forEach((m, i) => assert.equal(levelNo(m.id), i + 1));
  const worldIdx = CAMPAIGN.map(m => WORLDS.findIndex(w => w.id === worldOfMission(m)));
  assert.deepEqual(worldIdx, [...worldIdx].sort((a, b) => a - b));
  for (const w of WORLDS) assert.ok(levelsOf(w.id).length > 0, w.id);
  assert.equal(CAMPAIGN[0].id, 'm-select-1');
});

test('stars: hints cost a star, replays keep the best and pay for new stars', () => {
  assert.deepEqual([0, 1, 2, 3].map(starsFor), [3, 2, 1, 1]);
  const p = emptyProgress();
  const m = CAMPAIGN[0];
  const a = recordMission(p, m, { hints: 2, tries: 3 });
  assert.equal(a.first, true);
  assert.equal(a.stars, 1);
  assert.equal(starsOf(p, m.id), 1);
  const xp = p.xp;
  const b = recordMission(p, m, { hints: 0, tries: 1 });
  assert.equal(b.improved, true);
  assert.equal(b.xp, 10);
  assert.equal(p.xp, xp + 10);
  assert.equal(starsOf(p, m.id), 3);
  const c = recordMission(p, m, { hints: 1, tries: 1 });
  assert.equal(c.xp, 0);
  assert.equal(starsOf(p, m.id), 3);
  assert.equal(totalStars(p), 3);
  assert.equal(MAX_STARS, CAMPAIGN.length * 3);
  assert.equal(starsOf({ solved: { x: { hints: 1 } } }, 'x'), 2);
});

test('next level follows the campaign; level 1 is open, later worlds start locked', () => {
  const p = emptyProgress();
  assert.equal(nextMission(p).id, CAMPAIGN[0].id);
  assert.equal(levelState(p, CAMPAIGN[0]), 'open');
  assert.equal(levelState(p, levelsOf('analyze')[0]), 'locked');
  assert.equal(worldStats(p, 'retrieve').open, true);
  assert.equal(worldStats(p, 'analyze').open, false);
  recordMission(p, CAMPAIGN[0], { hints: 0, tries: 1 });
  assert.equal(levelState(p, CAMPAIGN[0]), 'done');
  assert.equal(nextMission(p, CAMPAIGN[0].id).id, CAMPAIGN[1].id);
});

test('medals are awarded once', () => {
  const p = emptyProgress();
  assert.deepEqual(checkMedals(p), []);
  recordRun(p, true);
  recordMission(p, CAMPAIGN[0], { hints: 0, tries: 1 });
  const won = checkMedals(p).map(m => m.id);
  assert.ok(won.includes('first-run') && won.includes('liftoff') && won.includes('sharp'), won.join());
  assert.deepEqual(checkMedals(p), []);
  assert.equal(new Set(MEDALS.map(m => m.id)).size, MEDALS.length);
});

test('every level kit holds real blocks, includes what the reference needs, and decoys only on SELECT builds', () => {
  const pieceKinds = new Set(['star', 'op', 'kw', 'fn', 'lit', 'grp', 'sub']);
  for (const m of CAMPAIGN) {
    const k = kitFor(m);
    for (const c of k.clauses) {
      assert.ok(CLAUSE_ORDER.includes(c), `${m.id}: ${c}`);
      assert.ok(CLAUSES[c.split(':')[0]], `${m.id}: ${c}`);
    }
    for (const n of k.needed) assert.ok(k.clauses.includes(n), `${m.id} misses ${n}`);
    for (const d of k.decoys) assert.ok(!k.needed.includes(d), `${m.id}: decoy ${d} is needed`);
    if (m.type !== 'build' || !k.needed.includes('SELECT')) assert.equal(k.decoys.length, 0, m.id);
    for (const p of k.pieces) assert.ok(pieceKinds.has(p.spec.k), `${m.id}: ${p.label}`);
  }
  assert.deepEqual(kitFor(CAMPAIGN[0]).clauses, ['SELECT', 'FROM']);
  assert.ok(kitFor(CAMPAIGN[0]).words.includes('products'));
  assert.deepEqual(clausesIn("SELECT a FROM t LEFT JOIN u ON u.id = t.id WHERE x = 'GROUP BY'"), ['SELECT', 'FROM', 'JOIN:LEFT', 'WHERE']);
  const w = kitFor(MISSIONS.find(m => m.id === 'm-where-1'));
  assert.ok(w.pieces.some(p => p.label === '>') && w.pieces.some(p => p.label === 'VALUE'));
});

test('missRows marks the rows that are not in the target', async () => {
  const { missRows } = await import('../src/shared/check.js');
  const want = { columns: ['a', 'b'], rows: [[1, 'x'], [2, 'y'], [2, 'y']] };
  assert.deepEqual([...missRows({ columns: ['a', 'b'], rows: [[2, 'y'], [3, 'z'], [2, 'y'], [2, 'y']] }, want)], [1, 3]);
  assert.deepEqual([...missRows({ columns: ['b', 'a'], rows: [['x', 1], ['q', 9]] }, want)], [1]);
  assert.deepEqual([...missRows({ columns: ['a', 'b'], rows: [[2, 'y'], [1, 'x'], [2, 'y']] }, want, { ordered: true })], [0, 1]);
  assert.equal(missRows({ columns: ['a'], rows: [[1]] }, want), null);
});
