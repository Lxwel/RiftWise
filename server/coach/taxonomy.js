/**
 * Catalogue des erreurs reconnues par le coach.
 * `severity` (1 à 3) pondère la gravité ; `needs` indique la donnée sans laquelle l'erreur n'est jamais signalée.
 */
export const ERRORS = {
  overextend: { title: 'Morts en sur-extension', cat: 'Sur-extension', severity: 3, needs: 'positions' },
  ambush: { title: 'Morts par manque d\'anticipation', cat: 'Absence d\'anticipation', severity: 3, needs: 'positions' },
  badfight: { title: 'Combats engagés en infériorité', cat: 'Mauvaise prise de combat', severity: 3, needs: 'kills' },
  position: { title: 'Mort en premier dans les combats', cat: 'Mauvais positionnement', severity: 2, needs: 'positions' },
  beforeObj: { title: 'Morts qui offrent un objectif', cat: 'Mauvaise gestion des objectifs', severity: 3, needs: 'kills' },
  absent: { title: 'Rotations tardives', cat: 'Mauvaise gestion des objectifs', severity: 2, needs: 'positions' },
  recall: { title: 'Rappels juste avant un objectif', cat: 'Rappels', severity: 2, needs: 'achats' },
  give: { title: 'Objectifs cédés sans rien prendre ailleurs', cat: 'Mauvaise gestion des objectifs', severity: 1, needs: 'kills' },
  windows: { title: 'Avantages numériques sans rien prendre', cat: 'Avantages non convertis', severity: 2, needs: 'kills' },
  gold: { title: 'Combats avec de l\'or en poche', cat: 'Rappels', severity: 2, needs: 'or' },
  farm: { title: 'Sbires manqués', cat: 'Farm', severity: 2, needs: 'sbires' },
  lane: { title: 'Phase de voie perdue', cat: 'Voie', severity: 2, needs: 'sbires' },
  slowitem: { title: 'Premier objet en retard', cat: 'Économie', severity: 1, needs: 'achats' },
  vision: { title: 'Moins de vision que ton adversaire direct', cat: 'Vision', severity: 1, needs: 'vision' },
  blind: { title: 'Morts au-delà de la rivière sans balise', cat: 'Vision', severity: 2, needs: 'balises' },
  wave: { title: 'Retours qui perdent une vague', cat: 'Rappels', severity: 2, needs: 'achats' },
  lateobj: { title: 'Absent des objectifs après 20 minutes', cat: 'Mauvaise gestion des objectifs', severity: 2, needs: 'positions' },
  target: { title: 'Combats sans atteindre leurs menaces', cat: 'Choix des cibles', severity: 2, needs: 'kills' },
  defence: { title: 'Objets défensifs inadaptés', cat: 'Achats', severity: 1, needs: 'dégâts' },
};
export const DEATH_CATS = {
  overextend: 'Sur-extension', ambush: 'Absence d\'anticipation', badfight: 'Mauvaise prise de combat', position: 'Mauvais positionnement', beforeObj: 'Mauvaise gestion des objectifs',
  sacrifice: 'Sacrifice possible', unclear: 'Pas assez d\'éléments',
};
export const CONF = [[0.7, 'élevée'], [0.45, 'moyenne'], [0, 'faible']];
export const confLabel = (c) => CONF.find(([min]) => c >= min)[1];
