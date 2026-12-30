import { dist } from './context.js';

const GAIN = { tower: 'tour', inhib: 'inhibiteur', dragon: 'Dragon', baron: 'Baron', herald: 'Héraut', grub: 'Larves' };

/** Combats d'équipe : kills proches dans le temps et l'espace, avec au moins trois kills ou six joueurs impliqués. */
export function analyzeFights(c, targets) {
  const groups = [];
  for (const k of c.kills) {
    const g = groups.at(-1); const last = g?.at(-1);
    if (last && k.t - last.t <= 18 && (last.x === undefined || dist(last, k) < 4500)) g.push(k); else groups.push([k]);
  }
  const { me } = c; const top = targets[0]?.champ.key;
  return groups.map((g) => {
    const ids = new Set(g.flatMap((k) => [k.killer, k.victim, ...k.assists]).filter(Boolean));
    if (g.length < 3 && ids.size < 6) return null;
    const t = g[0].t; const end = g.at(-1).t; const at = { x: g[0].x, y: g[0].y };
    const na = c.near(c.allies, at, t - 1, 3200); const nf = c.near(c.foes, at, t - 1, 3200);
    const count = (team, n) => new Set([...(n?.ids || []), ...[...ids].filter((i) => c.byId[i]?.team === team)]).size;
    const us = count(me.team, na); const them = count(300 - me.team, nf);
    const wonK = g.filter((k) => c.mine(k)).length; const lostK = g.length - wonK;
    const mineIn = ids.has(me.id) || na?.ids.includes(me.id) || false;
    const myDeath = g.find((k) => k.victim === me.id); const first = myDeath === g[0];
    const myKills = g.filter((k) => c.mine(k) && (k.killer === me.id || k.assists.includes(me.id)));
    const gains = [...new Set(c.M.events.filter((e) => GAIN[e.type] && c.mine(e) === (wonK > lostK) && e.t >= t && e.t <= end + 50).map((e) => GAIN[e.type]))];
    const notes = [];
    if (mineIn && them >= us + 2) notes.push(`Engagé à environ ${us} contre ${them}.`);
    if (first) notes.push('Tu es la première victime.');
    if (mineIn && myKills.length && c.byId[myKills[0].victim]?.champ.key === top) notes.push(`Bonne cible : ${targets[0].champ.name} était leur menace principale.`);
    if (!mineIn) notes.push(c.aliveAt(me.id, t) ? 'Tu n\'y étais pas, alors que tu étais en vie.' : 'Tu étais mort à ce moment-là.');
    const result = wonK > lostK ? 'Gagné' : wonK < lostK ? 'Perdu' : 'Équilibré';
    if (gains.length) notes.push(wonK > lostK ? `Suivi de : ${gains.join(', ')}.` : `L'adversaire enchaîne : ${gains.join(', ')}.`); else if (wonK >= lostK + 2) notes.push('Rien n\'a été pris derrière.');
    const oppIn = Boolean(c.opp) && (ids.has(c.opp.id) || nf?.ids.includes(c.opp.id) || false);
    return { t, end, foesIn: [...new Set([...(nf?.ids || []), ...[...ids].filter((i) => c.byId[i]?.team === 300 - me.team)])], us, them, wonK, lostK, mineIn, oppIn, oppBad: oppIn && (g[0].victim === c.opp.id || (us >= them + 2 && wonK > lostK)), died: Boolean(myDeath), first, result, gains, notes, good: !mineIn ? null : them >= us + 2 ? wonK > lostK : wonK > lostK ? true : null, approx: !na || Math.min(na.sure, nf.sure) < 0.5, outnumbered: mineIn && them >= us + 2 && lostK > wonK };
  }).filter(Boolean);
}
