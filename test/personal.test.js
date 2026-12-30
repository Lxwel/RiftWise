import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadDd } from './helpers.js';
import { analyze } from '../server/postgame/analyze.js';
import { fromLcu } from '../server/postgame/normalize.js';
import { buildContext } from '../server/coach/context.js';
import { analyzeJungle, jungleTrend, maxCamps } from '../server/coach/jungle.js';
import { CATS, catOf, hide, pickSession, quizStats, score, stock, weakCats } from '../server/coach/quiz.js';
import { NEED, personalize, playStyle } from '../server/coach/style.js';
import { habits } from '../server/coach/habits.js';
import { threats } from '../server/engine/threats.js';
import { gamePlan, levelOf } from '../server/engine/gameplan.js';
import { Store } from '../server/store.js';
import { generateGame, toLcuGame, toLcuTimeline } from '../tools/generate.js';

const dd = loadDd(); const ME = { puuid: 'demo-moi' }; const R = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const load = (seed, o) => { const G = generateGame(seed, o); const a = analyze(fromLcu(toLcuGame(G, seed, 1e12 - seed * 1e7), toLcuTimeline(G), ME, dd), dd); return { ...a, findings: a.coach.findings, minor: a.coach.minor, metrics: a.coach.metrics }; };

/** Partie écrite à la main : je suis le jungler bleu (n° 2). `route` : [x, y, sbires de jungle] minute par minute. */
const HOME = { 1: [1500, 11500], 3: [6200, 6200], 4: [11500, 1500], 5: [11300, 1700], 6: [3200, 13300], 7: [11000, 8400], 8: [8600, 8600], 9: [13300, 3200], 10: [13100, 3400] };
const game = (route, events = [], foeCs = (m) => m * 4) => {
  const ch = [86, 64, 103, 222, 89, 122, 32, 157, 81, 99];
  const parts = [100, 200].flatMap((team, t) => R.map((role, i) => ({ id: t * 5 + i + 1, team, role, champ: dd.champRef(ch[t * 5 + i]), win: team === 100, k: 0, d: 0, a: 0, cs: 80, gold: 6000, level: 10, items: [], spells: [], vision: 10, enemyJungle: 0 })));
  const frames = route.map(([x, y, jcs], m) => ({ t: m * 60, p: Object.fromEntries(parts.map((p) => [p.id, p.id === 2 ? { x, y, jcs, cs: jcs, gold: 500 + m * 300, cur: 200, level: 1 + Math.floor(m / 2) } : { x: HOME[p.id][0], y: HOME[p.id][1], jcs: p.id === 7 ? foeCs(m) : 0, cs: m * 5, gold: 500 + m * 300, cur: 200, level: 1 + Math.floor(m / 2) }])) }));
  return buildContext({ id: 'x', me: 2, parts, frames, events, duration: (route.length - 1) * 60, mode: 'CLASSIC', map: 11, hasPositions: true, goldIsEstimate: false, win: true });
};
const CAMP = [3800, 7000]; const none = { list: [] };

test('jungle : minutes utiles et minutes à vide, comptées sur une partie écrite à la main', () => {
  // 16 minutes : un camp par minute, sauf quatre minutes d'affilée sans rien (8 à 11).
  let cs = 0; const c = game(Array.from({ length: 17 }, (_, m) => { if (m > 0 && !(m >= 8 && m <= 11)) cs += 4; return [...CAMP, cs]; })); const j = analyzeJungle(c, none);
  assert.equal(j.path.minutes, 15); assert.equal(j.path.farm, 11 / 15); assert.equal(j.path.empty, 4 / 15); assert.deepEqual(j.path.dry, { minutes: 4, from: 420 });
  assert.equal(j.path.camps, 11); assert.equal(j.path.oppCamps, 15); assert.match(j.notes.map((n) => n.text).join(), /4 de suite vers 7:00/); assert.match(j.notes.map((n) => n.text).join(), /4 camps de moins/); assert.equal(j.ganks.total, 0);
  assert.equal(j.path.stolen, null, 'camps volés inconnus : non affichés');
});

test('jungle : gank réussi, gank sans résultat et son coût', () => {
  let cs = 0; const at = (m) => (m === 5 ? [11900, 1900] : m === 9 ? [2000, 12600] : CAMP);
  const c = game(Array.from({ length: 17 }, (_, m) => { if (m > 0 && ![5, 9, 10].includes(m)) cs += 4; return [...at(m), cs]; }), [{ t: 305, type: 'kill', team: 100, killer: 4, victim: 9, assists: [2], x: 12200, y: 2200 }]);
  const g = analyzeJungle(c, none).ganks; assert.equal(g.total, 2); assert.deepEqual(g.list.map((x) => [x.lane, x.result]), [['bottom', 'réussi'], ['top', 'sans résultat']]); assert.ok(g.missed >= 1); assert.equal(g.rate, 0.5);
});

test('jungle : rien sans positions, hors jungle, ou partie trop courte ; maximum théorique cohérent', () => {
  assert.equal(load(3, { meRole: 'MIDDLE' }).coach.jungle, null); assert.equal(analyzeJungle(game(Array.from({ length: 5 }, (_, m) => [...CAMP, m * 4])), none), null);
  assert.equal(maxCamps(60), 6); assert.ok(maxCamps(900) >= 26 && maxCamps(900) <= 34);
  const t = jungleTrend(Array.from({ length: 12 }, (_, i) => load(i + 1, { meRole: 'JUNGLE' })), 6); assert.equal(t.games, 6); assert.equal(t.prevGames, 6); assert.ok(t.metrics.every((m) => m.now === null || Number.isFinite(m.now))); assert.equal(jungleTrend([], 10).metrics, undefined);
});

test('toutes les analyses de jungle et de quiz : phrases complètes, parts qui font 100 %', () => {
  const kinds = new Set(); let n = 0;
  for (let s = 1; s <= 60; s++) {
    const a = load(s, { meRole: R[s % 5].toUpperCase(), minutes: 22 + (s % 14) }); assert.doesNotMatch(JSON.stringify([a.coach.jungle, a.coach.quiz, a.coach.findings]), /undefined|NaN|\[object/, `partie ${s}`);
    if (a.coach.jungle) { const p = a.coach.jungle.path; assert.ok(Math.abs(p.farm + p.action + p.empty + p.base + p.dead - 1) < 1e-9); assert.ok(a.coach.jungle.notes.length <= 3); }
    assert.ok(a.coach.quiz.length <= 6);
    for (const q of a.coach.quiz) { n += 1; kinds.add(q.kind); assert.equal(q.options.length, 4); assert.deepEqual(q.options.map((o) => o.id), ['fight', 'farm', 'prep', 'group']); assert.ok(q.answer.best.length >= 1 && q.answer.why && q.answer.next && q.answer.didText); for (const o of q.options) assert.ok(q.answer.effects[o.id], `${q.kind} ${o.id}`); assert.ok(q.info.length >= 7 && q.story && CATS[q.cat] && q.level >= 1 && q.level <= 3 && q.answer.trap); assert.equal(q.answer.keys.length, 6); assert.ok(q.answer.keys.some((k) => k.weighs)); if (['seul', 'jungler', 'balise'].includes(q.kind)) assert.match(q.story, /Aucun allié/); }
  }
  assert.ok(n > 60, `${n} questions`); assert.ok(kinds.size >= 4, [...kinds].join());
});

test('quiz : la question ne révèle ni la réponse ni les adversaires cachés', () => {
  const g = load(8, { meRole: 'JUNGLE' }); const q = g.coach.quiz[0]; const h = hide(q, g); assert.equal(h.answer, undefined); assert.equal(h.conf, undefined); assert.doesNotMatch(JSON.stringify(h), /"foes":\[|"best"|"did"/);
  for (const x of Array.from({ length: 30 }, (_, i) => load(i + 1, { meRole: R[i % 5].toUpperCase() })).flatMap((y) => y.coach.quiz)) { assert.ok(x.map.seen.every((o) => o.ago >= 0 && o.ago <= 30)); assert.ok(x.map.seen.length <= x.answer.foes.length); assert.ok(x.map.me.gap >= 0); }
  assert.equal(score(q, q.answer.best[0]), 1); const bad = q.options.find((o) => !q.answer.best.includes(o.id) && !q.answer.ok.includes(o.id)); if (bad) assert.equal(score(q, bad.id), 0);
});

const RND = (k = 0) => () => { k = (k * 9301 + 49297) % 233280; return k / 233280; }; const LIB = Array.from({ length: 40 }, (_, i) => load(i + 1, { meRole: R[i % 5].toUpperCase() })); const find = (x) => LIB.find((g) => g.id === x.game).coach.quiz.find((q) => q.id === x.qid);
const reply = (x, result, at = Date.now()) => ({ ...x, kind: find(x).kind, result, did: 0, at });

test('quiz : une session ne répète rien, vise les erreurs, puis revoit les ratés après deux jours', () => {
  const s = pickSession(LIB, [], { weak: ['economie'] }, RND()); assert.equal(s.length, 10); assert.equal(new Set(s.map((x) => `${x.game}/${x.qid}`)).size, 10); assert.ok(s.filter((x) => find(x).cat === 'economie').length >= 5);
  assert.ok(pickSession(LIB, [], { mode: 'combat' }, RND()).every((x) => find(x).cat === 'combat'));
  const all = LIB.flatMap((g) => g.coach.quiz.map((q) => ({ game: g.id, qid: q.id }))); const done = all.map((x, i) => reply(x, i < 3 ? 0 : 1)); assert.equal(pickSession(LIB, done, {}, RND()).length, 0);
  assert.equal(pickSession(LIB, done, { mode: 'revoir' }, RND()).length, 3); assert.equal(stock(LIB, done).wrong, 3); assert.equal(stock(LIB, done).left, 0); done.slice(0, 2).forEach((a) => { a.at -= 3 * 86400000; }); assert.equal(pickSession(LIB, done, {}, RND()).length, 2);
  const st = quizStats(done); assert.equal(st.wrong, 3); assert.equal(st.right + st.half + st.wrong, st.n); assert.equal(quizStats([]).score, null); assert.deepEqual(weakCats(['gold', 'badfight', 'target']), ['economie', 'combat']);
});

test('quiz : aucune réponse ne domine, les trois difficultés existent, les chiffres collent à l\'explication', () => {
  const best = {}; const s = pickSession(LIB, [], { n: 30 }, RND()); for (const x of s) { const b = find(x).answer.best[0]; best[b] = (best[b] || 0) + 1; }
  assert.ok(Math.max(...Object.values(best)) <= 14, JSON.stringify(best)); assert.equal(Object.keys(best).length, 4);
  const Q = LIB.flatMap((g) => g.coach.quiz); assert.equal(new Set(Q.map((q) => q.level)).size, 3); assert.ok(new Set(Q.map((q) => q.cat)).size >= 6);
  for (const q of Q) { assert.equal(catOf(q.kind), q.cat); const [, a, b] = q.info[0].v.match(/^(\d) contre (\d)/).map(Number); if (q.kind === 'echange') assert.ok(a < b); if (q.kind === 'avantage') assert.ok(a >= b + 2 && q.answer.effects.prep.includes(`à ${a} contre ${b}`)); if (q.kind === 'nombre') assert.match(q.answer.why, /Combat/); if (['objectif', 'seul'].includes(q.kind) && q.answer.best.includes('prep')) assert.ok(a >= b, `${q.id} : ${a} contre ${b}`); }
});

test('style : rien sous dix parties, traits comparés aux adversaires directs, équilibre reconnu', () => {
  const g = (m, win = true, duration = 1800) => ({ win, duration, me: { role: 'jungle', d: 5 }, metrics: { sAct: 6, sActOpp: 6, sGold14: 0, sDeadLate: 1, sDeadLateOpp: 1, sLateMin: 7, sFights: 4, sBad: 1, sFightsOpp: 4, sBadOpp: 1, kp: 50, sKpOpp: 50, sNear: 60, sNearOpp: 60, cs: 6, sCsOpp: 6, ...m } }); const L = (m, n = 12) => Array.from({ length: n }, () => g(m));
  assert.deepEqual(playStyle(L({}, NEED - 1)).traits, []); const even = playStyle(L({})); assert.equal(even.traits.length, 6); assert.ok(even.traits.every((t) => t.side === 0), JSON.stringify(even.traits)); assert.equal(even.adapt.length, 0); assert.match(even.title, /équilibré/);
  const wild = playStyle(L({ sAct: 10, sBad: 3, sNear: 35, sDeadLate: 4 })); const side = Object.fromEntries(wild.traits.map((t) => [t.key, t.side])); assert.deepEqual([side.initiative, side.fights, side.group, side.late], [1, -1, -1, -1]); assert.ok(wild.adapt.length <= 3); assert.match(wild.title, /^Tu es .+ et .+\.$/);
  const T = (s) => Object.fromEntries(s.split(' ').map((c, i) => [R[i].toUpperCase(), dd.champ(c)])); const ally = T('Garen Nunu Ahri Jinx Leona'); const plan = gamePlan({ role: 'JUNGLE', me: ally.JUNGLE, ally, foe: T('Darius LeeSin Yasuo Ezreal Lux'), level: levelOf(null) });
  const mine = personalize(plan, wild); assert.ok(mine.phases.some((p) => p.you)); assert.ok(plan.phases.every((p) => !p.you), 'le plan d\'origine n\'est pas modifié'); assert.equal(personalize(plan, even), plan);
});

test('habitudes : part réelle des morts, trois priorités au plus', () => {
  const l = Array.from({ length: 20 }, (_, i) => load(i + 1, { meRole: 'JUNGLE' })); const h = habits(l, 20); assert.ok(h.priorities.length <= 3); const all = l.reduce((n, g) => n + g.me.d, 0);
  const b = h.habits.find((x) => x.key === 'blind'); assert.ok(b, 'morts sans balise détectées'); assert.match(b.share.text, new RegExp(`^${Math.round((b.times / all) * 100)} % de tes ${all} morts`)); assert.ok(h.habits.every((x) => !x.share || x.share.value <= 1));
  assert.equal(habits(l.slice(0, 1).map((g) => ({ ...g, me: { ...g.me, d: 4 } })), 10).habits.find((x) => x.share), undefined, 'moins de dix morts : pas de pourcentage');
});

test('menaces : trois au plus, adaptées au poste, phrases complètes pour tous les champions', () => {
  const T = (s) => Object.fromEntries(s.split(' ').map((c, i) => [R[i].toUpperCase(), dd.champ(c)])); const foe = T('Fiora LeeSin Zed Jinx Leona');
  const a = threats({ me: dd.champ('Jinx'), role: 'BOTTOM', foe, record: { [dd.champ('Zed').key]: { games: 4, wins: 1 }, [dd.champ('Leona').key]: { games: 2, wins: 0 } } }); assert.equal(a.threats.length, 3); assert.equal(a.threats[0].champ.id, 'Zed'); assert.deepEqual(a.threats[0].record, { games: 4, wins: 1 }); assert.ok(a.threats.every((t) => t.champ.id !== 'Leona' || t.record === null), 'moins de trois parties : pas de bilan');
  const j = threats({ me: dd.champ('Nunu'), role: 'JUNGLE', foe }); assert.notDeepEqual(j.threats.map((t) => t.do), a.threats.map((t) => t.do));
  for (const c of Object.values(dd.champions)) for (const role of R.map((r) => r.toUpperCase())) for (const me of ['Jinx', 'Garen', 'Leona']) { const t = threats({ me: dd.champ(me), role, foe: { [role]: c } }); assert.doesNotMatch(JSON.stringify(t), /undefined|NaN/); assert.ok(t.threats.length <= 3); }
  assert.equal(threats({ me: dd.champ('Jinx'), role: 'BOTTOM', foe: {} }), null); assert.doesNotMatch(JSON.stringify(j), /tes sbires/, 'pas de conseil de voie pour un jungler');
});

test('base : réponses de quiz et bilans par adversaire', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rw-quiz-')); const s = new Store(dir); s.answer('moi', { game: 'g', qid: 'q', kind: 'seul', choice: 'farm', result: 0, did: 0 }); s.answer('moi', { game: 'g', qid: 'q', kind: 'seul', choice: 'group', result: 1, did: 0 });
  assert.equal(s.answers('moi').length, 1); assert.equal(s.answers('moi')[0].result, 1); assert.equal(s.answers('autre').length, 0); const g = load(4, { meRole: 'JUNGLE' }); s.save(g, { account: 'moi', queueId: 420, engine: 1 }); assert.equal(s.versus('moi')[g.opponent.champ.key].games, 1); s.close(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* fichier encore ouvert sous Windows */ }
});

test('jungle : temps passé sur une voie déjà perdue pendant qu\'une autre pouvait porter', () => {
  const at = { 6: [2000, 12600], 9: [2000, 12600], 12: [2000, 12600] }; let cs = 0; const route = Array.from({ length: 17 }, (_, m) => { if (m > 0 && !at[m]) cs += 4; return [...(at[m] || CAMP), cs]; });
  const run = (topGap, botGap) => { const c = game(route); for (const [m, f] of c.M.frames.entries()) { f.p[1].gold -= m >= 4 ? topGap : 0; f.p[4].gold += m >= 4 ? botGap : 0; } return analyzeJungle(c, none); };
  const j = run(1500, 900); assert.deepEqual([j.sink.lane, j.sink.visits, j.sink.hits, j.sink.other.lane, j.sink.other.visits], ['top', 3, 0, 'bottom', 0]); assert.match(j.notes.map((n) => n.text).join(), /3 passages en haut, une voie déjà à 1500 or de retard, pour 0 kill\. En bas, l'écart était de \+900 et tu y es passé zéro fois/);
  assert.equal(run(0, 0).sink, null); assert.equal(run(1500, -1200).sink.other.lane, 'middle');
});
