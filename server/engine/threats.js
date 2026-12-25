import { readFileSync } from 'node:fs';

/**
 * Menaces de l'équipe adverse, et comment jouer contre, selon ton poste. Établi avant la partie : rien ne dépend du score.
 * Repose sur les fiches écrites à la main et les classes officielles des champions. Ce sont des repères, pas des statistiques.
 */
const C = JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8'));
const S = Object.fromEntries(Object.entries(C).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, new Set(v)]));
const is = (k, c) => S[k].has(c.id); const jgl = (k, c) => C.jungle[k].includes(c.id);
/** Assassin de métier. Fiora, Vayne ou Yasuo ont « Assassin » en second : leur vraie menace est ailleurs. */
const diver = (c) => c.tags[0] === 'Assassin' && (is('mobile', c) || jgl('gank', c) || jgl('six', c));
const FR = { TOP: 'Haut', JUNGLE: 'Jungle', MIDDLE: 'Milieu', BOTTOM: 'Bas', UTILITY: 'Support' };

/** Chaque type de menace : à qui il s'applique, son poids, et quoi faire selon ton poste. */
const KINDS = [
  { key: 'dive', label: 'Te saute dessus', test: (c) => diver(c), weight: (x) => (x.soft ? 3 : 1.6), why: (c) => `${c.name} vise les cibles fragiles et disparaît après.`,
    do: (c, x) => (x.soft && x.role === 'JUNGLE' ? `Ne traverse pas la jungle seul sans savoir où est ${c.name}, surtout après une mort alliée.` : x.soft ? `Garde ton sort de fuite pour ${c.name}. Reste à portée d'un allié, jamais seul sur une voie latérale.` : x.role === 'UTILITY' ? `Garde ton contrôle ou ton bouclier pour ${c.name}, pas pour engager.` : `Reste près de ton carry quand ${c.name} n'est pas visible.`) },
  { key: 'engage', label: 'Lance les combats', test: (c, r) => is('engage', c) && r !== 'TOP', weight: (x) => (x.soft ? 2.2 : 1.8), why: (c) => `Un seul contrôle ${/^[aeiouhéè]/i.test(c.name) ? 'd\'' : 'de '}${c.name} suffit à démarrer un combat.`,
    do: (c, x) => (x.role === 'JUNGLE' ? `Quand ${c.name} rate son engagement, c'est ton moment : contre-ganke tout de suite.` : x.soft && ['BOTTOM', 'UTILITY'].includes(x.role) ? `Reste derrière tes sbires et hors de la portée de ${c.name}. Avance seulement quand son contrôle est passé.` : x.soft ? `En combat groupé, attends que ${c.name} ait utilisé son contrôle avant d'avancer.` : `Place-toi entre ${c.name} et tes carries.`) },
  { key: 'late', label: 'Devient trop fort tard', test: (c) => is('late', c) && !is('tough', c), weight: () => 2.1, why: (c) => `${c.name} gagne souvent en force après 25 minutes.`,
    do: (c, x) => (x.lateUs ? `Votre équipe monte aussi en puissance : prive ${c.name} de sbires sans forcer.` : x.role === 'JUNGLE' ? `Passe chez ${c.name} avant 10:00, puis termine la partie vite : tours d'abord.` : `Prends ton avance avant 20:00 et change-la en tours. Plus la partie dure, plus ${c.name} pèse.`) },
  { key: 'split', label: 'Pousse seul sur un côté', test: (c, r) => is('split', c) && r === 'TOP', weight: () => 2.15, why: (c) => `${c.name} force ton équipe à se diviser.`,
    do: (c, x) => (x.role === 'TOP' ? `Reste face à ${c.name} et garde ta Téléportation pour le prochain objectif.` : `N'allez pas à trois sur ${c.name}. Un seul défend, les autres prennent l'objectif opposé.`) },
  { key: 'early', label: 'Cherche des kills tôt', test: (c, r) => r === 'JUNGLE' && jgl('gank', c), weight: (x) => (x.role === 'JUNGLE' ? 1.2 : 1.9), why: (c) => `${c.name} peut ganker dès le niveau 3.`,
    do: (c, x) => (x.role === 'JUNGLE' ? `Termine ton premier tour du côté le plus fragile de ton équipe : tu seras là pour contre-ganker ${c.name}.` : 'Balise la rivière vers 2:30 et ne dépasse pas le milieu de la voie avant de l\'avoir vu.') },
  { key: 'roam', label: 'Change de voie', test: (c, r) => is('roam', c) && r === 'MIDDLE', weight: () => 1.6, why: (c) => `${c.name} quitte sa voie pour gagner celle des autres.`,
    do: (c, x) => (x.role === 'MIDDLE' ? `Quand ${c.name} disparaît, préviens et pousse ta vague sous sa tour.` : x.role === 'JUNGLE' ? `Quand ${c.name} descend, viens aussi : tu arrives en contre-gank.` : `Si ${c.name} n'est plus au milieu, recule jusqu'à le revoir.`) },
  { key: 'siege', label: 'Prend les tours de loin', test: (c, r) => is('siege', c) && r !== 'JUNGLE', weight: () => 1.1, why: (c) => `${c.name} fait tomber les tours sans combattre.`,
    do: (c, x) => (x.role === 'JUNGLE' ? `Passe par le côté quand ${c.name} pousse : sa position avancée est sa faiblesse.` : `Nettoie la vague avant qu'elle atteigne la tour. Sans sbires, ${c.name} ne peut pas la prendre.`) },
  { key: 'tough', label: 'Très dur à tuer', test: (c, r) => is('tough', c) && r !== 'UTILITY', weight: () => 0.9, why: (c) => `${c.name} encaisse vos dégâts pendant que les autres frappent.`,
    do: (c, x) => (x.soft ? `Frappe ${c.name} seulement si c'est la cible la plus proche, et prévois des dégâts contre les gros PV.` : `Ignore ${c.name} et va chercher les carries derrière.`) },
];

/**
 * @param foe champions adverses par poste ; @param record bilan personnel (clé de champion → { games, wins })
 * @returns trois menaces au plus, une par champion, et la façon dont leur équipe veut jouer
 */
export function threats({ me, role, ally = {}, foe = {}, record = {} }) {
  if (!me || !role) return null; const list = Object.entries(foe).filter(([, c]) => c); if (!list.length) return null;
  const soft = !is('tough', me) && ['Marksman', 'Mage', 'Support', 'Assassin'].includes(me.tags[0]) && !is('engage', me); const lateUs = Object.values(ally).filter((c) => c && is('late', c)).length >= 2; const x = { role, soft, lateUs };
  const rated = list.flatMap(([r, c]) => KINDS.filter((k) => k.test(c, r)).map((k) => ({ c, r, k, w: k.weight(x) + (r === role ? 0.4 : 0) }))).sort((a, b) => b.w - a.w);
  const top = []; for (const y of rated) if (top.length < 3 && !top.some((t) => t.c === y.c) && top.filter((t) => t.k === y.k).length < 2) top.push(y);
  const n = (f) => list.filter(([, c]) => f(c)).length; const plan = [];
  if (n((c) => is('engage', c)) >= 2) plan.push('Ils veulent des combats groupés : évite les couloirs étroits de la jungle et joue les côtés.');
  if (n((c) => is('late', c)) >= 3) plan.push('Ils veulent faire durer : accélère et prends les tours tôt.');
  if (n((c) => is('early', c)) >= 3) plan.push('Ils veulent finir vite : tiens jusqu\'à 20:00 sans offrir de kills, la partie tournera.');
  if (n(diver) >= 2) plan.push('Ils ont plusieurs plongeurs : personne ne se promène seul après 14:00.');
  return { threats: top.map(({ c, r, k }) => ({ champ: { key: Number(c.key), id: c.id, name: c.name }, role: FR[r], kind: k.key, label: k.label, why: k.why(c), do: k.do(c, x), record: record[c.key]?.games >= 3 ? record[c.key] : null })), plan: plan.slice(0, 2), partial: list.length < 5 };
}
