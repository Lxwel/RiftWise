import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDd } from './helpers.js';
import { gamePlan, levelOf } from '../server/engine/gameplan.js';
import { clearFromTimeline, clearStats, duel, readClear, readStart } from '../server/engine/pathing.js';
import { jungleBoard } from '../server/engine/board.js';
import { buildLive } from '../server/engine/liveModel.js';
import { parseSession } from '../server/engine/draft.js';
import { generateGame, toLcuTimeline, toLive } from '../tools/generate.js';

const dd = loadDd(); const R = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const T = (s) => Object.fromEntries(s.split(' ').map((c, i) => [R[i], dd.champ(c)]));
const clear = (a, f, extra = {}) => { const ally = T(a); return gamePlan({ role: 'JUNGLE', me: ally.JUNGLE, ally, foe: T(f), level: levelOf({ solo: { tier: 'GOLD' } }), team: 'ORDER', ...extra }).clear; };
const F0 = 'Darius LeeSin Yasuo Ezreal Lux';
const card = (c, q) => c.cards.find((x) => x.q === q);

test('duels : fiches cohérentes', () => {
  const { duel: d } = JSON.parse(readFileSync(new URL('../server/data/champions.json', import.meta.url)));
  for (const id of [...d.strong, ...d.weak]) assert.equal(dd.champ(id)?.id, id); assert.ok(!d.strong.some((x) => d.weak.includes(x)));
  assert.equal(duel(dd.champ('LeeSin'), dd.champ('Amumu')), 1); assert.equal(duel(dd.champ('Amumu'), dd.champ('LeeSin')), -1); assert.equal(duel(dd.champ('Amumu'), dd.champ('Jinx')), null, 'champion hors fiche : aucun avis');
});

test('premier tour : dépend du champion, du jungler adverse et des mains', () => {
  const a = clear('Renekton Amumu Yasuo Ezreal Yuumi', 'Kayle Warwick Lux Lucian Nami'); assert.equal(a.kind, 'full'); assert.equal(a.route.ORDER.length, 6); assert.equal(card(a, 'Invade ?').a, 'Non');
  const l = clear('Garen LeeSin Ahri Jinx Leona', 'Darius Karthus Yasuo Ashe Lux'); assert.equal(l.kind, 'three'); assert.equal(l.route.ORDER.length, 3); assert.match(card(l, 'Invade ?').a, /Oui/);
  assert.notEqual(card(clear('Garen LeeSin Ahri Jinx Leona', 'Darius Olaf Yasuo Ashe Lux'), 'Invade ?').a, card(l, 'Invade ?').a, 'même champion, autre jungler adverse : autre conseil');
  const s = { games: 20, players: 4, blue: 0.5, full: 0.8, early: 0.1, invade: 0, camps: 6 }; assert.equal(clear('Garen LeeSin Ahri Jinx Leona', 'Darius Karthus Yasuo Ashe Lux', { stats: s }).kind, 'full', 'les vraies parties des mains ont le dernier mot');
  assert.equal(clear('Garen Nunu Ahri Jinx Leona', F0, { stats: { ...s, full: 0, camps: 5, early: 0.5 } }).kind, 'full', 'cinq camps à 4:00 ne prouve pas un tour coupé'); assert.equal(clear('Garen Nunu Ahri Jinx Leona', F0, { stats: { ...s, full: 0, camps: 4, early: 0.5 } }).kind, 'three');
  assert.equal(clear('Garen LeeSin Ahri Jinx Leona', 'Darius Karthus Yasuo Ashe Lux', { mode: 'SWIFTPLAY' }), null);
  assert.deepEqual(Object.keys(clear('Garen LeeSin Ahri Jinx Leona', 'Darius Karthus Yasuo Ashe Lux', { team: null }).route), ['ORDER', 'CHAOS'], 'côté inconnu : les deux routes');
});

test('premier tour : phrases complètes pour tous les junglers, les uns contre les autres', () => {
  const { jungle } = JSON.parse(readFileSync(new URL('../server/data/champions.json', import.meta.url))); const all = Object.values(jungle).flat();
  for (const x of all) for (const y of all) for (const team of ['ORDER', 'CHAOS']) {
    const c = clear(`Garen ${x} Ahri Jinx Leona`, `Darius ${y} Yasuo Ezreal Lux`, { team }); assert.equal(c.cards.length, 4); assert.ok(c.cards.every((k) => k.a && k.text && k.or)); assert.doesNotMatch(JSON.stringify(c), /undefined|NaN/);
    assert.equal(new Set(c.route[team]).size, c.route[team].length);
  }
});

test('objets de départ : familier absent signalé, potion prise en compte', () => {
  assert.equal(readStart([1055, 2003]).ok, false); assert.match(readStart([1101, 2003]).text, /Chardent.*potion/); assert.match(readStart([1103]).text, /Ixamandre.*Sans potion/); assert.equal(readStart([]), null); assert.equal(readStart(null), null);
});

test('vrai chemin lu dans la chronologie, des deux côtés de la carte', () => {
  const f = (pts, cs, m = false) => pts.map(([x, y], i) => ({ t: (i + 1) * 60 + 0.4, x: m ? 14820 - x : x, y: m ? 14820 - y : y, jcs: i === 3 ? cs : 0 }));
  const pts = [[3850, 7850], [3700, 6600], [7900, 4100], [9000, 5000]];
  for (const [team, m] of [[100, false], [200, true]]) assert.deepEqual(readClear(f(pts, 24, m), team), { start: 'blue', cs: 24, camps: 6, first: null, invade: false });
  assert.equal(readClear(f([[7800, 4000], [11000, 7000], [2300, 8300], [2000, 9000]], 12), 100, [200, 500]).invade, true); assert.equal(readClear(f(pts, 24), 100, [200, 500]).first, 200);
  assert.equal(readClear([], 100), null);
  const G = generateGame(3, { meRole: 'JUNGLE' }); const c = clearFromTimeline({ info: toLcuTimeline(G) }, G.me.id, 100); assert.ok(['blue', 'red'].includes(c.start)); assert.ok(c.camps >= 3);
});

test('habitudes des mains : rien sous huit parties, jamais de champ inventé', () => {
  const g = (o = {}) => ({ role: 'jungle', who: 1, t: { clear: { start: 'red', camps: 6, first: null, invade: false, ...o } } });
  assert.equal(clearStats(Array.from({ length: 7 }, () => g())), null); assert.equal(clearStats(Array.from({ length: 12 }, () => ({ role: 'jungle', t: {} }))), null, 'anciennes fiches sans chemin : ignorées');
  const s = clearStats([...Array.from({ length: 6 }, () => g()), g({ camps: 3, first: 150 }), g({ camps: 4, start: 'blue' })]); assert.equal(s.full, 0.75); assert.equal(s.blue, 0.125); assert.equal(s.early, 0.125);
  assert.equal(clearStats(Array.from({ length: 9 }, () => g({ start: null }))).blue, null);
});

test('conformité : le tableau en direct garde toujours trois choix, dans le même ordre, sans préférence', () => {
  let n = 0;
  for (let s = 1; s <= 12; s++) for (const level of ['bas', 'moyen', 'haut']) {
    const G = generateGame(s, { meRole: 'JUNGLE', minutes: 32 });
    for (let t = 20; t < G.duration; t += 25) {
      const b = jungleBoard(buildLive(toLive(G, t, 'CLASSIC'), dd), level, { champ: (k) => dd.champ(k), hp: 0.4 }); if (!b) continue; n += 1;
      assert.deepEqual(b.options.map((o) => o.id), ['fight', 'clear', 'invade']); assert.ok(b.options.every((o) => o.when)); assert.deepEqual(Object.keys(b), ['options', 'lanes']);
      const txt = JSON.stringify(b); assert.doesNotMatch(txt, /undefined|NaN|null contre/); assert.doesNotMatch(txt, /recommand|conseillé|meilleur choix|va ganker|score/i);
      if (b.lanes) assert.deepEqual(b.lanes.map((l) => l.lane), ['TOP', 'MIDDLE', 'BOTTOM']);
    }
  }
  assert.ok(n > 500);
  assert.equal(jungleBoard(buildLive(toLive(generateGame(2, { meRole: 'TOP' }), 600, 'CLASSIC'), dd)), null, 'réservé au jungler');
});

test('sélection : côté de la carte lu dans la case du joueur', () => {
  const s = (cell) => ({ localPlayerCellId: cell, myTeam: [{ cellId: cell, championId: 32, assignedPosition: 'jungle' }], theirTeam: [], actions: [] });
  assert.equal(parseSession(s(3), dd, null, null).team, 'ORDER'); assert.equal(parseSession(s(8), dd, null, null).team, 'CHAOS'); assert.equal(parseSession({ ...s(3), isCustomGame: true }, dd, null, null).team, null);
});
