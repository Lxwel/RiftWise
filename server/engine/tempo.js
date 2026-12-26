import { readFileSync } from 'node:fs';
import { sum } from '../util.js';

/**
 * Quand chaque champion est fort, et quelles voies sont difficiles à ganker. Établi avant la partie, à partir des champions.
 *
 * Riot interdit les alertes de pic de puissance (« X vient de passer niveau 6 »). Ces repères sont donc fixes : le même texte
 * du début à la fin, jamais déclenché par un niveau, un objet ou l'heure. Fiches écrites à la main, pas des statistiques.
 */
const C = JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8'));
const has = (k, c) => C[k].includes(c.id);
const WHEN = ['avant 14:00', 'de 14:00 à 25:00', 'après 25:00']; const WORD = { 1: 'creux', 2: 'correct', 3: 'pic' };
const ref = (c) => ({ key: Number(c.key), id: c.id, name: c.name });

/** [début, milieu, fin], de 1 à 3. null pour un champion hors fiche. */
export const power = (c) => (c && C.power[c.id] ? [...C.power[c.id]].map(Number) : null);
export function powerText(c) {
  const p = power(c); if (!p) return null; const parts = []; for (let i = 0; i < 3; i++) { if (parts.at(-1)?.v === p[i]) parts.at(-1).to = i; else parts.push({ v: p[i], from: i, to: i }); }
  const span = (x) => (x.from === x.to ? WHEN[x.from] : x.from === 0 && x.to === 2 ? 'toute la partie' : x.from === 0 ? 'avant 25:00' : 'après 14:00');
  return parts.map((x) => `${WORD[x.v]} ${span(x)}`).join(', ');
}

/** Difficulté d'un gank sur une voie : les adversaires qu'on y trouve et l'aide que ton allié peut donner. */
export function gankOdds(allies, foes) {
  if (!foes.length) return null; const why = []; let v = 0;
  for (const c of foes) {
    const n = foes.length; const trap = C.trap[c.id]; const p = power(c);
    if (trap) { v += 1 / n; why.push(`${c.name} ${trap}.`); }
    if (has('mobile', c)) { v += 0.7 / n; if (!trap) why.push(`${c.name} s'échappe facilement.`); } else if (has('immobile', c)) { v -= 0.8 / n; if (!trap) why.push(`${c.name} n'a pas de dash.`); }
    if (has('tough', c)) { v += 0.6 / n; if (!trap) why.push(`${c.name} encaisse beaucoup.`); }
    if (p?.[0] === 3) v += 0.3 / n;
  }
  const cc = allies.filter((c) => has('setup', c)); if (cc.length) { v -= 0.5; why.push(`${cc.map((c) => c.name).join(' et ')} peut bloquer la cible.`.replace(/( et .*) peut/, '$1 peuvent')); } else if (allies.length) v += 0.3;
  const key = v >= 1.3 ? 'very' : v >= 0.55 ? 'hard' : v <= -0.35 ? 'easy' : 'ok';
  // Le meilleur moment : la phase où les adversaires de la voie sont le plus faibles, si elle se détache.
  const ps = foes.map(power).filter(Boolean); let window = null;
  if (ps.length === foes.length) { const m = [0, 1, 2].map((i) => sum(ps, (p) => p[i]) / ps.length); const at = (v) => foes.filter((c) => power(c)[0] === v).map((c) => c.name).join(' et '); if (m[0] <= 1.5) window = `Vas-y tôt : ${at(1)} en creux avant 14:00.`; else if (m[0] >= 2.5) window = `${at(3)} au pic avant 14:00 : n'entre qu'à coup sûr.`; }
  return { key, label: { very: 'Très difficile à ganker', hard: 'Difficile à ganker', ok: 'Gank possible', easy: 'Facile à ganker' }[key], why: why.slice(0, 3), window };
}

const DO = {
  JUNGLE: { 1: 'Creux : camps et ganks sûrs seulement, pas de duel.', 2: 'Correct : prends les combats où vous êtes plus nombreux.', 3: 'Pic : c\'est là que tes ganks et tes combats rapportent le plus.' },
  other: { 1: 'Creux : prends tes sbires et évite les échanges longs.', 2: 'Correct : combats avec un allié à côté.', 3: 'Pic : cherche le combat et prends des tours.' },
};
/** @param record [{ long: boolean, games, wins }] tes propres parties avec ce champion */
export function tempo({ me, role, ally, foe, record = null }) {
  const p = power(me); const all = (t) => Object.values(t).filter(Boolean); const mean = (t) => { const l = all(t).map(power).filter(Boolean); return l.length >= 4 ? [0, 1, 2].map((i) => sum(l, (x) => x[i]) / l.length) : null; };
  const us = mean(ally); const them = mean(foe); let team = null;
  if (us && them) {
    const d = us.map((x, i) => x - them[i]); const best = d.indexOf(Math.max(...d)); const worst = d.indexOf(Math.min(...d));
    team = d[best] >= 0.35 && d[best] - d[worst] >= 0.4 ? { phase: best, text: [`Votre équipe est plus forte ${WHEN[0]} : accélère, prends des tours avant que ça s'inverse.`, `Votre équipe est plus forte ${WHEN[1]} : garde l'égalité au début, puis force les objectifs.`, `Votre équipe est plus forte ${WHEN[2]} : fais durer, sans donner de combats perdus d'avance.`][best] } : { phase: null, text: 'Les deux équipes montent au même rythme : aucune n\'a intérêt à attendre.' };
  }
  const long = record?.find((r) => r.long); const short = record?.find((r) => !r.long);
  return {
    me: p && { champ: ref(me), power: p, text: powerText(me), six: C.jungle.six.includes(me.id), steps: p.map((v, i) => ({ when: WHEN[i], v, do: (DO[role] || DO.other)[v] })) },
    foes: Object.entries(foe).filter(([, c]) => c && power(c)).map(([r, c]) => ({ role: r, champ: ref(c), power: power(c) })),
    team, mine: long?.games >= 5 && short?.games >= 5 ? { short: { games: short.games, wins: short.wins }, long: { games: long.games, wins: long.wins } } : null,
  };
}
