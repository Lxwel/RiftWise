import { mmss } from '../util.js';
import { duel } from './pathing.js';
import { gankOdds, powerText, power } from './tempo.js';

/**
 * « Combat, camps ou invade ? » : la décision que le jungler prend sans arrêt.
 *
 * Riot refuse les applis qui dictent ou suggèrent UNE action d'après la partie en cours, mais accepte de signaler une décision
 * importante avec plusieurs choix. Ce tableau garde donc toujours les trois choix, dans le même ordre, sans note ni préférence.
 * Pour chacun : les faits visibles pour et contre, et la situation où il se justifie. Le verdict vient après la partie.
 */
const LANES = [['TOP', 'Haut', ['TOP']], ['MIDDLE', 'Milieu', ['MIDDLE']], ['BOTTOM', 'Bas', ['BOTTOM', 'UTILITY']]];
const LEVEL = {
  fight: { bas: 'tu comptes au moins autant d\'alliés que d\'adversaires à l\'écran', moyen: 'vous êtes au moins aussi nombreux et la vague est de ton côté', haut: 'la voie a la priorité, le nombre est bon et leurs ganks de retour sont couverts' },
  clear: { bas: 'personne n\'est en danger et rien n\'est à prendre', moyen: 'aucune voie n\'est jouable avant ton prochain passage', haut: 'ton prochain tour finit du côté du prochain objectif' },
  invade: { bas: 'tu viens de voir leur jungler de l\'autre côté', moyen: 'leur jungler est de l\'autre côté et ta voie proche peut bouger', haut: 'leur jungler est situé, tes voies ont la priorité et ta sortie est vue' },
};

const kda = (p) => `${p.k}/${p.d}/${p.a}`; const or = (n) => Math.abs(Math.round(n / 10) * 10).toLocaleString('fr-FR');
/**
 * État de chaque voie, dans un ordre fixe : qui est en difficulté, qui prend de l'avance, et les faits pour et contre un passage.
 * « En retard » ou « en avance » résume le tableau des scores. L'appli n'en tire pas d'ordre : elle donne toujours les deux lectures,
 * « y aller si » et « laisser si ». Les courbes de puissance sont des textes fixes, jamais déclenchés par l'heure ou un niveau.
 */
export function laneCards(m, champ = () => null) {
  if (m.time > 1500) return null;
  const l = LANES.map(([lane, name, roles]) => {
    const pick = (ally) => m.players.filter((p) => p.ally === ally && roles.includes(p.role)); const a = pick(true); const f = pick(false); if (!a.length || !f.length) return null; const s = (x, k) => x.reduce((n, p) => n + p[k], 0);
    const gold = s(a, 'itemGold') - s(f, 'itemGold'); const level = s(a, 'level') - s(f, 'level'); const net = s(a, 'k') - s(a, 'd'); const pro = []; const con = [];
    const state = gold <= -900 || (net <= -3 && gold < 300) ? 'behind' : gold >= 900 || (net >= 3 && gold > -300) ? 'ahead' : 'even';
    const fed = f.filter((p) => p.k >= 3 && p.k - p.d >= 3).sort((x, y) => y.k - x.k)[0]; const carry = a.filter((p) => p.role !== 'UTILITY' && p.k >= 3 && p.k - p.d >= 2).sort((x, y) => y.k - x.k)[0];
    const [ac, fc] = [a, f].map((x) => x.map((p) => champ(p.champ.key)).filter(Boolean)); const odds = gankOdds(ac, fc);
    if (carry) pro.push(`${carry.champ.name} à ${kda(carry)}`); if (fed) con.push(`${fed.champ.name} à ${kda(fed)}`);
    for (const p of a) if (p.d >= 3 && p.k + p.a <= p.d / 2) con.push(`${p.champ.name} à ${kda(p)}`);
    if (Math.abs(net) >= 3) (net > 0 ? pro : con).push(`${s(a, 'k')} kill${s(a, 'k') > 1 ? 's' : ''} pour ${s(a, 'd')} mort${s(a, 'd') > 1 ? 's' : ''} sur la voie`);
    if (Math.abs(gold) >= 500) (gold > 0 ? pro : con).push(`${or(gold)} or d'objets ${gold > 0 ? 'd\'avance' : 'de retard'}`);
    if (Math.abs(level) >= 2) (level > 0 ? pro : con).push(`${Math.abs(level)} niveaux ${level > 0 ? 'd\'avance' : 'de retard'}`);
    if (fed && fed.d === 0) pro.push(`${fed.champ.name} n'est jamais mort : une prime est probable`);
    const late = ac.find((c) => power(c)?.[2] === 3 && a.some((p) => p.role !== 'UTILITY' && Number(c.key) === p.champ.key)); if (late) pro.push(`${late.name} : ${powerText(late)}`);
    if (odds?.key === 'easy') pro.push('gank facile sur le papier'); else if (['hard', 'very'].includes(odds?.key)) con.push(odds.why[0].replace(/\.$/, ''));
    const down = f.filter((p) => p.dead).sort((p, q) => p.respawn - q.respawn)[0]; const lost = a.filter((p) => p.dead).length === a.length;
    return { lane, name, state, label: { behind: 'En difficulté', ahead: 'En avance', even: 'Équilibrée' }[state], ours: a.filter((p) => !p.dead).length, theirs: f.filter((p) => !p.dead).length, gold, level, back: down ? Math.round(down.respawn) : null,
      allies: a.map((p) => ({ champ: p.champ, kda: kda(p) })), foes: f.map((p) => ({ champ: p.champ, kda: kda(p) })), odds: odds && { key: odds.key, label: odds.label }, pro: pro.slice(0, 4), con: con.slice(0, 4),
      go: state === 'behind' ? `${lost ? 'ton allié est revenu en vie, ' : ''}l'adversaire a trop avancé et vous pouvez le bloquer à deux` : state === 'ahead' ? 'tu peux changer cette avance en tour ou en objectif tout de suite' : 'la vague est de votre côté et leur jungler est loin',
      leave: state === 'behind' ? (fed ? `${fed.champ.name} peut vous tuer tous les deux, ou il faut plonger sous la tour` : 'il faut plonger sous la tour, ou la vague est déjà perdue') : state === 'ahead' ? 'ton allié gagne déjà seul et une autre voie est jouable' : 'l\'adversaire est collé à sa tour' };
  }).filter(Boolean);
  return l.length ? l : null;
}

export function jungleBoard(m, level = 'bas', { champ = () => null, hp = null } = {}) {
  if (!m.me || m.me.role !== 'JUNGLE' || m.map !== 11 || m.over || m.me.dead || m.time < 150) return null;
  const foe = m.opponent; const j = m.jungler; const pro = { fight: [], clear: [], invade: [] }; const con = { fight: [], clear: [], invade: [] };
  const say = (k, good, text) => (good ? pro : con)[k].push(text);
  const alive = m.ours.alive - m.theirs.alive; const gold = m.ours.itemGold - m.theirs.itemGold;
  if (alive) say('fight', alive > 0, `${m.ours.alive} contre ${m.theirs.alive} en vie`);
  if (Math.abs(gold) >= 800) say('fight', gold > 0, `${Math.abs(Math.round(gold)).toLocaleString('fr-FR')} or d'objets ${gold > 0 ? 'd\'avance' : 'de retard'} pour l'équipe`);
  if (hp !== null && hp < 0.5) { say('fight', false, `tu as ${Math.round(hp * 100)} % de tes PV`); say('invade', false, `tu as ${Math.round(hp * 100)} % de tes PV`); }
  if (foe) {
    const lvl = m.me.level - foe.level; const cs = m.me.cs - foe.cs; const own = m.me.itemGold - foe.itemGold; const d = duel(champ(m.me.champ.key), champ(foe.champ.key));
    if (lvl) { say('fight', lvl > 0, `${Math.abs(lvl)} niveau${Math.abs(lvl) > 1 ? 'x' : ''} ${lvl > 0 ? 'd\'avance' : 'de retard'} sur ${foe.champ.name}`); say('invade', lvl > 0, `${Math.abs(lvl)} niveau${Math.abs(lvl) > 1 ? 'x' : ''} ${lvl > 0 ? 'd\'avance' : 'de retard'} sur ${foe.champ.name}`); }
    if (Math.abs(cs) >= 8) say('clear', cs < 0, cs < 0 ? `${-cs} sbires de retard sur ${foe.champ.name}` : `déjà ${cs} sbires d'avance`);
    if (Math.abs(own) >= 500) say('invade', own > 0, `${Math.abs(Math.round(own)).toLocaleString('fr-FR')} or d'objets ${own > 0 ? 'd\'avance' : 'de retard'} sur ${foe.champ.name}`);
    if (d && m.time < 600) say('invade', d > 0, d > 0 ? `tu gagnes le duel contre ${foe.champ.name} en début de partie` : `${foe.champ.name} gagne le duel en début de partie`);
    if (foe.dead) say('invade', true, `${foe.champ.name} revient dans ${mmss(foe.respawn)}`);
    else if (j?.at && j.ago <= 45 && j.where) say('invade', true, `${foe.champ.name} vu ${j.where} il y a ${mmss(j.ago)}`);
    else say('invade', false, 'position de leur jungler inconnue');
  }
  const soon = m.objectives.filter((o) => o.state === 'soon' && o.in <= 60).sort((a, b) => a.in - b.in)[0];
  if (soon) say('clear', false, `${soon.name} dans ${mmss(soon.in)}`); else say('clear', true, 'aucun objectif avant une minute');

  const lanes = laneCards(m, champ);
  const L = (k) => LEVEL[k][level] || LEVEL[k].bas;
  return {
    options: [
      { id: 'fight', label: 'Combattre', when: L('fight'), pro: pro.fight, con: con.fight },
      { id: 'clear', label: 'Faire tes camps', when: L('clear'), pro: pro.clear, con: con.clear },
      { id: 'invade', label: 'Envahir', when: L('invade'), pro: pro.invade, con: con.invade },
    ],
    lanes,
  };
}
