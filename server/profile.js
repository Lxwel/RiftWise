import path from 'node:path';
import { readJson, writeJson, round1, sum } from './util.js';

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const DIV = { IV: 0, III: 1, II: 2, I: 3 };
/** Échelle continue : passer de Or I 90 LP à Platine IV 10 LP compte bien +20. */
export const absoluteLp = ({ tier, division, lp }) => { const t = TIERS.indexOf(tier); return t < 0 ? null : t >= 7 ? 2800 + lp : t * 400 + (DIV[division] ?? 0) * 100 + lp; };

/** Riot ne fournit pas d'historique de LP : l'appli relève la valeur après chaque partie classée. */
export class LpLog {
  constructor(dataDir) { this.file = path.join(dataDir, 'lp.json'); this.data = readJson(this.file, {}); }
  record(account, q) {
    const abs = absoluteLp(q); if (abs === null || !account) return false;
    const list = (this.data[account] ??= []); const last = list.at(-1); const games = q.wins + q.losses;
    if (last && last.games === games && last.abs === abs) return false;
    const point = { at: Date.now(), games, abs, tier: q.tier, division: q.division, lp: q.lp };
    if (last && last.games === games) list[list.length - 1] = point; else list.push(point); // LP crédités avec un léger retard
    this.data[account] = list.slice(-300); writeJson(this.file, this.data);
    return true;
  }
  view(account) {
    const l = this.data[account] || [];
    const back = l.length > 1 ? l[Math.max(0, l.length - 6)] : null;
    return { points: l.slice(-31), change: back ? l.at(-1).abs - back.abs : null, over: back ? l.at(-1).games - back.games : 0 };
  }
}

const avg = (l, f) => (l.length ? sum(l, f) / l.length : 0);
const block = (l) => {
  const min = sum(l, (m) => m.duration) / 60 || 1;
  return { games: l.length, wins: l.filter((m) => m.win).length, k: round1(avg(l, (m) => m.k)), d: round1(avg(l, (m) => m.d)), a: round1(avg(l, (m) => m.a)), kda: Math.round(((sum(l, (m) => m.k + m.a)) / Math.max(1, sum(l, (m) => m.d))) * 100) / 100, cs: round1(sum(l, (m) => m.cs) / min), vision: round1(sum(l, (m) => m.vision || 0) / min) };
};

/** Chiffres de l'accueil, calculés sur les parties de la Faille terminées normalement (les refaites sont ignorées). */
export function homeStats(matches, count = 10) {
  const l = matches.filter((m) => m.map === 11 && m.duration >= 600 && m.win !== null && m.win !== undefined);
  const now = l.slice(0, count); const before = l.slice(count, count * 2);
  const champs = {};
  for (const m of now) (champs[m.champ?.key] ??= []).push(m);
  const cur = block(now); const prev = before.length >= 5 ? block(before) : null;
  return {
    ...cur, delta: prev && { cs: round1(cur.cs - prev.cs), vision: round1(cur.vision - prev.vision) },
    pool: Object.values(champs).map((x) => ({ champ: x[0].champ, ...block(x) })).sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 4),
    series: [...now].reverse().map((m) => ({ date: m.date, win: m.win, champ: m.champ, cs: round1(m.cs / (m.duration / 60)), vision: round1((m.vision || 0) / (m.duration / 60)) })),
  };
}
