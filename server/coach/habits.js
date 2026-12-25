import { ERRORS, confLabel } from './taxonomy.js';
import { round1, sum } from '../util.js';

export const PERIODS = [10, 20, 50, 100];
const METRICS = [
  ['index', 'Indice de décision', '', 'high'], ['avoidable', 'Morts évitables', '', 'low'], ['prep', 'Objectifs bien gérés', ' %', 'high'],
  ['cs', 'Sbires par minute', '', 'high'], ['vision', 'Vision par minute', '', 'high'], ['kp', 'Participation aux éliminations', ' %', 'high'],
];
const mean = (l, key) => { const v = l.map((g) => g.metrics?.[key]).filter((x) => x !== null && x !== undefined); return v.length >= Math.min(3, l.length) && v.length ? round1(sum(v) / v.length) : null; };
/** Indice d'une période : toutes les situations jugées ensemble, pas une moyenne de petites moyennes. */
const poolIndex = (l) => { const j = sum(l, (g) => g.metrics?.judged || 0); return j >= 15 ? Math.round((sum(l, (g) => g.metrics?.good || 0) / j) * 100) : null; };

const DEATHS = { overextend: 'surviennent seul, côté adverse', ambush: 'viennent d\'une attaque à plusieurs sans allié proche', badfight: 'viennent d\'un combat en infériorité', position: 'te font tomber en premier dans un combat groupé', beforeObj: 'offrent un objectif', blind: 'surviennent sur la rivière ou côté adverse, sans balise posée par toi dans les 3 minutes d\'avant', gold: 'arrivent avec plus de 1 300 or en poche' };
/** Part réelle de tes morts, sur toute la période. Rien sous dix morts. */
function share(key, hits, now) { const all = sum(now, (g) => g.me?.d || 0); if (!DEATHS[key] || all < 10) return null; const v = sum(hits, (h) => h.count) / all; return { value: v, text: `${Math.round(v * 100)} % de tes ${all} morts ${DEATHS[key]}.` }; }

/** `games` : analyses de la plus récente à la plus ancienne. */
export function habits(games, period) {
  const now = games.slice(0, period); const prev = games.slice(period, period * 2);
  const errs = (g) => [...(g.findings || []), ...(g.minor || [])];
  const list = Object.keys(ERRORS).map((key) => {
    const hits = now.map((g) => errs(g).find((e) => e.key === key)).filter(Boolean); if (!hits.length) return null;
    const before = prev.map((g) => errs(g).find((e) => e.key === key)).filter(Boolean);
    const rate = hits.length / now.length; const cost = sum(hits, (h) => h.cost); const conf = sum(hits, (h) => h.conf) / hits.length;
    // Comparer exige assez de parties des deux côtés ; sinon on ne prétend pas voir une tendance.
    let trend = null; let prevRate = null;
    if (prev.length >= 5 && now.length >= 5) { prevRate = before.length / prev.length; const d = rate - prevRate; const need = now.length >= 20 && prev.length >= 20 ? 0.12 : 0.2; trend = d <= -need ? 'baisse' : d >= need ? 'hausse' : 'stable'; }
    return { key, title: ERRORS[key].title, cat: ERRORS[key].cat, severity: ERRORS[key].severity, games: hits.length, of: now.length, rate, times: sum(hits, (h) => h.count), cost, perGame: Math.round(cost / now.length), conf, confidence: confLabel(conf), evidence: hits[0].evidence, share: share(key, hits, now), last: hits[0], prevRate, trend, weight: rate * ERRORS[key].severity * (0.5 + conf) * Math.sqrt(cost / hits.length / 500) };
  }).filter(Boolean).sort((a, b) => b.weight - a.weight);
  const solved = prev.length >= 5 && now.length >= 5 ? Object.keys(ERRORS).map((key) => { const p = prev.filter((g) => errs(g).some((e) => e.key === key)).length / prev.length; const q = now.filter((g) => errs(g).some((e) => e.key === key)).length / now.length; return p >= 0.4 && q <= 0.1 ? { key, title: ERRORS[key].title, from: p, to: q } : null; }).filter(Boolean) : [];
  const metrics = METRICS.map(([key, label, unit, better]) => ({ key, label, unit, better, now: key === 'index' ? poolIndex(now) : mean(now, key), prev: prev.length >= 5 ? (key === 'index' ? poolIndex(prev) : mean(prev, key)) : null }));
  return { period, games: now.length, prevGames: prev.length, wins: now.filter((g) => g.win).length, judged: sum(now, (g) => g.metrics?.judged || 0), metrics, habits: list, solved,
    // Une priorité doit revenir : présente dans au moins 30 % des parties, et au moins deux fois.
    priorities: list.filter((h) => h.games >= Math.min(2, now.length) && h.rate >= 0.3).slice(0, 3),
    points: { now: point(now), prev: point(prev) } };
}
const point = (l) => [...l].reverse().map((g) => ({ id: g.id, date: g.date, champ: g.me.champ, win: g.win, cs: g.metrics?.cs ?? null, vision: g.metrics?.vision ?? null, avoidable: g.metrics?.avoidable ?? null, index: g.metrics?.index ?? null, prep: g.metrics?.prep ?? null, kp: g.metrics?.kp ?? null }));
