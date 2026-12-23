import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadDd } from './helpers.js';
import { MetaStore } from '../server/engine/meta.js';
import { assignRoles, build, focusOf, parseSession, shrink, suggest, needs } from '../server/engine/draft.js';
import { generateGame, toMatchV5, POOL } from '../tools/generate.js';
import { createSimulator } from '../tools/simulator.js';

const dd = loadDd();
const store = () => new MetaStore(fs.mkdtempSync(path.join(os.tmpdir(), 'faille-')));
const positions = Object.fromEntries(Object.entries(POOL).flatMap(([r, l]) => l.map((c) => [c[1], { recommendedPositions: [r] }])));

const meta = store(); meta.ensurePatch('16.24');
for (let i = 0; i < 2500; i++) meta.addMatch(toMatchV5(generateGame(i, { minutes: 27 }), `EUW1_${i}`), dd);

test('petits échantillons ramenés vers la moyenne', () => {
  assert.ok(shrink([3, 3], 0.5, 40) < 0.54); assert.ok(shrink([2000, 1100], 0.5, 40) > 0.545); assert.equal(shrink(undefined), 0.5);
});

test('collecte : doublons, mauvais patch et parties trop courtes ignorés', () => {
  const m = store(); m.ensurePatch('16.24'); const g = toMatchV5(generateGame(1, { minutes: 27 }), 'EUW1_1');
  assert.equal(m.addMatch(g, dd), true); assert.equal(m.addMatch(g, dd), false);
  assert.equal(m.addMatch({ ...g, metadata: { matchId: 'b' }, info: { ...g.info, gameVersion: '16.23.1' } }, dd), false);
  assert.equal(m.addMatch({ ...g, metadata: { matchId: 'c' }, info: { ...g.info, gameDuration: 400 } }, dd), false);
  assert.equal(m.data.matches, 1);
});

test('la base retrouve les champions volontairement plus forts du simulateur', () => {
  const wr = (r, k) => { const s = meta.champ(r, k); return s.w / s.g; };
  assert.ok(wr('middle', 103) > wr('middle', 157) + 0.04, 'Ahri devant Yasuo');
  const d = { bans: [], allies: [], enemies: [] };
  const s = suggest(d, 'middle', dd, meta, {});
  assert.equal(s.withStats, true); assert.equal(s.picks[0].champ.id, 'Ahri');
  assert.equal(suggest({ ...d, bans: [dd.champRef('Ahri')] }, 'middle', dd, meta, {}).picks.some((p) => p.champ.id === 'Ahri'), false);
});

test('sans statistiques : aucune valeur de winrate affichée', () => {
  const s = suggest({ bans: [], allies: [], enemies: [] }, 'middle', dd, store(), { positions, mastery: [{ championId: 134, championPoints: 90000 }] });
  assert.equal(s.withStats, false); assert.equal(s.picks[0].champ.id, 'Syndra'); assert.ok(s.picks.every((p) => p.winrate === null));
});

test('postes adverses déduits', () => {
  const l = ['Thresh', 'Jinx', 'LeeSin', 'Ahri', 'Garen'].map((c) => dd.champ(c));
  for (const src of [[meta, null], [store(), positions]]) assert.deepEqual(assignRoles(l, ...src), ['utility', 'bottom', 'jungle', 'middle', 'top']);
});

test('build : cœur, situationnels et runes tirés des parties', () => {
  const enemies = ['Malphite', 'Amumu', 'Syndra', 'Jinx', 'Soraka'].map((c) => ({ champ: dd.champRef(c), role: null }));
  const b = build(222, 'bottom', { enemies }, dd, meta);
  assert.equal(b.stats, true); assert.equal(b.core.length, 3); assert.equal(b.runes[0].perks.length, 9); assert.ok(b.runes[0].games >= 5);
  const keys = needs(enemies, dd).map((n) => n.key); assert.ok(keys.includes('mr') && keys.includes('pen') && keys.includes('heal'));
  assert.ok(b.situational.every((s) => s.items.length > 0), JSON.stringify(b.situational));
});

test('session de sélection : les pseudos ne sortent jamais', async () => {
  let clock = 0; const sim = createSimulator({ now: () => clock, draftSeconds: 60 });
  await new Promise((r) => sim.server.listen(0, '127.0.0.1', r)); clock = 40000;
  const s = await (await fetch(`http://127.0.0.1:${sim.server.address().port}/lol-champ-select/v1/session`)).json(); sim.server.close();
  s.myTeam.forEach((p) => { p.gameName = 'SECRET'; p.puuid = 'SECRET'; });
  const d = parseSession(s, dd, meta, positions);
  assert.equal(JSON.stringify(d).includes('SECRET'), false); assert.equal(d.myRole, 'middle'); assert.equal(d.bans.length, 5); assert.ok(d.enemies.filter((e) => e.champ).length >= 3);
});

test('champion validé : le plan le suit, jamais une ancienne suggestion', () => {
  const nunu = dd.champRef('Nunu'); const amumu = dd.champRef('Amumu'); const picks = [{ champ: amumu }];
  assert.equal(focusOf({ champ: amumu.key }, { champ: nunu, locked: true }, picks), nunu.key);
  assert.equal(focusOf({}, { champ: nunu, locked: false }, picks), nunu.key); assert.equal(focusOf({ champ: amumu.key }, { champ: nunu, locked: false }, picks), amumu.key);
  assert.equal(focusOf({}, null, picks), amumu.key); assert.equal(focusOf({}, null, []), null);
  const enemies = ['Yasuo', 'Belveth', 'MissFortune', 'Seraphine', 'Zed'].map((c) => ({ champ: dd.champRef(c), role: null }));
  const p = build(nunu.key, 'jungle', { enemies }, dd, store()); assert.equal(p.champ.id, 'Nunu'); assert.ok(p.situational.every((n) => n.items.length || n.covered));
});

test('type de dégâts : Séraphine est magique, même sans note de Riot', () => {
  const s = { ...dd.champ('Seraphine') }; const n = needs(['Seraphine', 'Ahri', 'Zed'].map((c) => ({ champ: dd.champRef(c) })), dd);
  assert.match(n.find((x) => x.key === 'mr').why, new RegExp(s.name)); assert.equal(n.some((x) => x.key === 'armor'), false);
});
