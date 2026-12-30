import { round1 } from '../util.js';

const fr = (v) => String(round1(v)).replace('.', ',');
// Cible de départ : un cran sous ton niveau actuel, deux au maximum. Une cible déjà atteinte n'apprendrait rien.
const less = (metric) => ({ metric, better: 'low', target: (base, level) => Math.max(0, Math.min(2, Math.ceil(base) - 1) - level + 1) });

/**
 * Un exercice par erreur : une consigne, un indicateur mesurable, une cible calculée depuis TON niveau, et un palier suivant.
 * `metric` est une clé de `report.metrics` ; la réussite se mesure partie par partie.
 */
export const EXERCISES = {
  overextend: { theme: 'Positionnement', goal: 'Ne plus avancer seul sans information', how: 'Avant chaque passage de rivière, regarde la carte et compte les adversaires visibles. S\'il en manque deux, fais demi-tour.', unit: 'mort en sur-extension', ...less('overextend') },
  ambush: { theme: 'Anticipation', goal: 'Voir venir les ganks', how: 'Toutes les 20 secondes, cherche le jungler adverse sur la carte. S\'il n\'est pas visible, recule d\'un écran vers ta tour.', unit: 'mort par surprise', ...less('ambush') },
  badfight: { theme: 'Combats', goal: 'N\'accepter que les combats à nombre égal', how: 'Avant d\'engager, compte les alliés à l\'écran et les adversaires en vie. À deux de moins, tu recules, sans exception.', unit: 'combat en infériorité', ...less('badfight') },
  position: { theme: 'Positionnement', goal: 'Ne plus mourir en premier', how: 'Avant chaque combat groupé, nomme à voix haute le champion qui peut t\'atteindre. Reste hors de sa portée tant qu\'il n\'a pas engagé.', unit: 'mort en premier', ...less('position') },
  beforeObj: { theme: 'Objectifs', goal: 'Être en vie quand l\'objectif apparaît', how: 'À une minute de chaque apparition, arrête les prises de risque : pousse la vague proche, rentre, puis rejoins la zone.', unit: 'mort offrant un objectif', ...less('beforeObj') },
  absent: { theme: 'Objectifs', goal: 'Arriver avant l\'adversaire', how: 'À 60 secondes de l\'apparition, tu commences à bouger, même si une vague arrive.', unit: 'rotation tardive', ...less('absent') },
  recall: { theme: 'Rappels', goal: 'Rentrer au bon moment', how: 'Décide de ton retour quand l\'objectif est à 90 secondes. À moins de 50 secondes, tu ne rentres plus.', unit: 'rappel mal placé', ...less('recall') },
  give: { theme: 'Objectifs', goal: 'Toujours prendre quelque chose en échange', how: 'Quand vous cédez un objectif, pars immédiatement vers la tour la plus proche du côté opposé.', unit: 'objectif cédé sans échange', ...less('give') },
  windows: { theme: 'Macro', goal: 'Convertir les combats gagnés', how: 'Dès le combat gagné, annonce une seule cible : objectif en vie, sinon la tour où la vague est la plus avancée.', unit: 'avantage gâché', ...less('windows') },
  gold: { theme: 'Rappels', goal: 'Ne plus mourir avec de l\'or', how: 'À 1 300 or, tu ne prends plus de combat optionnel : pousse la vague et rentre.', unit: 'mort avec de l\'or en poche', ...less('gold') },
  farm: { theme: 'Farm', goal: 'Prendre plus de sbires', how: 'Dix minutes en mode Entraînement sans objet, puis en partie : prends la vague latérale dès qu\'aucun objectif n\'approche dans la minute.', unit: 'sbires par minute', metric: 'cs', better: 'high', target: (base, level) => round1(base + 0.4 * level) },
  lane: { theme: 'Voie', goal: 'Sortir de voie à égalité', how: 'Avant la partie, cherche qui gagne le niveau 2. Si c\'est l\'adversaire, laisse-lui la première vague et reste à portée d\'expérience.', unit: 'écart d\'or à 10 min', metric: 'gold10', better: 'high', target: (base, level) => Math.round(Math.min(500, base + 300 * level) / 50) * 50 },
  slowitem: { theme: 'Économie', goal: 'Finir ton premier objet plus tôt', how: 'Prépare ta liste d\'achats avant la partie et rentre pour un composant précis, pas « quand il y a de l\'or ».', unit: 'minutes avant le premier objet', metric: 'firstItem', better: 'low', target: (base, level) => round1(base - 0.7 * level) },
  vision: { theme: 'Vision', goal: 'Éclairer avant d\'avancer', how: 'Une balise de contrôle à chaque retour, posée du côté du prochain objectif. Vide tes balises normales avant chaque rappel.', unit: 'vision par minute', metric: 'vision', better: 'high', target: (base, level) => round1(base + 0.2 * level) },
  blind: { theme: 'Vision', goal: 'Éclairer avant de traverser', how: 'Avant de passer la rivière, pose une balise ou suis un allié. Sans l\'un des deux, tu restes de ton côté.', unit: 'mort sans balise', ...less('blind') },
  wave: { theme: 'Rappels', goal: 'Ne plus rentrer sur une vague perdue', how: 'Pousse la vague jusqu\'à leur tour avant chaque retour. Si tu ne peux pas, attends la suivante sous ta tour.', unit: 'retour qui perd une vague', ...less('wave') },
  lateobj: { theme: 'Objectifs', goal: 'Être là pour les objectifs de fin de partie', how: 'Après 20:00, lâche ta voie 60 secondes avant chaque Dragon et Baron, et rejoins l\'allié le plus proche.', unit: 'objectif manqué après 20 min', ...less('lateobj') },
  target: { theme: 'Combats', goal: 'Atteindre leurs menaces', how: 'Avant chaque combat, dis à voix haute le nom de leur plus grosse menace. Tes sorts principaux sont pour elle, sauf si l\'atteindre te tue.', unit: 'combat sans atteindre une menace', ...less('target') },
  defence: { theme: 'Achats', goal: 'Adapter un objet sur trois', how: 'Au troisième objet, ouvre le tableau des scores : qui te tue, et avec quel type de dégâts ? Achète en conséquence.', unit: 'partie avec des résistances inadaptées', ...less('defence') },
};
export const LENGTH = 5; export const NEED = 4; // 4 réussites sur 5 parties

export const success = (ex, value, target) => value !== null && value !== undefined && (ex.better === 'low' ? value <= target : value >= target);
export const targetText = (ex, target) => (ex.better === 'high' ? `au moins ${fr(target)} ${ex.unit}` : ex.metric === 'firstItem' ? `au plus ${fr(target)} ${ex.unit}` : target === 0 ? `aucune ${ex.unit}`.replace(/^aucune (combat|objectif|avantage|rappel)/, 'aucun $1') : `${fr(target)} ${ex.unit} au plus`);

/** État d'un exercice à partir des parties jouées depuis son lancement, de la plus ancienne à la plus récente. */
export function track(row, games) {
  const ex = EXERCISES[row.key];
  const results = games.filter((g) => g.metrics?.[ex.metric] !== undefined && g.metrics[ex.metric] !== null).slice(0, LENGTH).map((g) => ({ id: g.id, date: g.date, champ: g.me.champ, value: g.metrics[ex.metric], ok: success(ex, g.metrics[ex.metric], row.target) }));
  const wins = results.filter((r) => r.ok).length; const played = results.length;
  const state = wins >= NEED ? 'réussi' : played - wins > LENGTH - NEED ? 'échoué' : 'en cours';
  return { ...row, theme: ex.theme, goal: ex.goal, how: ex.how, targetText: targetText(ex, row.target), results, wins, played, length: LENGTH, need: NEED, state };
}
/** Palier suivant après une réussite ; même exercice, cible assouplie, après un échec. */
export function nextStep(done) {
  const ex = EXERCISES[done.key]; const level = done.state === 'réussi' ? done.level + 1 : done.level;
  let target = ex.target(done.baseline, level);
  if (done.state === 'échoué') target = ex.better === 'low' ? (ex.metric === 'firstItem' ? round1(done.target + 0.5) : done.target + 1) : round1((done.target + done.baseline) / 2);
  return done.state === 'réussi' && ex.better === 'low' && done.target === 0 ? null : { level, target };
}
