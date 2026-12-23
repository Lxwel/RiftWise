import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadDd } from './helpers.js';
import { compact, MainsStore, summarize, timing } from '../server/engine/mains.js';

const dd = loadDd();
const rec = (o) => ({ id: String(Math.random()), who: 0, w: 1, role: 'jungle', patch: '16.24', rune: [8100, 8200, 8112, 1, 2, 3, 4, 5, 6, 7, 8], items: [6655, 3157, 3089, 3020], spells: [4, 11], ...o });

test('mains : les objets suivent la page de runes, pas la moyenne générale', () => {
  const alt = { rune: [8000, 8400, 8010, 1, 2, 3, 4, 5, 6, 7, 8], items: [3071, 3053, 6333, 3047] };
  const s = summarize([...Array.from({ length: 12 }, (_, i) => rec({ w: i % 3 ? 1 : 0, who: i % 3 })), ...Array.from({ length: 10 }, (_, i) => rec({ ...alt, w: i % 2, who: 3 }))], 'jungle', dd);
  assert.equal(s.pages.length, 2); assert.equal(s.players, 4); assert.equal(s.pages[0].perks[0], 8112);
  assert.deepEqual(new Set(s.pages[0].core.map((i) => i.id)), new Set([6655, 3157, 3089])); assert.deepEqual(new Set(s.pages[1].core.map((i) => i.id)), new Set([3071, 3053, 6333])); assert.equal(s.pages[1].boots[0].id, 3047);
});
test('mains : ordre d\'achat, départ et compétences', () => {
  const t = timing({ info: { frames: [{ events: [{ type: 'ITEM_PURCHASED', participantId: 2, itemId: 1055, timestamp: 9000 }, { type: 'ITEM_PURCHASED', participantId: 2, itemId: 1036, timestamp: 11000 }, { type: 'ITEM_UNDO', participantId: 2, beforeId: 1036, timestamp: 12000 }, { type: 'ITEM_PURCHASED', participantId: 2, itemId: 3157, timestamp: 700000 }, { type: 'ITEM_PURCHASED', participantId: 2, itemId: 6655, timestamp: 1300000 }, { type: 'ITEM_PURCHASED', participantId: 3, itemId: 3089, timestamp: 1 }, ...[1, 3, 2, 3, 3, 4, 3, 1, 3, 1].map((skillSlot) => ({ type: 'SKILL_LEVEL_UP', participantId: 2, skillSlot, timestamp: 1 }))] }] } }, 2);
  assert.deepEqual(t.start, [1055]); assert.deepEqual(t.max, [3, 1, 2]);
  const s = summarize(Array.from({ length: 8 }, () => rec({ t })), 'jungle', dd); assert.deepEqual(s.pages[0].core.map((i) => i.id).slice(0, 2), [3157, 6655]); assert.deepEqual(s.pages[0].skills, ['E', 'A', 'Z']);
});
test('mains : échantillon trop petit ou autre poste', () => {
  assert.equal(summarize([rec(), rec()], 'jungle', dd), null); assert.equal(summarize(Array.from({ length: 9 }, () => rec()), 'top', dd).otherRole, true);
  assert.equal(compact({ metadata: { matchId: 'a' }, info: { queueId: 420, gameDuration: 1800, gameVersion: '16.24.1', participants: [{ puuid: 'z', championId: 1 }] } }, 'z', 20, 0), null, 'autre champion : partie ignorée');
});
test('mains : clé expirée signalée, clé différente = liste reconstruite', async () => {
  const mk = () => new MainsStore(fs.mkdtempSync(path.join(os.tmpdir(), 'riftwise-'))); const api = (status) => ({ settings: { value: { platform: 'euw1' } }, get: async (s, p) => { if (p.includes('challenger')) return { entries: [{ puuid: 'a', leaguePoints: 1 }] }; if (p.includes('league/')) return { entries: [] }; throw Object.assign(new Error('Clé Riot refusée'), { status }); } });
  let m = mk(); m.want(20); await m.run(api(403)); assert.equal(m.message, 'Clé Riot refusée'); assert.equal(m.data.ladder.length, 1);
  m = mk(); m.want(20); await m.run(api(400)); assert.match(m.message, /Nouvelle clé/); assert.equal(m.data.ladder.length, 0);
});
