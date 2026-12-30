import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { App } from '../server/app.js';
import { between, cleanNews, localNews, newer } from '../server/news.js';
import { hide } from '../server/coach/quiz.js';
import { ENGINE } from '../server/coach/report.js';
import { analyze } from '../server/postgame/analyze.js';
import { fromLcu } from '../server/postgame/normalize.js';
import { loadDd } from './helpers.js';
import { generateGame, toLcuGame, toLcuTimeline } from '../tools/generate.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));

test('nouveautés : la version en cours a ses notes, et leurs images existent', () => {
  const n = localNews().find((x) => x.version === version); assert.ok(n?.title && n.new.length + n.better.length + n.fixed.length, `notes manquantes pour ${version}`);
  for (const h of n.highlights) if (h.img) assert.ok(fs.existsSync(new URL(`../ui/img/news/${h.img}`, import.meta.url)), h.img);
});

test('nouveautés : contenu téléchargé réduit aux champs attendus', () => {
  assert.ok(newer('0.10.0', '0.9.9')); assert.ok(!newer('0.9.0', '0.9.0'));
  const [n] = cleanNews([{ version: '1.0.0', title: 'x'.repeat(500), new: ['a', 3, null], highlights: [{ title: 'h', img: '../../secret.webp', to: 'javascript:alert(1)', icon: '<b>' }], autre: 1 }, { version: 'faux' }, null]);
  assert.equal(n.title.length, 120); assert.deepEqual(n.new, ['a']); assert.deepEqual([n.highlights[0].img, n.highlights[0].to, n.highlights[0].icon], [null, null, 'star']); assert.equal(n.autre, undefined); assert.deepEqual(cleanNews('x'), []);
  assert.deepEqual(between([{ version: '1.2.0' }, { version: '1.1.0' }, { version: '1.0.0' }], '1.0.0', '1.1.0').map((x) => x.version), ['1.1.0']);
});

test('nouveautés : rien à la première installation, une fois après une mise à jour', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftwise-')); let a = new App({ dataDir: dir }); assert.equal(a.whatsnew, null); a.stop();
  a = new App({ dataDir: dir }); assert.equal(a.whatsnew, null); a.settings.update({ newsSeen: '0.7.1' }); a.stop();
  a = new App({ dataDir: dir }); assert.equal(a.whatsnew[0].version, version); a.newsRead(); a.stop(); a = new App({ dataDir: dir }); assert.equal(a.whatsnew, null); a.stop();
  fs.rmSync(path.join(dir, 'settings.json')); a = new App({ dataDir: dir }); assert.equal(a.whatsnew[0].version, version, 'installé avant les nouveautés'); a.stop(); fs.rmSync(dir, { recursive: true });
});

test('quiz : la session survit à la fermeture, une réponse ne compte qu\'une fois', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riftwise-')); const dd = loadDd(); let a = new App({ dataDir: dir }); assert.equal(a.quizStart({ mode: 'mix' }).ok, false);
  for (let i = 1; i <= 12; i++) { const G = generateGame(i, { meRole: 'JUNGLE' }); a.store.save(analyze(fromLcu(toLcuGame(G, i, 1e12 + i), toLcuTimeline(G), { puuid: 'demo-moi' }, dd), dd), { account: null, queueId: 420, engine: ENGINE }); }
  let z = a.quizStart({ mode: 'mix' }); assert.equal(z.session.items.length, 10); assert.equal(z.view.answer, undefined, 'réponse cachée'); assert.equal(typeof hide, 'function');
  z = a.quizAnswer({ index: 0, choice: 'farm' }); assert.ok(z.view.answer); assert.equal(z.session.index, 0); assert.equal(a.quizAnswer({ index: 0, choice: 'prep' }).ok, false); assert.equal(a.quizAnswer({ index: 5, choice: 'prep' }).ok, false);
  assert.equal(a.quiz(7).session.index, 1, 'pas de saut en avant'); a.stop(); a = new App({ dataDir: dir }); z = a.quiz(); assert.equal(z.session.index, 1); assert.equal(z.stats.n, 1); assert.ok(a.quiz(0).view.answer);
  for (let i = 1; i < 10; i++) z = a.quizAnswer({ index: i, choice: 'prep' }); assert.ok(z.session.ended); assert.equal(z.recap.n, 10); assert.equal(z.recap.list.length, 10); assert.equal(z.past.length, 1); assert.equal(z.stats.n, 10); a.stop(); fs.rmSync(dir, { recursive: true });
});
