import path from 'node:path';
import { readJson, writeJson, sleep } from '../util.js';
import { shrink } from './draft.js';
import { clearFromTimeline } from './pathing.js';

const DAY = 86400000;
const FORMAT = 2; // 2 : premier tour de jungle ajouté. Les fiches plus anciennes restent lisibles et sont refaites.
export const RULES = { players: 1500, points: 150000, mains: 6, gamesEach: 20, days: 30, enough: 45, timelines: 14, jungleTimelines: 24, indexDays: 21, buildDays: 4 };
const KEYS = { 1: 'A', 2: 'Z', 3: 'E', 4: 'R' }; // touches d'un clavier français
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const count = (map, key, win) => { const e = (map[key] ??= [0, 0]); e[0] += 1; e[1] += win ? 1 : 0; };

/** Une partie d'un main, réduite à ce qui sert au build. */
export function compact(match, puuid, champKey, who) {
  const i = match?.info; const p = i?.participants?.find((x) => x.puuid === puuid);
  if (!p || p.championId !== champKey || i.gameDuration < 900 || i.queueId !== 420) return null;
  const [a, b] = p.perks?.styles || []; const st = p.perks?.statPerks || {};
  return { id: match.metadata.matchId, pid: p.participantId ?? i.participants.indexOf(p) + 1, who, w: p.win ? 1 : 0, role: p.teamPosition?.toLowerCase() || null, patch: i.gameVersion.split('.').slice(0, 2).join('.'), at: i.gameCreation || 0,
    rune: a && b ? [a.style, b.style, ...a.selections.map((x) => x.perk), ...b.selections.map((x) => x.perk), st.offense, st.flex, st.defense] : null,
    items: [0, 1, 2, 3, 4, 5].map((n) => p[`item${n}`]).filter(Boolean), spells: [p.summoner1Id, p.summoner2Id].sort((x, y) => x - y) };
}

/** Ordre d'achat, objets de départ et ordre des compétences, lus dans la chronologie. */
export function timing(timeline, pid) {
  const ev = (timeline?.info?.frames || []).flatMap((f) => f.events || []).filter((e) => e.participantId === pid);
  const buys = []; for (const e of ev) { if (e.type === 'ITEM_PURCHASED') buys.push([e.itemId, Math.round(e.timestamp / 1000)]); if (e.type === 'ITEM_UNDO') { const i = buys.map((b) => b[0]).lastIndexOf(e.beforeId); if (i >= 0) buys.splice(i, 1); } }
  const n = { 1: 0, 2: 0, 3: 0 }; const max = []; const first = [];
  for (const e of ev.filter((x) => x.type === 'SKILL_LEVEL_UP' && x.levelUpType !== 'EVOLVE')) { if (first.length < 3) first.push(e.skillSlot); if (n[e.skillSlot] !== undefined && ++n[e.skillSlot] === 5) max.push(e.skillSlot); }
  const rest = [1, 2, 3].filter((s) => !max.includes(s)).sort((a, b) => n[b] - n[a]);
  return { clear: clearFromTimeline(timeline, pid, pid <= 5 ? 100 : 200), buys, start: buys.filter((b) => b[1] <= 90).map((b) => b[0]), max: ev.some((e) => e.type === 'SKILL_LEVEL_UP') ? [...max, ...rest] : null, first };
}

/** Pages de runes les plus fiables, et les objets joués AVEC chacune. */
export function summarize(games, role, dd) {
  let list = games.filter((g) => g.role === role && g.rune); const other = list.length < 8;
  if (other) list = games.filter((g) => g.rune); // trop peu à ce poste : on prend tous les postes, et on le dit
  if (list.length < 5) return null;
  const base = shrink([list.length, list.reduce((s, g) => s + g.w, 0)], 0.5, 40);
  const byKey = {}; for (const g of list) (byKey[g.rune[2]] ??= []).push(g);
  const most = (l, get, min = 2) => { const m = {}; for (const g of l) for (const k of get(g)) count(m, k, g.w); return Object.entries(m).filter(([, v]) => v[0] >= min).map(([k, v]) => ({ k, games: v[0], rate: v[0] / l.length, win: shrink(v, base, 20) })); };
  const item = (x, times) => ({ id: Number(x.k), name: dd.items[x.k]?.name, total: dd.items[x.k]?.total, rate: x.rate, win: x.win, games: x.games, at: times?.[x.k] ? median(times[x.k]) : null });
  const pages = Object.values(byKey).filter((l) => l.length >= Math.min(4, Math.ceil(list.length * 0.1) + 2)).map((l) => {
    const page = most(l, (g) => [g.rune.join(',')], 1).sort((a, b) => b.games - a.games || b.win - a.win)[0];
    const timed = l.filter((g) => g.t); const times = {}; for (const g of timed) for (const [id, t] of g.t.buys) if (dd.items[id]?.legendary || dd.items[id]?.boots) (times[id] ??= []).push(t);
    const full = most(l, (g) => new Set(g.items.filter((i) => dd.items[i]?.legendary))).sort((a, b) => b.rate - a.rate || b.win - a.win);
    const core = full.slice(0, 3).map((x) => item(x, times)).sort((a, b) => (a.at ?? 1e9) - (b.at ?? 1e9));
    const start = most(timed.filter((g) => g.t.start.length), (g) => [[...g.t.start].sort((a, b) => a - b).join(',')], 1).sort((a, b) => b.games - a.games)[0];
    const max = most(timed.filter((g) => g.t.max), (g) => [g.t.max.join(',')], 1).sort((a, b) => b.games - a.games)[0];
    const [primary, secondary, ...perks] = page.k.split(',').map(Number); const wins = l.reduce((s, g) => s + g.w, 0);
    return { primary, secondary, perks, games: l.length, win: shrink([l.length, wins], base, 20), players: new Set(l.map((g) => g.who)).size, source: 'mains',
      core, boots: most(l, (g) => new Set(g.items.filter((i) => dd.items[i]?.boots && dd.items[i].total > 500))).sort((a, b) => b.rate - a.rate).slice(0, 2).map((x) => item(x, times)), next: full.slice(3, 8).map((x) => item(x, times)),
      spells: most(l, (g) => [g.spells.join(',')], 1).sort((a, b) => b.games - a.games).slice(0, 1).map((x) => x.k.split(',').map((s) => dd.summoner(s)).filter(Boolean))[0] || [],
      start: start ? Object.entries(start.k.split(',').reduce((m, i) => ({ ...m, [i]: (m[i] || 0) + 1 }), {})).map(([i, n]) => ({ id: Number(i), n, name: dd.items[i]?.name || '' })) : [], skills: max ? max.k.split(',').map((s) => KEYS[s]) : null };
  }).sort((a, b) => b.win * Math.min(1, b.games / 12) - a.win * Math.min(1, a.games / 12)).slice(0, 3);
  return pages.length ? { pages, games: list.length, players: new Set(list.map((g) => g.who)).size, patches: [...new Set(list.map((g) => g.patch))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })), otherRole: other } : null;
}

/**
 * Builds des meilleurs mains, à partir des API officielles : haut du classement → maîtrises → parties récentes du champion.
 * Aucun pseudo n'est lu ni affiché : seules des moyennes sortent d'ici.
 */
export class MainsStore {
  constructor(dataDir) { this.file = path.join(dataDir, 'mains.json'); const d = readJson(this.file); this.data = d?.v === 1 ? d : this.#empty(); this.queue = []; this.job = null; this.message = null; }
  #empty(platform = null) { return { v: 1, platform, ladder: [], done: 0, at: 0, index: {}, champs: {} }; }
  save() { writeJson(this.file, this.data); }
  games(champ) { return this.data.champs[champ]?.games || []; }
  fresh(champ) { const c = this.data.champs[champ]; return Boolean(c && c.v === FORMAT && Date.now() - c.at < RULES.buildDays * DAY); }
  status() { return { running: Boolean(this.job), step: this.job?.step || null, champ: this.job?.champ || null, scanned: this.data.done, ladder: this.data.ladder.length, champs: Object.values(this.data.champs).filter((c) => c.games.length >= 5).length, message: this.message }; }

  /** `urgent` : champion que le joueur vient de choisir, traité avant tout le reste. */
  want(champ, urgent = false) { if (this.fresh(champ)) return; this.queue = this.queue.filter((x) => x !== champ); if (urgent) this.queue.unshift(champ); else this.queue.push(champ); }

  async #ladder(api, signal) {
    const d = this.data; const out = [];
    for (const l of ['challenger', 'grandmaster', 'master']) { const r = await api.get('platform', `/lol/league/v4/${l}leagues/by-queue/RANKED_SOLO_5x5`, signal); out.push(...(r?.entries || []).filter((e) => e.puuid).sort((a, b) => b.leaguePoints - a.leaguePoints)); if (out.length >= RULES.players) break; }
    Object.assign(d, { ladder: out.slice(0, RULES.players).map((e) => e.puuid), done: 0, at: Date.now(), index: {} });
  }

  async #scan(api, signal) { // un joueur classé de plus dans l'index des mains
    const d = this.data; const rank = d.done; const puuid = d.ladder[rank];
    const top = await api.get('platform', `/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top?count=3`, signal);
    for (const m of top || []) if (m.championPoints >= RULES.points) (d.index[m.championId] ??= []).push({ p: puuid, r: rank });
    d.done += 1;
  }

  async #collect(api, champ, signal, tick) {
    const mains = (this.data.index[champ] || []).slice(0, RULES.mains); const games = []; const start = Math.floor((Date.now() - RULES.days * DAY) / 1000);
    for (const [who, m] of mains.entries()) {
      const ids = (await api.get('region', `/lol/match/v5/matches/by-puuid/${m.p}/ids?queue=420&count=${RULES.gamesEach}&startTime=${start}`, signal)) || [];
      for (const id of ids) { if (games.some((g) => g.id === id)) continue; const g = compact(await api.get('region', `/lol/match/v5/matches/${id}`, signal), m.p, champ, who); if (g) games.push(g); tick(); if (games.length >= RULES.enough) break; }
      if (games.length >= RULES.enough) break;
    }
    // La chronologie coûte une requête de plus par partie : on en lit quelques-unes, réparties entre les joueurs.
    const seen = {}; const pick = games.map((g) => ({ g, k: (seen[g.who] = (seen[g.who] || 0) + 1) })).sort((a, b) => a.k - b.k).slice(0, games.filter((g) => g.role === 'jungle').length > games.length / 2 ? RULES.jungleTimelines : RULES.timelines);
    for (const { g } of pick) { g.t = timing(await api.get('region', `/lol/match/v5/matches/${g.id}/timeline`, signal), g.pid); tick(); }
    this.data.champs[champ] = { v: FORMAT, at: Date.now(), mains: mains.length, games };
  }

  /** Tourne en fond. Traite un champion dès qu'il a assez de mains connus, sinon continue à parcourir le classement. */
  async run(api, { onProgress = () => {}, pause = () => false } = {}) {
    if (this.job) return; const ctrl = new AbortController(); this.job = { ctrl, step: 'classement', champ: null }; this.message = null; const { signal } = ctrl; let last = 0; let n = 0;
    const tick = () => { if (Date.now() - last > 900) { last = Date.now(); onProgress(); } };
    try {
      const platform = api.settings.value.platform;
      if (this.data.platform !== platform) this.data = this.#empty(platform);
      if (!this.data.ladder.length || Date.now() - this.data.at > RULES.indexDays * DAY) await this.#ladder(api, signal);
      for (;;) {
        if (signal.aborted) throw new Error('Arrêté');
        while (pause()) await sleep(3000, signal);
        const all = this.data.done >= this.data.ladder.length; const ready = this.queue.find((c) => all || (this.data.index[c]?.length || 0) >= 4);
        if (ready !== undefined) { this.queue = this.queue.filter((c) => c !== ready); Object.assign(this.job, { step: 'parties', champ: ready }); onProgress(); await this.#collect(api, ready, signal, tick); this.save(); onProgress(); } else if (!all) { Object.assign(this.job, { step: 'classement', champ: null }); await this.#scan(api, signal); if (++n % 50 === 0) this.save(); tick(); } else break;
      }
    } catch (e) {
      if (e.status === 400) { this.data = this.#empty(); this.message = 'Nouvelle clé détectée : la liste des mains est reconstruite.'; } // les identifiants de joueurs dépendent de la clé
      else if (!signal.aborted) this.message = e.message;
    } finally { this.save(); this.job = null; onProgress(); }
  }
  stop() { this.job?.ctrl.abort(); }
}
