import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import qrcode from './vendor/qrcode.mjs';
import { launchLeague } from './sources/lcu.js';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export const LAN_PORT = Number(process.env.FAILLE_LAN_PORT) || 4861;
export const isPrivate = (ip = '') => /^(::ffff:)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(ip);
/** Adresses de ce PC sur le réseau local, box domestique (192.168…) en premier. */
export const lanAddresses = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal && isPrivate(i.address)).map((i) => i.address).sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'));
/** QR code à scanner : il contient l'adresse et le code, et ouvre directement la page « En jeu ». */
let qrMemo = {};
const qr = (ip, code) => {
  if (!ip) return null;
  const url = `http://${ip}:${LAN_PORT}/#${code}/live`;
  if (qrMemo.url !== url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; qrMemo = { url, n, d }; }
  return qrMemo;
};
/** Un autre appareil peut consulter, étudier une sélection et signaler un sort. Rien d'autre. */
const VIEWER_POST = new Set(['/api/spell', '/api/cosmic', '/api/draft/choice', '/api/draft/simulate', '/api/quiz']);

/**
 * Serveur local de l'interface. Par défaut, il n'écoute que sur 127.0.0.1, vérifie l'en-tête Host (contre le DNS rebinding)
 * et exige un jeton aléatoire : une page web ouverte dans ton navigateur ne peut pas lui parler.
 */
export async function serve(app, { port = 0 } = {}) {
  const token = crypto.randomBytes(18).toString('base64url');
  const same = (a, b) => { const x = Buffer.from(String(a || '')); const y = Buffer.from(b); return y.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y); };

  const handler = (viewer) => async (req, res) => {
    const send = (code, body, type = 'application/json; charset=utf-8', extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra }); res.end(Buffer.isBuffer(body) || !type.startsWith('application/json') ? body : JSON.stringify(body)); };
    try {
      const host = req.headers.host || '';
      if (viewer ? !isPrivate(req.socket.remoteAddress) || !lanAddresses().some((a) => host === `${a}:${LAN_PORT}`) : !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(403, { error: 'Hôte refusé' });
      const u = new URL(req.url, 'http://127.0.0.1'); const p = u.pathname;

      if (p.startsWith('/dd/')) {
        const buf = await app.dd.image(decodeURIComponent(p.slice(4))).catch(() => null);
        return buf ? send(200, buf, 'image/png', { 'Cache-Control': 'max-age=86400' }) : send(404, { error: 'Image absente' });
      }
      if (p.startsWith('/api/')) {
        const given = req.headers['x-token'] || u.searchParams.get('token');
        if (!(viewer ? same(given, app.settings.value.lanCode) : same(given, token))) {
          if (viewer) await new Promise((r) => { setTimeout(r, 400); }); // freine les essais au hasard
          return send(401, { error: viewer ? 'Code incorrect' : 'Jeton absent ou invalide' });
        }
        if (viewer && req.method !== 'GET' && !VIEWER_POST.has(p)) return send(403, { error: 'À faire sur le PC principal.' });
        if (p === '/api/stream') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
          const push = (s) => res.write(`data: ${JSON.stringify(viewer ? { ...s, viewer: true, whatsnew: null, settings: { ...s.settings, lockfile: '' } } : { ...s, lan: lanInfo() })}\n\n`);
          const event = (name) => (d) => res.write(`event: ${name}\ndata: ${JSON.stringify(d ?? null)}\n\n`);
          const onRec = event('recorded'); const onEnd = event('ended'); const onSync = event('synced');
          push(app.state()); app.on('state', push); app.on('recorded', onRec); app.on('ended', onEnd); app.on('synced', onSync);
          const beat = setInterval(() => res.write(': ok\n\n'), 20000);
          req.on('close', () => { clearInterval(beat); app.off('state', push); app.off('recorded', onRec); app.off('ended', onEnd); app.off('synced', onSync); });
          return undefined;
        }
        let body = {};
        if (req.method === 'POST') {
          let raw = '';
          for await (const c of req) { raw += c; if (raw.length > 100000) return send(413, { error: 'Requête trop grande' }); }
          body = raw ? JSON.parse(raw) : {};
        }
        const route = `${req.method} ${p}`;
        const id = p.match(/^\/api\/matches\/([\w-]+)$/)?.[1];
        if (req.method === 'GET' && id) return send(200, await app.analysis(id));
        switch (route) {
          case 'GET /api/matches': return send(200, await app.matches());
          case 'GET /api/home': return send(200, await app.home());
          case 'GET /api/progress': return send(200, app.progress(Number(u.searchParams.get('period')), u.searchParams.get('queue') === 'solo', Number(u.searchParams.get('champ')) || null));
          case 'GET /api/quiz': return send(200, app.quiz(u.searchParams.has('at') ? Number(u.searchParams.get('at')) : null));
          case 'POST /api/quiz': return send(200, body.action === 'start' ? app.quizStart(body) : app.quizAnswer(body));
          case 'GET /api/stats': return send(200, app.stats(Object.fromEntries(u.searchParams)));
          case 'POST /api/update': if (!['check', 'install'].includes(body.action)) return send(400, { error: 'Action inconnue' }); if (body.action === 'install' && app.live) return send(200, { ok: false, error: 'Termine d\'abord ta partie.' }); app.emit('update', body.action); return send(200, { ok: true });
          case 'POST /api/news': return send(200, app.newsRead());
          case 'POST /api/exercise': return send(200, app.exercise(body));
          case 'POST /api/sync': app.sync(); return send(200, { ok: true });
          case 'POST /api/overlay': {
            const { action } = body; const o = app.settings.value.overlay;
            if (action === 'lock') app.settings.update({ overlay: { locked: !o.locked } }); else if (action === 'compact') app.settings.update({ overlay: { compact: !o.compact } });
            else if (action === 'reset') { app.settings.update({ overlay: { x: 24, y: 160, scale: 0.85, locked: false, compact: false } }); app.emit('overlay', 'place'); } else if (['drag', 'resize', 'drop', 'size', 'settings'].includes(action)) app.emit('overlay', action, { w: Number(body.w), h: Number(body.h), spells: body.spells === null ? null : Number(body.spells) });
            else return send(400, { error: 'Action inconnue' });
            if (['lock', 'compact', 'reset'].includes(action)) app.changed();
            return send(200, { ok: true });
          }
          case 'POST /api/launch': launchLeague(); return send(200, { ok: true });
          case 'GET /api/champions': return send(200, Object.values(app.dd.champions).map((c) => app.dd.champRef(c.key)).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
          case 'GET /api/items': return send(200, Object.fromEntries((u.searchParams.get('ids') || '').split(',').filter((x) => app.dd.items[x]).map((x) => [x, { name: app.dd.items[x].name, total: app.dd.items[x].total }])));
          case 'GET /api/ultimates': return send(200, await app.ultimates((u.searchParams.get('ids') || '').split(',').filter(Boolean)));
          case 'POST /api/spell': return send(200, app.markSpell(body));
          case 'POST /api/cosmic': app.toggleCosmic(body.key); return send(200, { ok: true });
          case 'POST /api/draft/choice': app.setChoice(body); return send(200, { ok: true });
          case 'POST /api/draft/simulate': return send(200, await app.simulateDraft(body));
          case 'POST /api/runes': {
            const n = (x) => Number.isInteger(x) && x > 0;
            if (!n(body.primary) || !n(body.secondary) || !Array.isArray(body.perks) || !body.perks.every(n)) return send(400, { error: 'Page de runes invalide' });
            await app.lcu.applyRunes({ label: String(body.label || '').slice(0, 24), primary: body.primary, secondary: body.secondary, perks: body.perks });
            return send(200, { ok: true });
          }
          case 'POST /api/items': {
            const champ = app.dd.champ(Number(body.champ)); const id = (x) => Number.isInteger(x?.id) && Boolean(app.dd.items[x.id]);
            if (!champ || !Array.isArray(body.blocks) || !body.blocks.length || body.blocks.length > 8 || !body.blocks.every((b) => Array.isArray(b.items) && b.items.length && b.items.length <= 12 && b.items.every(id))) return send(400, { error: 'Liste d\'objets invalide' });
            await app.lcu.applyItems({ champ: Number(champ.key), name: champ.name, blocks: body.blocks.map((b) => ({ title: String(b.title || '').slice(0, 60), items: b.items.map((i) => ({ id: i.id, n: Math.min(5, Math.max(1, Number(i.n) || 1)) })) })) });
            return send(200, { ok: true });
          }
          case 'POST /api/meta/start': return send(200, app.startCrawl(body.target));
          case 'POST /api/meta/stop': app.meta.stop(); return send(200, { ok: true });
          case 'POST /api/meta/clear': if (!app.meta.job) app.meta.clear(); app.changed(); return send(200, { ok: true });
          case 'POST /api/settings': app.settings.update(body); app.lcu.conn = null; app.emit('settings'); app.changed(); return send(200, app.settings.public());
          default: return send(404, { error: 'Route inconnue' });
        }
      }

      const rel = p === '/' ? 'index.html' : p === '/overlay' ? 'overlay.html' : p.slice(1);
      const file = path.normalize(path.join(UI, rel));
      if (!file.startsWith(UI + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'Introuvable', 'text/plain; charset=utf-8');
      return send(200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream', { 'Content-Security-Policy': CSP, 'Cache-Control': 'no-cache' });
    } catch (e) {
      return res.headersSent ? res.end() : send(500, { error: e.message });
    }
  };

  let lan = null; let lanError = null; let lanCode = '';
  const lanInfo = () => (app.settings.value.lan ? { error: lanError, urls: lanAddresses().map((a) => `http://${a}:${LAN_PORT}/`), code: app.settings.value.lanCode, qr: qr(lanAddresses()[0], app.settings.value.lanCode) } : null);
  const syncLan = () => {
    const { lan: on, lanCode: code } = app.settings.value;
    if (lan && (!on || code !== lanCode)) { lan.close(); lan.closeAllConnections(); lan = null; }
    lanError = null; lanCode = code;
    if (!on || lan) return;
    const s = http.createServer(handler(true));
    lan = s;
    s.on('error', (e) => { if (lan === s) lan = null; lanError = e.code === 'EADDRINUSE' ? `Le port ${LAN_PORT} est déjà utilisé par un autre programme.` : e.message; app.changed(); });
    s.listen(LAN_PORT, '0.0.0.0');
  };
  app.on('settings', syncLan);
  syncLan();

  const server = http.createServer(handler(false));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { server, token, origin, url: `${origin}/#${token}`, overlayUrl: `${origin}/overlay#${token}` };
}

/** Lance l'app sans Electron : tableau de bord dans le navigateur, sans overlay ni raccourcis globaux. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv.includes('--demo');
  if (demo) { const { startDemo } = await import('../tools/simulator.js'); await startDemo(); }
  const { App } = await import('./app.js');
  const app = new App({ demo, ...(demo && { dataDir: process.env.FAILLE_DATA_DIR || path.join(process.cwd(), '.demo-data') }) });
  app.start();
  const s = await serve(app, { port: Number(process.env.PORT) || 4860 });
  console.log(`\nRiftwise${demo ? ' (démo, données fictives)' : ''}\nOuvre cette adresse dans ton navigateur :\n${s.url}\n\nCtrl+C pour arrêter.`);
  const bye = () => { app.stop(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
