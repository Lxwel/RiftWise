import { confLabel, DEATH_CATS } from './taxonomy.js';
import { depth, dist, EPIC, zone } from './context.js';
import { mmss, kGold } from '../util.js';

const EPIC_NAME = { dragon: 'le Dragon', baron: 'le Baron', herald: 'le Héraut', grub: 'les Larves' };
const GAIN = { tower: 'une tour', inhib: 'un inhibiteur', ...EPIC_NAME };

/**
 * Une fiche par mort. Règle de base : sans éléments suffisants, la mort reste « non jugée »
 * et ne compte ni dans les erreurs, ni dans l'indice de décision.
 */
export function analyzeDeaths(c) {
  const { me, kills } = c;
  return kills.filter((k) => k.victim === me.id).map((k) => {
    const here = { x: k.x, y: k.y }; const known = c.has.positions && k.x !== undefined; const t = k.t;
    const attackers = (k.killer ? 1 : 0) + k.assists.length;
    const al = known ? c.near(c.allies.filter((p) => p.id !== me.id), here, t - 2) : null;
    const en = known ? c.near(c.foes, here, t - 2) : null;
    // Les auteurs du kill étaient forcément là, quoi que dise l'interpolation.
    const foes = en ? new Set([...en.ids, k.killer, ...k.assists].filter(Boolean)).size : attackers;
    const allies = al ? al.ids.length : null;
    const aliveUs = c.alive(c.allies, t - 1); const aliveThem = c.alive(c.foes, t - 1);
    const around = kills.filter((o) => o !== k && Math.abs(o.t - t) <= 14 && (!known || dist(o, here) < 3200));
    const fight = around.some((o) => c.mine(o)) || around.length >= 2;
    const first = fight && !around.some((o) => o.t < t);
    const back = c.deathsOf[me.id].find((d) => d.from === t)?.to ?? t + 30;
    const lost = c.M.events.find((e) => EPIC.includes(e.type) && !c.mine(e) && e.t > t && e.t <= Math.max(t + 45, back + 12));
    const gained = c.M.events.find((e) => c.mine(e) && GAIN[e.type] && e.t >= t - 6 && e.t <= t + 35);
    const next = c.objectives(t).filter((o) => o.state === 'up' || (o.state === 'soon' && o.in <= 75))[0] || null;
    const gold = c.cur(t); const deep = known ? depth(here, me.team) : null;
    const wards = c.has.wards ? { mine: c.wards.filter((w) => w.who === me.id && w.t > t - 180 && w.t <= t).length, team: c.wards.filter((w) => c.byId[w.who]?.team === me.team && w.t > t - 120 && w.t <= t).length } : null;
    const junglerIn = [k.killer, ...k.assists].some((id) => c.byId[id]?.role === 'jungle') && me.role !== 'jungle';
    const short = allies !== null && foes >= allies + 1 + 2; // au moins deux de moins, toi compris

    const W = { tower: 650, inhib: 900, dragon: 900, baron: 2200, herald: 700, grub: 500 };
    // Dernier debout d'un combat d'équipe perdu : l'erreur est collective, on ne l'attribue pas à cette mort.
    const collapse = around.filter((o) => !c.mine(o) && o.t <= t).length >= 2;
    let cat = 'unclear'; let conf = 0.3; let cause; let better; const why = [];
    if (lost && !fight && !collapse && (!gained || W[gained.type] < W[lost.type] * 0.6)) {
      cat = 'beforeObj'; conf = gained ? 0.55 : 0.75;
      cause = `Ta mort laisse ${EPIC_NAME[lost.type]} à l'adversaire ${Math.round(lost.t - t)} s plus tard, à ${aliveUs - 1} contre ${aliveThem}.`;
      better = 'Dans la minute avant un objectif, renonce à la dernière vague ou au duel : arriver vivant vaut plus que ce que tu pouvais gagner ici.';
      why.push('objectif pris pendant ton temps de réapparition');
    } else if (gained && !(lost && W[gained.type] < W[lost.type] * 0.6)) {
      cat = 'sacrifice'; conf = 0.5;
      cause = `Ton équipe prend ${GAIN[gained.type]} dans le même temps.`;
      better = 'Échange peut-être rentable. Vérifie seulement si ce gain était possible sans mourir.';
      why.push('gain allié au même moment');
    } else if (known && allies === 0 && deep > 0.55 && !fight) {
      cat = 'overextend'; conf = 0.55 + al.sure * 0.25 + (deep > 0.62 ? 0.08 : 0);
      cause = `Tu es ${zone(here, me.team)}, sans allié à proximité${attackers > 1 ? `, face à ${attackers} adversaires` : ''}.`;
      better = 'Avant d\'avancer autant, compte les adversaires visibles. S\'il en manque deux ou plus, arrête-toi avant la rivière.';
      why.push('aucun allié à portée', 'position nettement côté adverse');
    } else if (known && allies === 0 && attackers >= 2 && !fight) {
      cat = 'ambush'; conf = 0.45 + al.sure * 0.2 + (junglerIn ? 0.12 : 0);
      cause = `Tu te fais surprendre à un contre ${attackers}${junglerIn ? ', avec le jungler adverse' : ''}, ${zone(here, me.team)}.`;
      better = t < 840 ? 'Quand le jungler adverse n\'a pas été vu depuis 30 s, joue la vague plus près de ta tour ou garde une sortie.' : 'Seul sur une voie latérale, recule dès que plusieurs adversaires disparaissent de la carte.';
      why.push(`${attackers} adversaires sur toi, aucun allié à portée`);
    } else if ((fight || attackers >= 3) && !collapse && (short || (allies === null && aliveUs <= aliveThem - 2))) {
      cat = 'badfight'; conf = short ? 0.5 + Math.min(al.sure, en.sure) * 0.25 : 0.5;
      cause = short ? `Combat à environ ${allies + 1} contre ${foes}.` : `Combat alors que vous n'étiez que ${aliveUs} contre ${aliveThem} en vie.`;
      better = 'Recule jusqu\'à ce que tes alliés arrivent, ou va prendre une vague ou des camps de l\'autre côté de la carte.';
      why.push('infériorité numérique au début du combat');
    } else if (!fight && attackers === 1 && k.killer) {
      const behind = (c.at(t, me.id, 'gold') || 0) < (c.at(t, k.killer, 'gold') || 0) - 700;
      if (behind) { cat = 'badfight'; conf = 0.5; cause = `Duel perdu contre ${c.name(k.killer)}, qui avait nettement plus d'or que toi.`; better = 'En retard en or, évite le duel frontal : joue la vague près de ta tour et attends un allié.'; why.push('adversaire en avance d\'au moins 700 or'); } else { cause = `Duel perdu contre ${c.name(k.killer)}. Les données ne disent rien de l'échange lui-même.`; better = 'À revoir en replay : qui avait ses compétences, et la vague était-elle de ton côté ?'; }
    } else if (first && allies >= 2 && me.role !== 'top' && me.role !== 'utility' && me.role !== 'jungle') {
      cat = 'position'; conf = 0.4 + al.sure * 0.12;
      cause = 'Tu es la première victime d\'un combat groupé, alors que ton équipe était autour de toi.';
      better = 'Avant le combat, repère qui peut t\'atteindre et reste derrière ta première ligne tant que cette menace n\'est pas engagée.';
      why.push('premier mort du combat', `poste ${me.role === 'bottom' ? 'de tireur' : 'fragile'} exposé`);
    } else {
      cause = collapse ? `Fin d'un combat perdu à ${aliveUs} contre ${aliveThem}${lost ? `, qui offre aussi ${EPIC_NAME[lost.type]}` : ''}. Le combat lui-même est analysé dans l'onglet Combats.` : fight ? 'Mort dans un combat d\'équipe équilibré.' : attackers === 0 ? 'Mort sous une tour ou face à des sbires.' : 'Le contexte exact n\'est pas lisible dans les données.';
      better = collapse ? 'Quand deux alliés tombent, sors du combat si tu le peux : une mort de moins peut sauver l\'objectif suivant.' : 'À revoir en replay avant de conclure.';
    }
    if (gold >= 1300 && cat !== 'sacrifice') why.push(`environ ${kGold(gold)} or non dépensé`);
    conf = Math.min(0.9, conf);
    const avoidable = cat === 'sacrifice' || cat === 'unclear' ? null : conf >= 0.45;
    return {
      t, x: k.x, y: k.y, by: c.name(k.killer), attackers, zone: known ? zone(here, me.team) : null, allies, foes, aliveUs, aliveThem,
      objective: next && { name: next.name, text: next.state === 'up' ? 'disponible' : `dans ${mmss(next.in)}` }, lost: lost?.type || null, gained: gained?.type || null,
      gold: gold >= 1300 ? Math.round(gold) : null, wards, cat, label: DEATH_CATS[cat], avoidable, cause, better, conf, confidence: confLabel(conf), why, approx: known && al.sure < 0.5, back: Math.round(back - t),
    };
  });
}
