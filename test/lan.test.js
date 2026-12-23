import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Settings } from '../server/settings.js';

process.env.FAILLE_LAN_PORT = '48619';
// Carte réseau factice sur la boucle locale : le test passe aussi sans réseau.
os.networkInterfaces = () => ({ test: [{ family: 'IPv4', internal: false, address: '127.0.0.2' }, { family: 'IPv4', internal: false, address: '8.8.8.8' }] });
const { serve, lanAddresses, isPrivate } = await import('../server/index.js');

test('adresses privées reconnues', () => {
  for (const ip of ['192.168.1.4', '10.0.0.2', '172.20.1.1', '::ffff:192.168.0.9']) assert.ok(isPrivate(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '193.168.1.1', '']) assert.ok(!isPrivate(ip), ip);
});

test('autre appareil : désactivé par défaut, code exigé, droits réduits, coupure immédiate', async (t) => {
  assert.deepEqual(lanAddresses(), ['127.0.0.2']); const ip = '127.0.0.2';
  const app = Object.assign(new EventEmitter(), { settings: new Settings(fs.mkdtempSync(path.join(os.tmpdir(), 'faille-'))), changed() {}, dd: { champions: {} }, matches: async () => ({ matches: [] }), markSpell: () => ({ ok: true }), state: () => ({ settings: { lockfile: 'C:\\secret' } }) });
  const s = await serve(app); t.after(() => { s.server.close(); s.server.closeAllConnections(); app.settings.update({ lan: false }); app.emit('settings'); });
  const base = `http://${ip}:48619`; const wait = () => new Promise((r) => { setTimeout(r, 80); });
  const get = (p, code, method = 'GET') => fetch(base + p, { method, headers: { 'x-token': code || '' }, ...(method === 'POST' && { body: '{}' }) }).then((r) => r.status);
  await assert.rejects(get('/'));
  app.settings.update({ lan: true }); app.emit('settings'); await wait();
  const code = app.settings.value.lanCode; assert.match(code, /^[A-Z2-9]{8}$/); assert.equal('lanCode' in app.settings.public(), false);
  assert.equal(await get('/'), 200); assert.equal(await get('/api/matches', ''), 401); assert.equal(await get('/api/matches', 'AAAAAAAA'), 401); assert.equal(await get('/api/matches', s.token), 401);
  assert.equal(await get('/api/matches', code), 200); assert.equal(await get('/api/spell', code, 'POST'), 200);
  for (const p of ['/api/settings', '/api/runes', '/api/meta/start', '/api/meta/clear']) assert.equal(await get(p, code, 'POST'), 403, p);
  app.settings.update({ lan: false }); app.emit('settings'); await wait(); await assert.rejects(get('/api/matches', code));
  app.settings.update({ lan: true }); app.emit('settings'); await wait(); assert.notEqual(app.settings.value.lanCode, code); assert.equal(await get('/api/matches', code), 401);
});
