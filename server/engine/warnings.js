import { mmss, kGold } from '../util.js';

/**
 * Avertissements en direct : uniquement des faits déjà visibles à l'écran (tableau des scores, annonces, ton or).
 * Aucun « risque de gank » : rien dans les données du jeu ne permet de le prévoir.
 */
export function liveWarnings(m) {
  if (!m.me || m.map !== 11 || m.over) return [];
  const out = []; const down = m.theirs.alive - m.ours.alive;
  const next = m.objectives.filter((o) => o.state === 'soon').sort((a, b) => a.in - b.in)[0];
  const back = m.players.filter((p) => p.ally && p.dead).map((p) => p.respawn).sort((a, b) => a - b)[0];
  if (down >= 2) out.push({ id: 'numbers', weight: 100, text: `Infériorité : ${m.ours.alive} contre ${m.theirs.alive}, premier retour dans ${mmss(back || 0)}` });
  const dragon = m.objectives.find((o) => o.key === 'dragon');
  if (dragon?.soulPoint?.includes(m.theirs.team) && (dragon.state === 'up' || dragon.in <= 90)) out.push({ id: 'soul', weight: 90, text: 'Le prochain dragon leur donne l\'âme' });
  const buff = m.objectives.find((o) => o.buff && o.buff.team === m.theirs.team)?.buff;
  if (buff) out.push({ id: 'baron', weight: 80, text: `Ils ont le bonus du Baron, encore ${mmss(buff.left)}` });
  if (next && next.in <= 60 && m.me.dead && m.me.respawn > next.in - 15) out.push({ id: 'late', weight: 95, text: `Tu reviens dans ${mmss(m.me.respawn)}, ${next.name} dans ${mmss(next.in)}` });
  if (next && next.in <= 90 && next.in > 45 && m.gold >= 1300 && !m.me.dead) out.push({ id: 'gold', weight: 70, text: `${kGold(m.gold)} or en poche, ${next.name} dans ${mmss(next.in)}` });
  if (m.opponent && m.me.level && m.opponent.level - m.me.level >= 2) out.push({ id: 'level', weight: 50, text: `${m.opponent.champ.name} a ${m.opponent.level - m.me.level} niveaux d'avance sur toi` });
  return out.sort((a, b) => b.weight - a.weight).slice(0, 2);
}
