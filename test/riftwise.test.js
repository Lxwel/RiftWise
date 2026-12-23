import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadDd } from './helpers.js';
import { LpLog, absoluteLp, homeStats } from '../server/profile.js';
import { readComp, readKit } from '../server/engine/comp.js';
import { junglerTrace } from '../server/engine/liveModel.js';
import { reminder, REMINDERS } from '../server/engine/reminders.js';

const dd = loadDd(); const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'riftwise-'));

test('LP : continuité entre divisions, relevé par partie, comptes séparés', () => {
  assert.equal(absoluteLp({ tier: 'PLATINUM', division: 'IV', lp: 10 }) - absoluteLp({ tier: 'GOLD', division: 'I', lp: 90 }), 20);
  assert.equal(absoluteLp({ tier: 'NONE', lp: 0 }), null);
  const dir = tmp(); const log = new LpLog(dir); const q = (wins, lp) => ({ tier: 'EMERALD', division: 'IV', lp, wins, losses: 10 });
  assert.equal(log.view('a').change, null);
  log.record('a', q(10, 20)); assert.equal(log.record('a', q(10, 20)), false); assert.equal(log.view('a').change, null, 'un seul relevé : aucune évolution affichée');
  log.record('a', q(11, 20)); log.record('a', q(11, 41)); log.record('b', q(3, 5));
  const v = new LpLog(dir).view('a'); assert.equal(v.points.length, 2); assert.equal(v.change, 21); assert.equal(v.over, 1);
});

test('accueil : moyennes, écart avec les parties précédentes, refaites ignorées', () => {
  const m = (win, cs, o = {}) => ({ map: 11, duration: 1800, win, k: 4, d: 2, a: 6, cs, vision: 30, champ: { key: 1 }, ...o });
  const s = homeStats([m(false, 10, { duration: 180 }), ...Array(10).fill(m(true, 210)), ...Array(10).fill(m(false, 180))]);
  assert.equal(s.games, 10); assert.equal(s.wins, 10); assert.equal(s.cs, 7); assert.equal(s.delta.cs, 1); assert.equal(s.kda, 5); assert.equal(s.pool.length, 1);
  assert.equal(homeStats([m(true, 200)]).delta, null, 'pas d\'écart sans historique suffisant'); assert.equal(homeStats([]).games, 0);
});

test('composition : lecture honnête, rien sous trois champions', () => {
  const k = readKit([{ description: 'Se rue vers l\'avant et étourdit', tooltip: '<magicDamage>100 dégâts magiques</magicDamage>' }, { description: 'Une grenade va rebondir' }]);
  assert.deepEqual(k, { magic: 1, phys: 0, cc: 1, dash: 1 });
  const c = (l) => l.map((x) => dd.champ(x));
  assert.equal(readComp(c(['Ahri', 'Zed']), {}), null);
  assert.ok(readComp(c(['Zed', 'Jinx', 'Garen', 'Vi']), {}).bad.includes('Presque que des dégâts physiques'));
  assert.equal(readComp(c(['Zed', 'Jinx', 'Garen', 'Vi']), {}).bad.some((x) => /mobilité|contrôles/.test(x)), false, 'pas de verdict sans les descriptions');
});

test('jungler adverse : seulement les annonces publiques', () => {
  const P = (key, role, ally) => ({ key, role, ally, champ: { name: key }, spells: [], dead: false, respawn: 0 });
  const players = [P('moi', 'MIDDLE', true), P('adc', 'BOTTOM', true), P('jgl', 'JUNGLE', false)];
  assert.equal(junglerTrace(players, [], 300).at, null);
  const kill = { t: 400, type: 'kill', killer: 'x', victim: 'adc', assists: ['jgl'] };
  let r = junglerTrace(players, [kill], 440); assert.equal(r.where, 'en bas'); assert.equal(r.ago, 40);
  r = junglerTrace(players, [{ ...kill, t: 1500 }], 1540); assert.equal(r.where, null, 'après 14 min, la voie ne veut plus rien dire');
  assert.equal(junglerTrace(players, [{ t: 500, type: 'dragon', killer: 'jgl', assists: [] }], 520).where, 'à la fosse du Dragon');
  assert.equal(junglerTrace(players.slice(0, 2), [kill], 440), null);
});

test('rappels : désactivés par défaut, liés à l\'horloge seulement', () => {
  const m = { map: 11, time: 500, objectives: [{ state: 'soon', in: 60 }] };
  assert.equal(reminder(m, { enabled: false, key: 'farm' }), null); assert.equal(reminder(m, { enabled: true, key: 'farm' }), REMINDERS.farm);
  assert.equal(reminder({ ...m, objectives: [] }, { enabled: true, key: 'farm' }), null);
});
