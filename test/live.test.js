import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDd } from './helpers.js';
import { objectiveState } from '../server/engine/objectives.js';
import { buildLive, structureOwner } from '../server/engine/liveModel.js';
import { SpellTracker } from '../server/engine/spells.js';
import { liveChoices } from '../server/engine/choices.js';
import { generateGame, toLive } from '../tools/generate.js';

const dd = loadDd();
const obj = (ev, t, mode) => Object.fromEntries(objectiveState(ev, t, mode).map((o) => [o.key, o]));

test('objectifs : premières apparitions et réapparitions', () => {
  let o = obj([], 200);
  assert.equal(o.dragon.at, 300); assert.equal(o.grubs.at, 480); assert.equal(o.herald.at, 900); assert.equal(o.baron.at, 1200);
  o = obj([{ t: 330, type: 'dragon', team: 'ORDER', sub: 'Fire' }], 400);
  assert.equal(o.dragon.at, 630); assert.equal(o.dragon.state, 'soon');
  o = obj([], 890);
  assert.equal(o.grubs.state, 'gone', 'les larves disparaissent à 14:45');
  assert.equal(obj([], 1190).herald.state, 'gone', 'le héraut disparaît à 19:45');
  assert.equal(obj([{ t: 1300, type: 'baron', team: 'CHAOS' }], 1350).baron.at, 1660);
  assert.equal(Math.round(obj([{ t: 1300, type: 'baron', team: 'CHAOS' }], 1350).baron.buff.left), 130);
});

test('objectifs : point d\'âme puis dragon ancestral', () => {
  const d = [330, 660, 990].map((t) => ({ t, type: 'dragon', team: 'ORDER', sub: 'Fire' }));
  assert.deepEqual(obj(d, 1000).dragon.soulPoint, ['ORDER']);
  const o = obj([...d, { t: 1320, type: 'dragon', team: 'ORDER', sub: 'Fire' }], 1330);
  assert.equal(o.dragon, undefined); assert.equal(o.elder.at, 1680); assert.equal(o.elder.soul, 'ORDER');
});

test('objectifs : Swiftplay et ARAM', () => {
  const o = obj([], 100, 'SWIFTPLAY');
  assert.equal(o.baron.at, 720); assert.equal(o.grubs, undefined); assert.equal(o.herald, undefined);
  assert.deepEqual(objectiveState([], 100, 'ARAM'), []);
});

test('noms de structures, ancien et nouveau format', () => {
  assert.equal(structureOwner('Turret_T1_C_05_A'), 'ORDER'); assert.equal(structureOwner('Turret_TChaos_L1_P3_123'), 'CHAOS');
  assert.equal(structureOwner('Barracks_T2_L1'), 'CHAOS'); assert.equal(structureOwner(''), null);
});

test('modèle en direct : équipes, or d\'objets, événements', () => {
  const G = generateGame(4242, { meChamp: 'Ahri', minutes: 30 });
  const m = buildLive(toLive(G, 1500), dd);
  assert.equal(m.me.champ.id, 'Ahri'); assert.equal(m.opponent.role, 'MIDDLE'); assert.equal(m.players.length, 10);
  assert.equal(m.players.filter((p) => p.ally).length, 5);
  const kills = G.events.filter((e) => e.type === 'kill' && e.t <= 1500);
  assert.equal(m.ours.kills, kills.filter((k) => k.team === 100).length);
  assert.equal(m.events.filter((e) => e.type === 'kill' && e.team === 'ORDER').length, m.ours.kills);
  assert.equal(m.ours.towers, G.events.filter((e) => e.type === 'tower' && e.t <= 1500 && e.team === 100).length);
  const me = m.players.find((p) => p.me);
  assert.equal(me.itemGold, me.items.reduce((s, i) => s + i.total * i.n, 0));
});

test('pseudos : un champion homonyme ou un tag ne casse pas l\'attribution', () => {
  const raw = toLive(generateGame(4242, { meChamp: 'Ahri', minutes: 30 }), 1500);
  raw.events.Events = [{ EventID: 1, EventName: 'DragonKill', EventTime: 400, DragonType: 'Fire', KillerName: raw.allPlayers[6].riotId, Assisters: [], Stolen: 'True' }, { EventID: 2, EventName: 'ChampionKill', EventTime: 500, KillerName: 'Turret_T1_C_05_A', VictimName: raw.allPlayers[7].riotIdGameName, Assisters: [] }];
  const m = buildLive(raw, dd);
  assert.equal(m.events[0].team, 'CHAOS'); assert.equal(m.events[0].stolen, true); assert.equal(m.events[1].team, 'ORDER');
});

test('sorts : accélération lue dans les objets et la rune', () => {
  assert.equal(dd.items[3158].summonerHaste, 10); assert.equal(dd.items[3171].summonerHaste, 20); assert.equal(dd.cosmicHaste, 18);
  assert.ok(Math.abs(SpellTracker.cooldown(300, 28) - 234.375) < 1e-9);
  const t = new SpellTracker(); const p = { key: 'a', ally: false, champ: {}, role: 'TOP', summonerHaste: 10, spells: [dd.summoner('GeneratedTip_SummonerSpell_SummonerFlash_DisplayName'), dd.summoner('GeneratedTip_SummonerSpell_S5_SummonerSmiteDuel_DisplayName')] };
  assert.equal(t.toggle(p, 0, 600, dd).ready, 600 + 300 / 1.1);
  t.shift('a', 0, -5);
  const v = t.view([p], 700, dd)[0].spells[0];
  assert.ok(Math.abs(v.left - (595 + 300 / 1.1 - 700)) < 1e-6);
  assert.equal(t.toggle(p, 0, 700, dd), null, 'second appui = annulation'); assert.equal(t.view([p], 700, dd)[0].spells[0].left, 0);
  t.toggleCosmic('a'); assert.equal(t.haste(p, dd), 28);
  assert.equal(p.spells[1].key, 'SummonerSmite'); assert.equal(t.toggle(p, 1, 700, dd), null, 'le châtiment a des charges');
});

test('conformité : suivi des sorts réservé à l\'Entraînement et aux personnalisées', () => {
  assert.equal(SpellTracker.allowed({ mode: 'CLASSIC', isCustom: false }), false);
  assert.equal(SpellTracker.allowed({ mode: 'CLASSIC', isCustom: true }), true); assert.equal(SpellTracker.allowed({ mode: 'PRACTICETOOL' }), true);
});

test('conformité : chaque moment de décision offre au moins deux choix, à tout instant', () => {
  let seen = 0;
  for (let s = 1; s <= 12; s++) {
    const G = generateGame(s, { minutes: 32 });
    for (let t = 60; t < G.duration; t += 15) for (const c of liveChoices(buildLive(toLive(G, t, 'CLASSIC'), dd))) { seen++; assert.ok(c.options.length >= 2, c.id); assert.ok(c.facts.length >= 1); assert.ok(c.options.every((o) => o.pro && o.con)); }
  }
  assert.ok(seen > 200);
});
