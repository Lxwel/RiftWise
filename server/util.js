import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Requête vers une API locale de Riot (jeu ou client).
 * Ces API utilisent un certificat auto-signé : la vérification TLS est désactivée,
 * mais UNIQUEMENT pour l'adresse de bouclage. Toute autre adresse est refusée.
 */
export function localRequest(url, { method = 'GET', auth, body, timeout = 1500 } = {}) {
  const u = new URL(url);
  if (!LOOPBACK.has(u.hostname)) return Promise.reject(new Error(`Adresse non locale refusée : ${u.hostname}`));
  const mod = u.protocol === 'https:' ? https : http;
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = mod.request(u, {
      method,
      auth,
      rejectUnauthorized: false,
      timeout,
      headers: {
        Accept: 'application/json',
        ...(payload !== undefined && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode >= 400) {
          const err = new Error(`HTTP ${res.statusCode} ${u.pathname}`);
          err.status = res.statusCode;
          return reject(err);
        }
        try { resolve(text ? JSON.parse(text) : null); } catch (e) { reject(e); }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Délai dépassé')));
    req.on('error', reject);
    req.end(payload);
  });
}

export const sleep = (ms, signal) => new Promise((r) => {
  const t = setTimeout(r, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true });
});

export function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/** Écriture atomique : un arrêt brutal ne laisse jamais un fichier à moitié écrit. */
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

export const mmss = (s) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);
export const round1 = (v) => Math.round(v * 10) / 10;
export const kGold = (g) => (Math.abs(g) >= 1000 ? `${(g / 1000).toFixed(1).replace('.', ',')}k` : `${Math.round(g)}`);
export const signed = (g) => `${g >= 0 ? '+' : '−'}${kGold(Math.abs(g))}`;
