import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDd } from './helpers.js';
import { fromLcu, fromRecording } from '../server/postgame/normalize.js';
import { analyze, respawnTime, trends } from '../server/postgame/analyze.js';
import { generateGame, toLcuGame, toLcuTimeline, toLive } from '../tools/generate.js';
import { buildLive } from '../server/engine/liveModel.js';
import { liveChoices } from '../server/engine/choices.js';

const dd = loadDd(); const ME = { puuid: 'demo-moi' };
const load = (seed, o) => { const G = generateGame(seed, o); return { G, M: fromLcu(toLcuGame(G, seed, Date.now()), toLcuTimeline(G), ME, dd) }; };

test('postes déduits de la chronologie sur 60 parties', () => {
  let ok = 0; let n = 0;
  for (let s = 0; s < 60; s++) { const { G, M } = load(s); for (const p of M.parts) { n++; if (p.role === G.parts[p.id - 1].role.toLowerCase()) ok++; } }
  assert.ok(ok / n > 0.97, `${ok}/${n}`);
});

test('analyse complète sans valeur invalide', () => {
  for (let s = 0; s < 40; s++) {
    for (const meRole of ['MIDDLE', 'JUNGLE', 'UTILITY']) {
      const { G, M } = load(s, { meRole }); const a = analyze(M, dd);
      assert.equal(a.unsupported, undefined); assert.equal(a.win, G.winner === 100);
      assert.equal(a.coach.deaths.length, a.me.d); assert.ok(a.coach.findings.length <= 5);
      assert.equal(/NaN|undefined|Infinity/.test(JSON.stringify(a)), false);
      const last = a.series.team.at(-1)[1]; const real = G.at(G.duration).reduce((x, p) => x + (p.p.team === 100 ? p.gold : -p.gold), 0);
      assert.ok(Math.abs(last - real) < 20);
    }
  }
});

/** Partie écrite à la main : 10 joueurs, 15 minutes, situations connues. */
const scripted = () => {
  const roles = ['top', 'jungle', 'middle', 'bottom', 'utility'];
  const parts = [100, 200].flatMap((team, t) => roles.map((role, i) => ({ id: t * 5 + i + 1, team, role, champ: dd.champRef([86, 64, 103, 222, 412, 122, 254, 134, 51, 89][t * 5 + i]), win: team === 100, k: 0, d: 0, a: 0, cs: 100, gold: 6000, level: 10, dmg: 5000, phys: 2500, magic: 2500, vision: 10, items: [], spells: [], control: 0 })));
  const at = { 1: [2000, 12000], 2: [4000, 8000], 3: [7000, 7000], 4: [12000, 2000], 5: [12000, 2200], 6: [2800, 12800], 7: [11000, 7000], 8: [7800, 7800], 9: [12800, 2800], 10: [12800, 3000] };
  const frames = Array.from({ length: 16 }, (_, m) => ({ t: m * 60, p: Object.fromEntries(parts.map((p) => [p.id, { gold: 500 + m * 400, cur: p.id === 3 && m >= 9 ? 1500 : 200, level: 1 + Math.floor(m / 1.6), cs: m * 7, jcs: 0, x: at[p.id][0], y: at[p.id][1] }])) }));
  return { id: 'x', source: 'client', date: 0, duration: 900, mode: 'CLASSIC', map: 11, me: 3, win: true, parts, frames, events: [], hasPositions: true, goldIsEstimate: false };
};
const kill = (t, killer, victim, assists, x, y) => ({ t, type: 'kill', killer, victim, assists, team: killer <= 5 ? 100 : 200, x, y });


test('fenêtre d\'avantage numérique : convertie ou non', () => {
  const M = scripted(); M.events = [kill(600, 1, 6, [], 2000, 12000), kill(604, 3, 8, [], 7500, 7500)];
  let w = analyze(M, dd).windows; assert.equal(w.length, 1); assert.equal(w[0].gains.length, 0); assert.ok(w[0].open.includes('Dragon'));
  M.events.push({ t: 612, type: 'tower', team: 100, killer: 1, assists: [] });
  w = analyze(M, dd).windows; assert.deepEqual(w[0].gains, ['Tour']);
});

test('réapparition : croît avec le niveau et la durée', () => {
  assert.equal(respawnTime(1, 300), 10); assert.equal(respawnTime(6.9, 300), 16, 'niveau interpolé entre deux relevés'); assert.equal(respawnTime(18, 600), 52.5); assert.ok(respawnTime(18, 2400) > respawnTime(18, 1500));
});

test('une partie enregistrée en direct est analysable', () => {
  const G = generateGame(77, { minutes: 26 }); const rec = { id: 'local-1', startedAt: 0, mode: 'PRACTICETOOL', map: 11, snaps: [] };
  for (let t = 5; t <= G.duration; t += 10) {
    const m = buildLive(toLive(G, t), dd); rec.lastT = t; rec.me = m.me.key; rec.myTeam = m.myTeam; rec.events = m.events;
    rec.players = m.players.map((p) => ({ ...p, vision: p.vision, items: p.items.map((i) => i.id), spells: p.spells.map((s) => s?.key) }));
    rec.snaps.push({ t, gold: m.gold, p: Object.fromEntries(m.players.map((p) => [p.key, [p.itemGold, p.level, p.cs, 0]])) });
  }
  const a = analyze(fromRecording(JSON.parse(JSON.stringify(rec)), dd), dd);
  assert.equal(a.unsupported, undefined); assert.equal(a.goldIsEstimate, true); assert.equal(a.opponent.role, 'middle'); assert.ok(a.coach.objectives.length >= 3); assert.equal(a.coach.economy, null); assert.equal(/NaN|undefined/.test(JSON.stringify(a)), false);
});

test('statistiques sur plusieurs parties', () => {
  const t = trends(Array.from({ length: 8 }, (_, i) => analyze(load(i).M, dd))); assert.equal(t.games, 8); assert.equal(t.points.length, 8);
});

test('mode Entraînement : seul, ou avec des bots sans poste indiqué', () => {
  const G = generateGame(78, { minutes: 22 });
  for (const solo of [true, false]) {
    const rec = { id: 'local-2', startedAt: 0, mode: 'PRACTICETOOL', map: 11, snaps: [] };
    for (let t = 5; t <= G.duration; t += 10) {
      const raw = toLive(G, t); raw.allPlayers.forEach((p) => { p.position = ''; });
      if (solo) { raw.allPlayers = raw.allPlayers.filter((p) => !p.isBot); raw.events.Events = raw.events.Events.slice(0, 2); }
      const m = buildLive(raw, dd); liveChoices(m); rec.lastT = t; rec.me = m.me.key; rec.myTeam = m.myTeam; rec.events = m.events;
      rec.players = m.players.map((p) => ({ ...p, items: p.items.map((i) => i.id), spells: p.spells.map((s) => s?.key) })); rec.snaps.push({ t, gold: m.gold, p: Object.fromEntries(m.players.map((p) => [p.key, [p.itemGold, p.level, p.cs, 0]])) });
    }
    const a = analyze(fromRecording(JSON.parse(JSON.stringify(rec)), dd), dd);
    assert.equal(a.unsupported, undefined); assert.equal(/NaN|undefined/.test(JSON.stringify(a)), false);
  }
});
