import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDd } from './helpers.js';
import { gankOdds, power, powerText, tempo } from '../server/engine/tempo.js';
import { laneCards } from '../server/engine/board.js';
import { gamePlan, levelOf } from '../server/engine/gameplan.js';
import { buildLive } from '../server/engine/liveModel.js';
import { generateGame, toLive } from '../tools/generate.js';

const dd = loadDd(); const ch = (s) => s.split(' ').map((x) => dd.champ(x)); const R = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']; const T = (s) => Object.fromEntries(ch(s).map((c, i) => [R[i], c]));
const C = JSON.parse(readFileSync(new URL('../server/data/champions.json', import.meta.url)));
const P = (ally, role, name, k, d, a, itemGold, level, extra = {}) => ({ ally, role, champ: { key: Number(dd.champ(name).key), id: name, name: dd.champ(name).name }, k, d, a, itemGold, level, dead: false, respawn: 0, ...extra });
const live = (time, tweak = {}) => ({ time, players: [P(true, 'TOP', 'Garen', 0, 4, 0, 1800, 6), P(true, 'JUNGLE', 'Amumu', 1, 1, 2, 3000, 7), P(true, 'MIDDLE', 'Ahri', 1, 1, 1, 2800, 8), P(true, 'BOTTOM', 'Jinx', 4, 0, 1, 4000, 8), P(true, 'UTILITY', 'Leona', 0, 1, 4, 1500, 7),
  P(false, 'TOP', 'Fiora', 4, 0, 0, 4100, 9), P(false, 'JUNGLE', 'LeeSin', 1, 1, 1, 3000, 7), P(false, 'MIDDLE', 'Lux', 1, 1, 1, 2800, 8), P(false, 'BOTTOM', 'Ezreal', 0, 3, 0, 2400, 7), P(false, 'UTILITY', 'Lulu', 1, 1, 0, 1500, 7)], ...tweak });

test('fiches : courbes et pièges cohérents avec les autres listes', () => {
  for (const id of [...Object.keys(C.power), ...Object.keys(C.trap)]) assert.equal(dd.champ(id)?.id, id); assert.ok(Object.values(C.power).every((p) => /^[123]{3}$/.test(p)));
  for (const id of C.early) assert.equal(C.power[id][0], '3', id); for (const id of C.late) assert.equal(C.power[id][2], '3', id);
  assert.equal(power(dd.champ('Locke')), null, 'champion trop récent : aucun repère inventé'); assert.equal(powerText(dd.champ('Kassadin')), 'creux avant 14:00, correct de 14:00 à 25:00, pic après 25:00'); assert.equal(powerText(dd.champ('Garen')), 'correct toute la partie');
});

test('voie en difficulté, voie qui porte, voie équilibrée', () => {
  const l = laneCards(live(660), (k) => dd.champ(k)); assert.deepEqual(l.map((x) => [x.lane, x.state]), [['TOP', 'behind'], ['MIDDLE', 'even'], ['BOTTOM', 'ahead']]);
  assert.match(l[0].con.join(), /Fiora à 4\/0\/0/); assert.match(l[0].con.join(), /Garen à 0\/4\/0/); assert.match(l[0].leave, /Fiora/); assert.match(l[0].pro.join(), /prime/); assert.match(l[2].pro.join(), /Jinx à 4\/0\/1/); assert.match(l[2].pro.join(), /pic après 25:00/);
  assert.equal(laneCards(live(1600), (k) => dd.champ(k)), null);
});

test('conformité : toujours les trois voies dans le même ordre, avec les deux lectures, et aucun ordre donné', () => {
  let n = 0; const texts = {};
  for (let s = 1; s <= 25; s++) { const G = generateGame(s, { meRole: 'JUNGLE', minutes: 30 }); for (let t = 150; t < 1500; t += 30) { const l = laneCards(buildLive(toLive(G, t, 'CLASSIC'), dd), (k) => dd.champ(k)); n += 1;
    assert.deepEqual(l.map((x) => x.lane), ['TOP', 'MIDDLE', 'BOTTOM']); for (const x of l) { assert.ok(x.go && x.leave); assert.ok(x.pro.length <= 4 && x.con.length <= 4); if (x.state === 'behind') assert.ok(x.con.length, 'une raison visible'); if (x.state === 'ahead') assert.ok(x.pro.length); const all = JSON.stringify(x); assert.doesNotMatch(all, /undefined|NaN|\[object/); assert.doesNotMatch(all, /va ganker|force cette|recommand|priorité à|vient de passer/i);
      for (const y of x.pro) if (/ : .*(pic|creux)/.test(y)) { const k = `${s}${x.lane}`; texts[k] ??= y; assert.equal(texts[k], y, 'la courbe est un texte fixe, pas une alerte'); } } } }
  assert.ok(n > 500);
});

test('difficulté d\'un gank : dépend des adversaires et de l\'allié', () => {
  assert.ok(['hard', 'very'].includes(gankOdds(ch('Garen'), ch('Fiora')).key)); assert.equal(gankOdds(ch('Leona Jinx'), ch('Jhin Sona')).key, 'easy'); assert.equal(gankOdds(ch('Leona'), []), null);
  assert.match(gankOdds(ch('Garen'), ch('Kassadin')).window, /Kassadin en creux/); assert.match(gankOdds(ch('Garen'), ch('Renekton')).window, /Renekton au pic/);
  assert.equal(gankOdds(ch('Caitlyn Lulu'), ch('Ashe Nautilus')).window, 'Nautilus au pic avant 14:00 : n\'entre qu\'à coup sûr.', 'seul le champion concerné est nommé');
  for (const c of Object.values(dd.champions)) for (const a of ch('Garen Leona')) assert.doesNotMatch(JSON.stringify(gankOdds([a], [c])), /undefined|NaN/);
});

test('tempo : le tien, le leur, celui de l\'équipe, et tes vraies parties si elles suffisent', () => {
  const late = tempo({ me: dd.champ('Amumu'), role: 'JUNGLE', ally: T('Nasus Amumu Kassadin Jinx Sona'), foe: T('Renekton LeeSin Leblanc Draven Pyke') }); assert.equal(late.team.phase, 2); assert.match(late.team.text, /fais durer/); assert.equal(late.me.steps.length, 3); assert.equal(late.me.six, true); assert.equal(late.mine, null);
  assert.equal(tempo({ me: dd.champ('LeeSin'), role: 'JUNGLE', ally: T('Renekton LeeSin Leblanc Draven Pyke'), foe: T('Nasus Amumu Kassadin Jinx Sona') }).team.phase, 0);
  const r = (a, b) => tempo({ me: dd.champ('Amumu'), role: 'JUNGLE', ally: {}, foe: {}, record: [{ long: false, games: a, wins: 3 }, { long: true, games: b, wins: 2 }] }).mine; assert.equal(r(4, 9), null); assert.deepEqual(r(5, 9).long, { games: 9, wins: 2 });
  assert.equal(tempo({ me: dd.champ('Locke'), role: 'JUNGLE', ally: {}, foe: {} }).me, null);
  const p = gamePlan({ role: 'JUNGLE', me: dd.champ('Amumu'), ally: T('Garen Amumu Ahri Jinx Leona'), foe: T('Fiora LeeSin Yasuo Ezreal Lux'), level: levelOf(null) }); assert.ok(p.first.odds.label && p.tempo.foes.length === 5);
});
