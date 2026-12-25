import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadDd } from './helpers.js';
import { gamePlan, levelOf, stepAt } from '../server/engine/gameplan.js';
import { liveChoices } from '../server/engine/choices.js';
import { buildLive } from '../server/engine/liveModel.js';
import { App } from '../server/app.js';
import { generateGame, toLive } from '../tools/generate.js';

const dd = loadDd(); const R = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
const T = (s) => Object.fromEntries(s.split(' ').map((c, i) => [R[i], dd.champ(c)]));
const plan = (role, a, f, tier = 'GOLD', extra = {}) => { const ally = T(a); return gamePlan({ role, me: ally[role], ally, foe: T(f), level: levelOf({ solo: { tier } }), ...extra }); };
const A = 'Garen Nunu Ahri Jinx Leona'; const F = 'Darius LeeSin Yasuo Ezreal Lux';

test('fiches champions : identifiants réels et sans contradiction', () => {
  const C = JSON.parse(readFileSync(new URL('../server/data/champions.json', import.meta.url)));
  const ids = [...Object.values(C).filter(Array.isArray), ...Object.values(C.jungle)].flat();
  for (const id of ids) assert.equal(dd.champ(id)?.id, id);
  assert.ok(!C.immobile.some((x) => C.mobile.includes(x))); assert.ok(!C.late.some((x) => C.early.includes(x)));
  const j = Object.values(C.jungle).flat(); assert.equal(new Set(j).size, j.length);
});

test('jungle : une voie à jouer, la raison, une deuxième voie et quand changer', () => {
  const p = plan('JUNGLE', A, F);
  assert.equal(p.first.lane, 'BOTTOM'); assert.match(p.headline, /bas/); assert.ok(p.first.why.some((w) => w.includes('Leona')));
  assert.notEqual(p.then.lane, p.first.lane); assert.ok(p.leave); assert.ok(p.change);
  assert.equal(plan('JUNGLE', 'Renekton Amumu Yasuo Ezreal Yuumi', 'Kayle Warwick Lux Lucian Nami').first.lane, 'TOP', 'le conseil dépend bien des champions');
});

test('premier buff : dépend du côté de la carte', () => {
  assert.match(plan('JUNGLE', A, F, 'GOLD', { team: 'ORDER' }).phases[0].do, /^Buff bleu, .*finis en bas/); assert.match(plan('JUNGLE', A, F, 'GOLD', { team: 'CHAOS' }).phases[0].do, /^Buff rouge, .*finis en bas/);
  assert.doesNotMatch(plan('JUNGLE', A, F).phases[0].do, /buff (bleu|rouge)/i, 'côté inconnu en sélection : rien d\'inventé');
});

test('le plan change avec le poste et avec le rang', () => {
  const text = (p) => JSON.stringify(p.phases);
  assert.equal(new Set(R.map((r) => text(plan(r, A, F)))).size, 5);
  for (const r of R) assert.equal(new Set(['GOLD', 'EMERALD', 'DIAMOND'].map((t) => text(plan(r, A, F, t)))).size, 3, r);
  assert.equal(levelOf({ solo: { tier: 'GOLD' } }).key, 'bas'); assert.equal(levelOf({ solo: { tier: 'PLATINUM' } }).key, 'moyen'); assert.equal(levelOf({ flex: { tier: 'MASTER' } }).key, 'haut');
  assert.equal(levelOf(null).key, 'bas'); assert.equal(levelOf({ solo: { tier: 'GOLD' } }, 'haut').key, 'haut', 'réglage manuel prioritaire');
});

test('chaque étape a une raison et une autre option, sans trou dans le temps, pour tous les champions', () => {
  const all = Object.values(dd.champions);
  for (const c of all) for (const r of R) for (const tier of ['GOLD', 'EMERALD', 'DIAMOND']) {
    const ally = { ...T(A), [r]: c }; const p = gamePlan({ role: r, me: c, ally, foe: T(F), level: levelOf({ solo: { tier } }) });
    p.phases.forEach((s, i) => { assert.ok(s.do && s.why && s.or, `${c.id} ${r} ${s.title}`); assert.equal(s.from, i ? p.phases[i - 1].to : 0); });
    assert.doesNotMatch(JSON.stringify(p), /undefined|null contre|NaN|\[object/, `${c.id} ${r}`);
  }
});

test('équipe incomplète : pas de plan inventé, pas de plantage', () => {
  assert.equal(gamePlan({ role: 'JUNGLE', me: dd.champ('Nunu'), ally: { JUNGLE: dd.champ('Nunu') }, foe: {}, level: levelOf(null) }), null);
  assert.ok(gamePlan({ role: 'JUNGLE', me: dd.champ('Nunu'), ally: { JUNGLE: dd.champ('Nunu'), BOTTOM: dd.champ('Jinx') }, foe: {}, level: levelOf(null) }).first);
  assert.equal(gamePlan({ role: null, me: dd.champ('Nunu'), ally: {}, foe: {}, level: levelOf(null) }), null);
});

test('conformité : le plan ne lit rien de la partie en cours, seulement les champions et l\'horloge', () => {
  const G = generateGame(7, { meRole: 'JUNGLE', minutes: 30 }); const seen = new Set();
  for (const t of [30, 400, 1000, 1700]) {
    const m = buildLive(toLive(G, t, 'CLASSIC'), dd); const s = (ally) => Object.fromEntries(m.players.filter((p) => p.ally === ally).map((p) => [p.role, dd.champ(p.champ.key)]));
    seen.add(JSON.stringify(gamePlan({ role: m.me.role, me: dd.champ(m.me.champ.key), ally: s(true), foe: s(false), team: m.myTeam, level: levelOf(null) })));
  }
  assert.equal(seen.size, 1, 'même plan du début à la fin, quel que soit le score');
  const p = JSON.parse([...seen][0]); assert.equal(stepAt(p, 0), p.phases[0]); assert.equal(stepAt(p, 9000), p.phases.at(-1));
});

test('choix en direct : selon le poste, avec leur condition, et jamais « à cinq » en bas élo', () => {
  const by = {};
  for (const role of R) for (const level of ['bas', 'moyen', 'haut']) for (let s = 1; s <= 6; s++) {
    const G = generateGame(s, { minutes: 32, meRole: role });
    for (let t = 60; t < G.duration; t += 20) for (const c of liveChoices(buildLive(toLive(G, t, 'CLASSIC'), dd), level)) {
      assert.ok(c.options.length >= 2, c.id); assert.ok(c.options.every((o) => o.label && o.when && o.how && o.pro && o.con)); assert.ok(c.facts.length >= 1);
      const txt = JSON.stringify(c); assert.doesNotMatch(txt, /undefined|NaN/); if (level === 'bas') assert.doesNotMatch(txt, /à cinq|avec l'équipe/i);
      if (c.id === 'obj-dragon') (by[role] ??= new Set()).add(c.options.map((o) => o.label).join());
    }
  }
  assert.ok(![...by.TOP].some((x) => by.JUNGLE.has(x)), 'le haut et la jungle n\'ont pas les mêmes options');
});

test('réglage du niveau : enregistré, valeurs inconnues refusées', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rw-niveau-'));
  const app = new App({ dataDir: dir }); app.profile = { solo: { tier: 'PLATINUM' } };
  assert.equal(app.level.key, 'moyen'); app.settings.update({ coach: { level: 'haut' } }); assert.equal(app.level.key, 'haut');
  app.settings.update({ coach: { level: 'zzz' } }); assert.equal(app.level.key, 'haut'); app.stop(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* fichier encore ouvert sous Windows */ }
});
