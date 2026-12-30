import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDd } from './helpers.js';
import { analyze } from '../server/postgame/analyze.js';
import { fromLcu } from '../server/postgame/normalize.js';
import { aimVerdict, analyzeRole, FIX, jobOf, JOBS, roleAdvice, roleTrend } from '../server/coach/role.js';
import { analyzeFights } from '../server/coach/fights.js';
import { buildContext } from '../server/coach/context.js';
import { personalize } from '../server/coach/style.js';
import { generateGame, toLcuGame, toLcuTimeline } from '../tools/generate.js';

const dd = loadDd(); const R = ['top', 'jungle', 'middle', 'bottom', 'utility']; const HOME = [[2600, 12300], [7000, 7000], [7400, 7400], [12300, 2600], [12000, 2400]];
/** Partie écrite à la main. Moi : `mine` (n° 1 à 5). Adversaires 6 à 10 ; leurs menaces sont le 8 (Yasuo) et le 9 (Jinx, sauf avis contraire). */
function scene({ me = 3, champs = {}, stats = {}, kills = [], by = false }) {
  const ch = { 1: 86, 2: 64, 3: 238, 4: 51, 5: 89, 6: 122, 7: 32, 8: 157, 9: 222, 10: 117, ...champs };
  const parts = [100, 200].flatMap((team, t) => R.map((role, i) => { const id = t * 5 + i + 1; return { id, team, role, champ: dd.champRef(ch[id]), win: team === 100, k: 0, d: 0, a: 0, cs: 150, gold: 10000, level: 14, items: [], spells: [], vision: 30, dmg: { 8: 30000, 9: 34000 }[id] || 12000, taken: 20000, mitigated: 10000, cc: 10, ...stats[id] }; }));
  const frames = Array.from({ length: 31 }, (_, m) => ({ t: m * 60, p: Object.fromEntries(parts.map((p) => [p.id, { x: HOME[(p.id - 1) % 5][0], y: HOME[(p.id - 1) % 5][1], cs: m * 5, jcs: 0, gold: 500 + m * 300, cur: 100, level: 1 + Math.floor(m / 2) }])) }));
  const events = kills.map(([t, killer, victim, assists = []]) => ({ t, type: 'kill', team: killer < 6 ? 100 : 200, killer, victim, assists, x: 9000, y: 6000, ...(by && { by: Object.fromEntries([killer, ...assists].map((i) => [i, 500])) }) }));
  const c = buildContext({ id: 'x', me, parts, frames, events, duration: 1800, mode: 'CLASSIC', map: 11, hasPositions: true, goldIsEstimate: false, win: true });
  const targets = [9, 8, 6, 7, 10].map((id) => ({ champ: dd.champRef(ch[id]), share: 0.3, tank: 0 })); return analyzeRole(c, analyzeFights(c, targets), targets, dd);
}
const of = (r, k) => r.checks.find((x) => x.key === k);

test('rôle : classe du champion, corrections à la main et objets', () => {
  const j = (key, role, items) => jobOf(dd.champ(key), role, items)?.key;
  assert.equal(j(32, 'jungle'), 'tank'); assert.equal(j(238, 'middle'), 'assassin'); assert.equal(j(157, 'middle'), 'duel'); assert.equal(j(412, 'utility'), 'engage'); assert.equal(j(16, 'utility'), 'protect'); assert.equal(j(222, 'bottom'), 'shoot'); assert.equal(j(86, 'top'), 'fighter');
  assert.equal(j(32, 'jungle', { hit: 3, def: 0, magic: 3 }), 'mage', 'Amumu en dégâts magiques n\'est pas jugé comme un tank'); assert.equal(j(32, 'jungle', { hit: 1, def: 3, magic: 1 }), 'tank'); assert.equal(j(86, 'top', { hit: 1, def: 3, magic: 0 }), 'tank'); assert.equal(jobOf(null), null);
});

test('assassin : ne tue que les cibles secondaires, puis va chercher les menaces', () => {
  const bad = scene({ kills: [[1000, 3, 6], [1100, 3, 7], [1200, 3, 10], [1300, 3, 6], [1000 + 5, 4, 9], [1105, 4, 8], [1205, 2, 9], [1305, 4, 8]], by: true });
  assert.equal(bad.job, 'assassin'); assert.equal(of(bad, 'targets').verdict, 'ko'); assert.deepEqual(bad.aim, { hit: 0, hitDied: 4, rest: 4, restDied: 4 }); assert.equal(bad.fix.key, 'targets'); assert.equal(bad.dealt.me, 0); assert.equal(bad.dealt.team, 1);
  const good = scene({ kills: [[1000, 3, 9], [1100, 3, 8], [1200, 3, 9], [1300, 3, 8], [1005, 4, 6], [1105, 4, 7], [1205, 2, 10], [1305, 4, 6]] }); assert.equal(of(good, 'targets').verdict, 'ok'); assert.equal(good.dealt, null, 'sans détail Riot : pas de part de dégâts inventée');
});

test('cibles : la phase de voie ne compte pas, et trop peu de morts ne juge rien', () => {
  const r = scene({ kills: [[300, 3, 6], [400, 3, 6], [500, 3, 6], [600, 3, 6], [1000, 4, 9]] }); assert.equal(r.aim.rest, 0); assert.equal(of(r, 'targets').verdict, null); assert.equal(aimVerdict({ hit: 0, hitDied: 3, rest: 9, restDied: 9 }), null);
});

test('mourir sans atteindre une menace : compté, sauf si le combat est gagné', () => {
  const fight = (t, extra) => [[t, 8, 3, [9]], [t + 3, 9, 2, [8]], [t + 6, 4, 6, [2]], ...extra]; // je meurs, 1 contre 2
  const r = scene({ kills: [900, 1100, 1300, 1500].flatMap((t) => fight(t, [])) }); assert.equal(of(r, 'trade').verdict, 'ko'); assert.equal(r.lost.length, 4);
  const w = scene({ kills: [900, 1100, 1300, 1500].flatMap((t) => fight(t, [[t + 8, 4, 7], [t + 10, 1, 10]])) }); assert.equal(of(w, 'trade').verdict, 'ok');
});

test('tank : part encaissée et contrôle ; en jungle, comparé au jungler adverse', () => {
  const top = (taken) => scene({ me: 1, champs: { 1: 54 }, stats: { 1: { taken, mitigated: taken, cc: 40 } } });
  assert.equal(of(top(40000), 'absorb').verdict, 'ok'); assert.equal(of(top(11000), 'absorb').verdict, 'ko'); assert.equal(of(top(40000), 'cc').verdict, 'ok'); assert.equal(of(top(40000), 'targets').verdict, null, 'les cibles d\'un tank sont montrées, pas jugées');
  // Même gros total qu'un vrai tank, mais le jungler adverse encaisse autant sur les camps : ce n'est pas du travail de tank.
  const jg = scene({ me: 2, champs: { 2: 32, 7: 64 }, stats: { 2: { taken: 45000, mitigated: 45000 }, 7: { taken: 45000, mitigated: 45000 } } }); assert.equal(of(jg, 'absorb').verdict, 'mid'); assert.match(of(jg, 'absorb').note, /camps/);
  assert.equal(of(scene({ me: 1, champs: { 1: 54 }, stats: { 1: { taken: undefined, cc: undefined } } }), 'absorb').verdict, null, 'donnée absente : non mesuré');
});

test('protection : soins jugés seulement avec la donnée et face au même rôle', () => {
  const s = (st) => of(scene({ me: 5, champs: { 5: 16 }, stats: st }), 'help'); assert.equal(s({}).verdict, null); assert.match(s({}).text, /clé Riot/);
  assert.equal(s({ 5: { heal: 9000, shield: 0 }, 10: { heal: 3000, shield: 9000 } }).verdict, 'mid'); assert.equal(s({ 5: { heal: 9000, shield: 0 }, 10: { heal: 3000, shield: 3000 } }).verdict, 'ok');
});

test('bilan : cinq parties au minimum par rôle, défaut qui revient, ligne ajoutée au plan de ce rôle seulement', () => {
  const g = (v) => ({ me: { champ: dd.champRef(238) }, coach: { role: { job: 'assassin', aim: { hit: 1, hitDied: 4, rest: 4, restDied: 5 }, checks: [{ key: 'targets', verdict: v }, { key: 'trade', verdict: 'ok' }] } } });
  assert.equal(roleTrend(Array.from({ length: 4 }, () => g('ko')))[0].weak, null); const [t] = roleTrend([g('ko'), g('ko'), g('ok'), g('ko'), g('mid')]);
  assert.equal(t.weak.key, 'targets'); assert.equal(t.aim.verdict, 'ko'); assert.equal(roleAdvice([t], dd.champ(222), 'bottom'), null); const a = roleAdvice([t], dd.champ(238), 'middle'); assert.equal(a.text, FIX.targets.do);
  const plan = { phases: [{ from: 0, to: 840 }, { from: 840, to: null }] }; assert.equal(personalize(plan, { adapt: [a] }).phases[1].you, FIX.targets.do);
  assert.deepEqual(roleTrend([{ me: {}, coach: {} }]), []);
});

test('150 parties simulées : aucun texte invalide, un avis demande assez de critères', () => {
  for (let i = 0; i < 150; i++) {
    const G = generateGame(i, { meRole: R[i % 5].toUpperCase() }); const a = analyze(fromLcu(toLcuGame(G, i, 1e12), toLcuTimeline(G, i % 2 === 0, i % 3 === 0), { puuid: 'demo-moi' }, dd), dd); const r = a.coach.role; if (!r) continue;
    assert.ok(JOBS[r.job] && r.checks.length === 4); assert.equal(/NaN|undefined|Infinity/.test(JSON.stringify(r)), false); if (r.verdict === 'Rôle rempli') assert.ok(r.checks.every((x) => x.verdict !== 'ko')); if (r.verdict) assert.ok(r.judged >= (['duel', 'tank', 'shoot'].includes(r.job) ? 2 : 3)); assert.equal(r.detail, r.dealt !== null || r.detail);
    for (const x of r.checks) { assert.ok(x.label && x.text); assert.equal(/ de Ahri| le Amumu/.test(x.text), false); }
    if (i % 3) assert.equal(r.dealt, null); const e = a.coach.findings.concat(a.coach.minor).find((f) => f.key === 'target'); if (e) assert.ok(!r.freeAim && r.missed.length >= 2);
  }
});
