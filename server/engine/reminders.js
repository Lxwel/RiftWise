/**
 * Rappels choisis par le joueur AVANT la partie, sur son propre axe de travail.
 * Le texte est fixe : il ne dépend que de l'horloge du jeu, jamais de ce que fait l'adversaire.
 */
export const REMINDERS = {
  overextend: 'Avant de passer la rivière, compte les adversaires visibles.',
  ambush: 'Où est le jungler adverse ? S\'il n\'est pas visible, recule d\'un écran.',
  badfight: 'Compte les alliés à l\'écran avant d\'engager.',
  position: 'Qui peut t\'atteindre en premier ? Reste hors de sa portée.',
  recall: 'Décide de ton retour maintenant, pas à 30 secondes de l\'objectif.',
  give: 'Si vous cédez l\'objectif, pars tout de suite de l\'autre côté.',
  slowitem: 'Vérifie ta liste d\'achats : quel composant au prochain retour ?',
  isolated: 'Avant de passer la rivière, compte les adversaires visibles.',
  beforeObj: 'Une minute avant l\'objectif : plus de risque, reste avec ton équipe.',
  absent: 'Pousse ta vague maintenant, puis déplace-toi vers l\'objectif.',
  windows: 'Après un combat gagné, prends quelque chose : tour, dragon ou vague.',
  gold: 'Vérifie ton or : un retour maintenant vaut peut-être un objet.',
  farm: 'Regarde les vagues : laquelle peux-tu prendre sans risque ?',
  vision: 'Pose une balise de contrôle du côté du prochain objectif.',
  defence: 'Ouvre le tableau des scores : quel type de dégâts te tue ?',
  lane: 'Regarde les niveaux avant de prendre un échange.',
};

/** Affiché 20 s : une minute avant chaque objectif, puis toutes les 4 minutes. */
export function reminder(m, focus) {
  if (!focus?.enabled || m.map !== 11 || m.over || m.time < 90) return null;
  const soon = m.objectives.some((o) => o.state === 'soon' && o.in <= 75 && o.in > 55);
  return soon || m.time % 240 < 20 ? REMINDERS[focus.key] || null : null;
}
