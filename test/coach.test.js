import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadDd } from './helpers.js';
import { analyze } from '../server/postgame/analyze.js';
import { fromLcu } from '../server/postgame/normalize.js';
import { habits } from '../server/coach/habits.js';
import { EXERCISES, nextStep, targetText, track } from '../server/coach/training.js';
import { ERRORS } from '../server/coach/taxonomy.js';
import { ENGINE } from '../server/coach/report.js';
import { Store } from '../server/store.js';
import { generateGame, toLcuGame, toLcuTimeline } from '../tools/generate.js';

const dd = loadDd(); const ME = { puuid: 'demo-moi' };
const load = (seed, o, rich = true) => { const G = generateGame(seed, o); return analyze(fromLcu(toLcuGame(G, seed, 1e12 - seed * 1e7), toLcuTimeline(G, rich), ME, dd), dd); };

/** Dix joueurs immobiles à des positions connues : chaque situation est écrite à la main. Je suis le n° 3, au milieu, côté bleu. */
const scene = (events, tweak) => {
  const roles = ['top', 'jungle', 'middle', 'bottom', 'utility']; const ch = [86, 64, 103, 222, 412, 122, 254, 134, 51, 89];
  const parts = [100, 200].flatMap((team, t) => roles.map((role, i) => ({ id: t * 5 + i + 1, team, role, champ: dd.champRef(ch[t * 5 + i]), win: team === 100, k: 0, d: 0, a: 0, cs: 150, gold: 8000, level: 11, dmg: 5000, phys: 2500, magic: 2500, vision: 20, items: [], spells: [], control: 0 })));
  const pos = { 1: [2000, 12000], 2: [4000, 8000], 3: [7000, 7000], 4: [12000, 2000], 5: [12000, 2200], 6: [2800, 12800], 7: [11000, 7000], 8: [7800, 7800], 9: [12800, 2800], 10: [12800, 3000] };
  const M = { id: 'x', source: 'client', date: 0, duration: 1200, mode: 'CLASSIC', map: 11, me: 3, win: true, parts, hasPositions: true, goldIsEstimate: false, events };
  tweak?.(pos, M, parts);
  M.frames = Array.from({ length: 21 }, (_, m) => ({ t: m * 60, p: Object.fromEntries(parts.map((p) => [p.id, { gold: 500 + m * 380, cur: p.id === 3 && m >= 9 && M.rich ? 1600 : 200, level: 1 + Math.floor(m / 2), cs: Math.round(m * 7.5), jcs: 0, x: pos[p.id][0], y: pos[p.id][1] }])) }));
  parts[2].d = events.filter((e) => e.type === 'kill' && e.victim === 3).length;
  return analyze(M, dd).coach;
};
const kill = (t, killer, victim, assists, x, y) => ({ t, type: 'kill', killer, victim, assists, team: killer <= 5 ? 100 : 200, x, y });

test('mort : sur-extension, seul côté adverse', () => {
  const d = scene([kill(760, 7, 3, [8], 11000, 9800)], (p) => { p[3] = [10900, 9700]; }).deaths[0];
  assert.equal(d.cat, 'overextend'); assert.equal(d.avoidable, true); assert.equal(d.allies, 0); assert.match(d.zone, /adverse/); assert.notEqual(d.confidence, 'faible');
});
test('mort : gank subi près de sa tour', () => {
  const d = scene([kill(500, 7, 3, [8], 5600, 5600)], (p) => { p[3] = [5600, 5600]; p[2] = [2000, 9000]; }).deaths[0];
  assert.equal(d.cat, 'ambush'); assert.match(d.cause, /jungler/);
});
test('mort : objectif perdu pendant la réapparition', () => {
  const c = scene([kill(570, 7, 3, [8, 9], 10500, 9500), { t: 590, type: 'dragon', team: 200, killer: 7, assists: [], sub: 'Fire' }]);
  assert.equal(c.deaths[0].cat, 'beforeObj'); assert.equal(c.objectives[0].verdict, 'Mort avant l\'objectif'); assert.ok(c.findings.some((f) => f.key === 'beforeObj'));
});
test('mort : sacrifice possible, jamais compté comme une erreur', () => {
  const c = scene([kill(700, 7, 3, [8], 11000, 9800), { t: 712, type: 'tower', team: 100, killer: 1, assists: [], lane: 'top' }], (p) => { p[3] = [10900, 9700]; });
  assert.equal(c.deaths[0].cat, 'sacrifice'); assert.equal(c.deaths[0].avoidable, null); assert.equal(c.metrics.avoidable, 0);
});
test('mort : un duel sans autre élément n\'est pas jugé', () => {
  const d = scene([kill(500, 8, 3, [], 7400, 7400)]).deaths[0];
  assert.equal(d.cat, 'unclear'); assert.equal(d.avoidable, null); assert.match(d.better, /replay/);
});
test('sans positions : aucune conclusion spatiale', () => {
  const c = scene([kill(760, 7, 3, [8], undefined, undefined)], (p, M) => { M.hasPositions = false; });
  assert.equal(c.deaths[0].allies, null); assert.equal(c.deaths[0].zone, null); assert.equal(c.deaths[0].avoidable, null); assert.equal(c.metrics.overextend, null); assert.equal(c.sources[1].ok, false);
});
test('objectifs : rotation tardive, rappel mal placé, échange', () => {
  const dr = { t: 640, type: 'dragon', team: 200, killer: 7, assists: [], sub: 'Fire' }; const far = (p) => { p[3] = [2000, 12500]; };
  assert.equal(scene([dr], far).objectives[0].verdict, 'Rotation tardive');
  const r = scene([{ t: 615, type: 'buy', who: 3, item: 6655 }, dr], far); assert.equal(r.objectives[0].verdict, 'Rappel mal placé'); assert.equal(r.metrics.recall, 1);
  const x = scene([dr, { t: 660, type: 'tower', team: 100, killer: 1, assists: [], lane: 'top' }], far); assert.equal(x.objectives[0].verdict, 'Échangé'); assert.equal(x.objectives[0].good, true); assert.equal(x.metrics.absent, 0);
});
test('or en poche : signalé seulement si l\'or est connu', () => {
  const e = [kill(760, 7, 3, [8], 11000, 9800)]; const move = (p, M) => { p[3] = [10900, 9700]; M.rich = true; };
  assert.equal(scene(e, move).deaths[0].gold, 1600);
});

test('80 parties : aucun résultat invalide, avec ou sans données enrichies', () => {
  const cats = {};
  for (let s = 0; s < 40; s++) for (const rich of [true, false]) {
    const a = load(s, { meRole: ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'][s % 5] }, rich); const c = a.coach;
    assert.equal(/NaN|undefined|Infinity/.test(JSON.stringify(a)), false); assert.equal(c.engine, ENGINE);
    if (!rich) { assert.equal(c.metrics.recall, null); assert.equal(c.findings.some((f) => ['recall', 'slowitem'].includes(f.key)), false); assert.ok(c.deaths.every((d) => d.wards === null)); }
    if (c.index !== null) assert.ok(c.judged.length >= 5 && c.index >= 0 && c.index <= 100);
    for (const d of c.deaths) { cats[d.cat] = (cats[d.cat] || 0) + 1; assert.ok(d.cause && d.better && d.confidence); if (d.avoidable) assert.ok(d.conf >= 0.45); }
    for (const f of c.findings) assert.ok(ERRORS[f.key] && f.drill && f.evidence && f.cost > 0);
  }
  assert.ok(Object.keys(cats).length >= 5, JSON.stringify(cats));
});

test('habitudes : tendance seulement avec assez de parties', () => {
  const g = (keys, i) => ({ id: String(i), date: 1e12 - i, win: true, me: { champ: { key: 1 } }, findings: keys.map((key) => ({ key, count: 1, cost: 600, conf: 0.7, evidence: 'x' })), minor: [], metrics: { cs: 7, judged: 8, good: 4, index: 50 } });
  const few = habits(Array.from({ length: 7 }, (_, i) => g(['farm'], i)), 10); assert.equal(few.habits[0].trend, null); assert.equal(few.metrics[3].prev, null);
  const l = habits([...Array.from({ length: 10 }, (_, i) => g(i < 2 ? ['overextend', 'farm'] : ['farm'], i)), ...Array.from({ length: 10 }, (_, i) => g(['overextend', 'farm', 'windows'], 10 + i))], 10);
  assert.equal(l.habits.find((h) => h.key === 'overextend').trend, 'baisse'); assert.equal(l.habits.find((h) => h.key === 'farm').trend, 'stable'); assert.equal(l.solved[0].key, 'windows');
  assert.deepEqual(l.priorities.map((p) => p.key), ['farm']); assert.equal(l.metrics[0].now, 50);
});

test('entraînement : cible personnelle, réussite 4 sur 5, palier suivant', () => {
  const games = (v) => v.map((x, i) => ({ id: String(i), date: i, me: { champ: {} }, metrics: { cs: x, overextend: x } }));
  const row = { id: 1, key: 'farm', level: 1, baseline: 6, target: EXERCISES.farm.target(6, 1) }; assert.equal(row.target, 6.4);
  assert.equal(track(row, games([6.5, 6])).state, 'en cours'); assert.equal(track(row, games([6.5, 6.6, 6, 7, 6.4])).state, 'réussi'); assert.equal(track(row, games([6, 6])).state, 'échoué');
  assert.deepEqual(nextStep(track(row, games([7, 7, 7, 7]))), { level: 2, target: 6.8 });
  const o = { id: 2, key: 'overextend', level: 1, baseline: 1.4, target: EXERCISES.overextend.target(1.4, 1) }; assert.equal(o.target, 1); assert.equal(nextStep(track(o, games([0, 1, 0, 1]))).target, 0);
  assert.equal(nextStep({ ...track({ ...o, target: 0 }, games([0, 0, 0, 0])) }), null, 'objectif atteint : exercice terminé');
  for (const k of Object.keys(ERRORS)) { assert.ok(EXERCISES[k], k); assert.ok(targetText(EXERCISES[k], 0)); }
});

test('base : enregistrement, relecture, comptes et versions séparés', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftwise-')); let s = new Store(dir);
  for (let i = 0; i < 6; i++) s.save(load(i, { meRole: 'MIDDLE' }), { account: i < 4 ? 'a' : 'b', queueId: 420, engine: ENGINE });
  s.close(); s = new Store(dir);
  assert.equal(s.count('a'), 4); assert.equal(s.games('b').length, 2); assert.equal(s.has('0', ENGINE), true); assert.equal(s.has('0', ENGINE + 1), false, 'nouvelle version du moteur : à recalculer');
  assert.ok(s.games('a')[0].date > s.games('a')[1].date); assert.equal(s.games('a', { queueId: 440 }).length, 0);
  const id = s.addExercise('a', { key: 'farm', level: 1, baseline: 6, target: 6.4, started: 1 }); s.endExercise(id, 'réussi'); assert.equal(s.exercises('a')[0].state, 'réussi'); assert.equal(s.exercises('b').length, 0); s.close();
});

import { liveChoices } from '../server/engine/choices.js';
import { liveWarnings } from '../server/engine/warnings.js';
import { buildLive } from '../server/engine/liveModel.js';
import { toLive } from '../tools/generate.js';
test('direct : chaque conseil propose plusieurs plans expliqués, les avertissements restent des faits', () => {
  const ids = new Set(); let n = 0;
  for (let s = 1; s <= 15; s++) { const G = generateGame(s, { minutes: 33 }); for (let t = 60; t < G.duration; t += 10) { const m = buildLive(toLive(G, t, 'CLASSIC'), dd); for (const c of liveChoices(m)) { n++; assert.ok(c.options.length >= 2 && c.why && c.options.every((o) => o.how)); } const w = liveWarnings(m); assert.ok(w.length <= 2); w.forEach((x) => { ids.add(x.id); assert.equal(/gank|position|undefined|NaN/i.test(x.text), false); }); } }
  assert.ok(n > 200); assert.ok(ids.size >= 4, [...ids].join());
});
