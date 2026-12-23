import path from 'node:path';
import fs from 'node:fs';
import { writeJson, readJson } from '../util.js';

/** Enregistre un instantané toutes les 10 s pour analyser aussi les parties sans chronologie (Entraînement, personnalisées). */
export class Recorder {
  constructor(dataDir) { this.dir = path.join(dataDir, 'parties'); this.cur = null; this.lastSave = 0; }

  push(m, meta) {
    if (this.cur && m.time < this.cur.lastT - 30) this.finish(); // une nouvelle partie a commencé
    this.cur ??= { id: `local-${Date.now()}`, startedAt: Date.now() - m.time * 1000, mode: m.mode, map: m.map, lastT: -99, snaps: [], events: [], buys: [] };
    const c = this.cur;
    c.gameId ??= meta.gameId || null;
    c.events = m.events;
    // Achats : tout objet qui apparaît dans l'inventaire visible.
    const bag = Object.fromEntries(m.players.map((p) => [p.key, p.items.map((i) => i.id)]));
    if (this.bag) for (const p of m.players) { const old = [...(this.bag[p.key] || [])]; for (const id of bag[p.key]) { const i = old.indexOf(id); if (i >= 0) old.splice(i, 1); else c.buys.push({ t: Math.round(m.time), key: p.key, item: id }); } }
    this.bag = bag;
    if (m.time - c.lastT >= 10) {
      c.lastT = m.time;
      c.me = m.me?.key; c.myTeam = m.myTeam;
      c.players = m.players.map((p) => ({ key: p.key, champ: p.champ, team: p.team, role: p.role, spells: p.spells.map((s) => s?.key), keystone: p.keystone, k: p.k, d: p.d, a: p.a, cs: p.cs, level: p.level, vision: p.vision, items: p.items.map((i) => i.id), itemGold: p.itemGold }));
      c.snaps.push({ t: m.time, gold: m.gold, p: Object.fromEntries(m.players.map((p) => [p.key, [p.itemGold, p.level, p.cs, p.dead ? 1 : 0]])) });
      if (m.time - this.lastSave >= 30 || m.time < this.lastSave) { this.lastSave = m.time; this.#save(); }
    }
  }

  #save() { writeJson(path.join(this.dir, `${this.cur.id}.json`), this.cur); }

  finish() {
    if (!this.cur) return null;
    const c = this.cur; this.cur = null; this.bag = null; this.lastSave = 0;
    const file = path.join(this.dir, `${c.id}.json`);
    if (c.lastT < 120) { fs.rmSync(file, { force: true }); return null; } // moins de 2 min : rien à analyser
    writeJson(file, c); this.index = null;
    return c.id;
  }

  list() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter((f) => /^local-\d+\.json$/.test(f)).map((f) => readJson(path.join(this.dir, f))).filter((r) => r && r.id !== this.cur?.id && r.lastT >= 120);
  }
  /** Enregistrement lié à une partie du client. L'index évite de relire tous les fichiers à chaque appel. */
  byGame(id) {
    this.index ??= new Map(this.list().filter((r) => r.gameId).map((r) => [String(r.gameId), r.id]));
    return this.index.has(String(id)) ? this.get(this.index.get(String(id))) : null;
  }
  get(id) { return /^local-\d+$/.test(id) ? readJson(path.join(this.dir, `${id}.json`)) : null; }
}
