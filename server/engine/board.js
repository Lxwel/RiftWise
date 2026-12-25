import { mmss } from '../util.js';
import { duel } from './pathing.js';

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

  const lanes = m.time > 1200 ? null : LANES.map(([lane, name, roles]) => {
    const l = (ally) => m.players.filter((p) => p.ally === ally && roles.includes(p.role)); const a = l(true); const f = l(false); if (!a.length || !f.length) return null; const s = (x, k) => x.reduce((n, p) => n + p[k], 0);
    const down = f.filter((p) => p.dead).sort((p, q) => p.respawn - q.respawn)[0];
    return { lane, name, ours: a.filter((p) => !p.dead).length, theirs: f.filter((p) => !p.dead).length, gold: s(a, 'itemGold') - s(f, 'itemGold'), level: s(a, 'level') - s(f, 'level'), back: down ? Math.round(down.respawn) : null };
  }).filter(Boolean);
  const L = (k) => LEVEL[k][level] || LEVEL[k].bas;
  return {
    options: [
      { id: 'fight', label: 'Combattre', when: L('fight'), pro: pro.fight, con: con.fight },
      { id: 'clear', label: 'Faire tes camps', when: L('clear'), pro: pro.clear, con: con.clear },
      { id: 'invade', label: 'Envahir', when: L('invade'), pro: pro.invade, con: con.invade },
    ],
    lanes: lanes?.length ? lanes : null,
  };
}
