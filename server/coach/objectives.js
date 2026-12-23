import { dist, EPIC, PIT } from './context.js';
import { mmss, signed, sum } from '../util.js';
import { DRAKES } from '../engine/objectives.js';

const NAME = { dragon: 'Dragon', baron: 'Baron Nashor', herald: 'Héraut', grub: 'Larves du Néant' };
const WEIGHT = { dragon: 900, baron: 2200, herald: 700, grub: 500 };

export function analyzeObjectives(c, teamDiff) {
  const { me, M } = c; const out = []; const drakes = { 100: 0, 200: 0 };
  for (const e of M.events.filter((x) => EPIC.includes(x.type) && x.team)) {
    const prev = out.at(-1);
    if (e.type === 'grub' && prev?.type === 'grub' && prev.ours === c.mine(e) && e.t - prev.t < 60) { prev.n += 1; continue; }
    if (e.type === 'dragon' && e.sub !== 'Elder') drakes[e.team] += 1;
    const t = e.t; const ours = c.mine(e); const living = c.aliveAt(me.id, t - 3);
    const up = c.alive(c.allies, t - 5); const down = c.alive(c.foes, t - 5);
    const p = c.posAt(me.id, t); const p45 = c.posAt(me.id, t - 45);
    const involved = e.killer === me.id || e.assists.includes(me.id);
    const present = involved || (living && p && dist(p, PIT[e.type]) < 3600);
    const early = p45 ? c.aliveAt(me.id, t - 45) && dist(p45, PIT[e.type]) < 4500 : null;
    const shop = c.shops.find((s) => !s.afterDeath && s.t >= t - 50 && s.t <= t + 5) || null;
    const died = c.deathsOf[me.id].find((d) => d.from < t && d.from > t - 70 && d.to + 20 > t) || null;
    const wards = c.has.wards ? c.wards.filter((w) => w.who === me.id && w.t >= t - 90 && w.t <= t).length : null;
    const trade = M.events.filter((x) => c.mine(x) && x !== e && (x.type === 'tower' || x.type === 'inhib' || (EPIC.includes(x.type) && PIT[x.type].x !== PIT[e.type].x)) && Math.abs(x.t - t) <= 60);
    // Un échange n'est bon que s'il vaut à peu près ce qui est cédé : une tour ne compense pas un Baron.
    const value = sum(trade, (x) => ({ tower: 650, inhib: 900 })[x.type] || WEIGHT[x.type] || 0); const fair = value >= WEIGHT[e.type] * 0.6;
    const comp = trade.map((x) => (x.type === 'tower' ? 'une tour' : x.type === 'inhib' ? 'un inhibiteur' : NAME[x.type]));
    const swing = Math.round(teamDiff(Math.min(t + 120, M.duration)) - teamDiff(Math.max(0, t - 5)));
    let verdict; let key = null; let good = null; let text;
    if (ours) {
      verdict = 'Pris'; good = present ? true : null;
      text = present ? `Tu étais présent${early ? ', et en place 45 s avant' : ''}.` : living ? 'Pris sans toi. Utile seulement si tu gagnais autre chose au même moment.' : 'Pris pendant ta mort.';
    } else if (died) { verdict = 'Mort avant l\'objectif'; good = false; text = `Mort à ${mmss(died.from)}, tu ne pouvais pas contester. La fiche de cette mort est dans l'onglet Morts.`; } else if (up < down) {
      good = fair ? true : null; verdict = fair ? 'Bien échangé' : 'Cédé en infériorité';
      text = comp.length ? `À ${up} contre ${down}, ton équipe a pris ${comp[0]} en échange${fair ? '. Bonne lecture' : ', ce qui ne compense pas tout'}.` : `À ${up} contre ${down}, contester était risqué, mais rien n'a été pris ailleurs.`;
      if (!comp.length) key = 'give';
    } else if (!living) { verdict = 'Cédé pendant ta mort'; text = `À ${up} contre ${down}.`; } else if (shop) { verdict = 'Rappel mal placé'; key = 'recall'; good = false; text = `Tu passes à la boutique à ${mmss(shop.t)}, ${Math.max(0, Math.round(t - shop.t))} s avant la prise. Ce retour devait se faire une minute plus tôt.`; } else if (present === false && p) {
      verdict = fair ? 'Échangé' : comp.length ? 'Échange défavorable' : 'Rotation tardive'; good = fair ? true : comp.length ? null : false; key = comp.length ? null : 'absent';
      text = comp.length ? `Tu étais loin. Ton équipe a pris ${comp[0]}${fair ? ' en échange' : ', ce qui vaut nettement moins'}.` : `À ${up} contre ${down}, l'objectif était contestable et tu étais encore loin.`;
    } else if (present) { verdict = 'Contesté et perdu'; text = `À ${up} contre ${down}. La présence y était : la différence se joue sur la vision et l'ordre d'arrivée.`; } else { verdict = 'Cédé'; text = 'Ta position n\'est pas connue sur cette source : pas de jugement.'; }
    const after = [];
    if (e.type === 'dragon' && e.sub !== 'Elder') after.push(`dragons ${drakes[me.team]} à ${drakes[300 - me.team]}`);
    if (Math.abs(swing) >= 600) after.push(`écart d'or ${signed(swing)} dans les deux minutes`);
    out.push({ t, type: e.type, n: 1, name: e.type === 'dragon' && e.sub ? `Dragon ${DRAKES[e.sub]}` : NAME[e.type], ours, present: Boolean(present), early, up, down, wards, verdict, key, good, text, after: after.join(', '), weight: WEIGHT[e.type] });
  }
  const judged = out.filter((o) => o.good !== null);
  return { list: out, prep: judged.length >= 2 ? judged.filter((o) => o.good).length / judged.length : null, lostWeight: sum(out.filter((o) => o.good === false), (o) => o.weight) };
}
