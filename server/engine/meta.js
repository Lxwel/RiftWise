import path from 'node:path';
import { readJson, writeJson, sum } from '../util.js';

export const ROLES = ['top', 'jungle', 'middle', 'bottom', 'utility'];
const DIVISIONS = ['I', 'II', 'III', 'IV'];
const bump = (obj, key, win) => { const e = (obj[key] ??= [0, 0]); e[0] += 1; e[1] += win ? 1 : 0; };

/**
 * Base de statistiques locale, construite à partir de vraies parties classées récupérées avec TA clé Riot.
 * Lolalytics et U.GG n'offrent pas d'API publique : plutôt que d'aspirer leurs pages, on calcule les chiffres à la source.
 */
export class MetaStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'meta.json');
    const d = readJson(this.file);
    this.data = d?.v === 1 ? d : this.#empty(null);
    this.seen = new Set(this.data.seen);
    this.job = null;
  }
  #empty(patch) { return { v: 1, patch, matches: 0, champs: {}, bans: {}, seen: [], updatedAt: null }; }
  clear() { this.data = this.#empty(null); this.seen = new Set(); this.save(); }
  save() { this.data.seen = [...this.seen].slice(-60000); writeJson(this.file, this.data); }

  /** Un nouveau patch repart de zéro : mélanger deux équilibrages fausserait les winrates. */
  ensurePatch(patch) { if (this.data.patch !== patch) { this.data = this.#empty(patch); this.seen = new Set(); } }

  addMatch(match, dd) {
    const id = match?.metadata?.matchId; const info = match?.info;
    if (!id || this.seen.has(id)) return false;
    this.seen.add(id);
    if (![420, 440].includes(info.queueId) || info.gameDuration < 900) return false;
    if (info.gameVersion.split('.').slice(0, 2).join('.') !== this.data.patch) return false;
    const ps = info.participants.map((p) => ({ p, role: p.teamPosition?.toLowerCase(), key: p.championId }));
    if (ps.some((x) => !ROLES.includes(x.role))) return false;
    for (const { p, role, key } of ps) {
      const s = (this.data.champs[`${role}:${key}`] ??= { g: 0, w: 0, vs: {}, with: {}, items: {}, boots: {}, runes: {}, spells: {} });
      s.g += 1; if (p.win) s.w += 1;
      for (const o of ps) {
        if (o.p === p) continue;
        bump(o.p.teamId === p.teamId ? s.with : s.vs, `${o.role}:${o.key}`, p.win);
      }
      for (const it of new Set([0, 1, 2, 3, 4, 5].map((i) => p[`item${i}`]))) {
        const item = dd.items[it];
        if (item?.legendary) bump(s.items, it, p.win); else if (item?.boots && item.total > 500) bump(s.boots, it, p.win);
      }
      const [a, b] = p.perks?.styles || [];
      if (a && b) {
        const st = p.perks.statPerks || {};
        const perks = [...a.selections, ...b.selections].map((x) => x.perk);
        bump(s.runes, [a.style, b.style, ...perks, st.offense, st.flex, st.defense].join(','), p.win);
      }
      bump(s.spells, [p.summoner1Id, p.summoner2Id].sort((x, y) => x - y).join(','), p.win);
    }
    for (const t of info.teams || []) for (const b of t.bans || []) if (b.championId > 0) this.data.bans[b.championId] = (this.data.bans[b.championId] || 0) + 1;
    this.data.matches += 1; this.data.updatedAt = Date.now();
    return true;
  }

  champ(role, key) { return this.data.champs[`${role}:${key}`] || null; }
  roleTotal(role) { return sum(Object.entries(this.data.champs), ([k, s]) => (k.startsWith(`${role}:`) ? s.g : 0)); }
  roleShare(key) {
    const g = Object.fromEntries(ROLES.map((r) => [r, this.champ(r, key)?.g || 0]));
    const total = sum(Object.values(g));
    return total >= 10 ? Object.fromEntries(ROLES.map((r) => [r, g[r] / total])) : null;
  }

  status() { return { patch: this.data.patch, matches: this.data.matches, updatedAt: this.data.updatedAt, running: Boolean(this.job), message: this.job?.message || this.lastMessage || null, target: this.job?.target || null }; }

  /** Collecte en tâche de fond : joueurs classés → identifiants de parties → parties. Reprend là où elle s'est arrêtée. */
  async crawl(api, dd, { target, onProgress }) {
    if (this.job) return;
    const ctrl = new AbortController();
    this.job = { ctrl, target, message: 'Recherche de joueurs' };
    this.lastMessage = null;
    const tier = api.settings.value.crawlTier;
    this.ensurePatch(dd.version.split('.').slice(0, 2).join('.'));
    const since = Math.floor(Date.now() / 1000) - 14 * 86400;
    const goal = this.data.matches + target;
    let sinceSave = 0;
    try {
      outer: for (let page = 1; page < 30; page++) {
        for (const div of DIVISIONS) {
          const entries = (await api.get('platform', `/lol/league-exp/v4/entries/RANKED_SOLO_5x5/${tier}/${div}?page=${page}`, ctrl.signal)) || [];
          if (!entries.length) continue;
          for (const e of entries.sort(() => Math.random() - 0.5).slice(0, 40)) {
            if (!e.puuid) continue;
            const ids = (await api.get('region', `/lol/match/v5/matches/by-puuid/${e.puuid}/ids?queue=420&count=10&startTime=${since}`, ctrl.signal)) || [];
            for (const id of ids) {
              if (this.seen.has(id)) continue;
              const match = await api.get('region', `/lol/match/v5/matches/${id}`, ctrl.signal);
              if (match) this.addMatch(match, dd); else this.seen.add(id);
              this.job.message = `${this.data.matches} parties analysées`;
              if (++sinceSave >= 50) { sinceSave = 0; this.save(); }
              onProgress?.();
              if (this.data.matches >= goal) break outer;
            }
          }
        }
      }
      this.lastMessage = `Collecte terminée : ${this.data.matches} parties sur le patch ${this.data.patch}.`;
    } catch (e) {
      this.lastMessage = ctrl.signal.aborted ? `Collecte arrêtée à ${this.data.matches} parties.` : e.message;
    } finally { this.save(); this.job = null; onProgress?.(); }
  }
  stop() { this.job?.ctrl.abort(); }
}
