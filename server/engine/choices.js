import { mmss, signed } from '../util.js';

/**
 * Moments de décision en direct.
 *
 * Règle Riot : une appli ne doit pas dicter les décisions du joueur, mais peut signaler une décision importante
 * et présenter plusieurs choix. Chaque carte donne donc les faits visibles et AU MOINS deux options, chacune avec
 * la situation où elle se justifie (« when »). L'appli ne dit pas laquelle est remplie : c'est au joueur de regarder.
 *
 * Les options changent selon le poste et le niveau de jeu. Au niveau « bas », aucune ne suppose que l'équipe suive.
 */
const o = (label, when, how, pro, con) => ({ label, when, how, pro, con });
const low = (level) => level === 'bas';

function objective(x, role, level) {
  const bot = x.pit === 'bot'; const near = bot ? 'en bas' : 'en haut'; const far = bot ? 'en haut' : 'en bas'; const big = ['baron', 'elder'].includes(x.key); const name = x.key === 'grubs' ? 'les Larves' : x.key === 'elder' ? 'l\'Ancestral' : `le ${x.name.split(' ')[0]}`;
  const group = o('Y aller avec l\'équipe', 'le milieu et la voie proche sont poussés', level === 'haut' ? 'vision posée une minute avant, entrée en premier dans la rivière' : role === 'JUNGLE' ? 'finis ton camp, puis avance avec un allié' : 'pousse ta vague, puis avance avec un allié', 'accès à l\'objectif et au combat', role === 'JUNGLE' ? 'coûte des camps si personne ne suit' : 'coûte une vague si personne ne suit');
  const trade = o(`Le laisser et prendre ${far}`, 'personne n\'a bougé 30 secondes avant', role === 'JUNGLE' ? 'une tour ou leurs camps à l\'opposé' : 'pousse ta voie, tape la tour', 'gain sûr, sans dépendre des autres', `cède ${name}`);
  if (big) return [
    o(`Lancer ${name}`, 'au moins deux adversaires sont morts', 'vérifie la fosse avec une balise, puis commence', 'souvent la partie', 'un vol ou un retour adverse coûte tout'),
    o('Attraper quelqu\'un d\'abord', 'ils viennent nettoyer la vision', 'attends dans un buisson avec un allié, ne montre rien', 'un kill ouvre l\'objectif', 'demande de la patience'),
    o('Défendre et prendre les vagues', 'vous êtes derrière ou moins nombreux', 'une vague poussée de chaque côté les oblige à répondre', 'garde la partie en vie', `peut céder ${name}`),
  ];
  if (role === 'JUNGLE') return [
    o('Le prendre tôt, à deux', `leur jungler est mort ou vient d'être vu ${far}`, 'commence dès l\'apparition, garde ton Châtiment', 'pris avant qu\'ils arrivent', 'seul et vu, tu peux y mourir'),
    o(`Ganker ${near} d'abord`, 'l\'adversaire a dépassé le milieu de la voie', 'un kill, puis l\'objectif avec les alliés déjà là', 'évite d\'attendre l\'équipe', 'rien à prendre si le gank échoue'),
    low(level) ? trade : group, ...(low(level) ? [] : [trade]),
  ].slice(0, 3);
  if (role === 'TOP') return bot
    ? [o('Rester et pousser', 'ta vague avance vers leur tour', 'tape la tour pendant qu\'ils sont en bas', 'tour ou plaques sans combat', 'ton équipe joue sans toi'), o('Te téléporter', 'le combat a commencé et tes alliés tiennent', 'vise une balise derrière eux', 'surnombre soudain', 'inutile si le combat est déjà perdu')]
    : [o('Aider ton jungler', 'ta vague est poussée', 'entre dans la rivière par ta jungle', 'objectif pris à deux', 'une vague perdue si tu pars trop tôt'), o('Garder ta vague', 'elle arrive vers toi ou tu as peu de PV', 'prends-la, puis préviens si leur haut disparaît', 'or et expérience sûrs', `ton jungler est seul pour ${name}`)];
  if (role === 'MIDDLE') return [o('Pousser, puis y aller', 'ta vague peut arriver sous leur tour', `entre dans la rivière ${near} juste après`, 'tu arrives avant ton adversaire direct', 'une vague perdue si tu pars trop tôt'), o('Rester et taper la tour', 'leur milieu part et le tien n\'a pas de soutien', 'préviens, puis prends la tour', 'tour ou plaques sans combat', `cède peut-être ${name}`), ...(low(level) ? [] : [group])].slice(0, 3);
  // Bas et support
  return bot
    ? [o('Pousser, puis y aller', 'ton jungler est en vie et s\'en approche', 'écrase la vague sur leur tour, puis rivière à deux', 'le duo arrive en premier', 'exposé si leur jungler est déjà là'), o('Garder la voie', 'ton jungler est mort ou loin', 'reste près de la tour, prends la vague', 'pas de mort inutile', `cède ${name}`)]
    : [o('Prendre la tour du bas', 'leur duo part vers le haut', 'pousse vite, tape la tour', 'tour sans combat', 'reculez dès qu\'ils disparaissent tous'), o('Rester en sécurité', 'personne n\'est visible en haut', 'vague sous ta tour', 'pas de mort inutile', 'gain faible')];
}

export function liveChoices(m, level = 'bas') {
  if (!m.me || m.map !== 11 || m.over) return [];
  const out = []; const { ours, theirs } = m; const role = m.me.role; const jgl = role === 'JUNGLE';
  const diff = ours.itemGold - theirs.itemGold;
  const facts = { alive: `${ours.alive} contre ${theirs.alive} en vie`, gold: `${signed(diff)} or d'objets` };
  const deadEnemies = m.players.filter((p) => !p.ally && p.dead).sort((a, b) => a.respawn - b.respawn);
  const deadAllies = m.players.filter((p) => p.ally && p.dead).sort((a, b) => a.respawn - b.respawn);
  const up = m.objectives.filter((x) => x.state === 'up');
  const foeJungler = m.jungler?.dead ? `leur jungler revient dans ${mmss(m.jungler.respawn)}` : m.jungler?.at && m.jungler.ago <= 60 && m.jungler.where ? `leur jungler vu ${m.jungler.where} il y a ${mmss(m.jungler.ago)}` : null;

  if (theirs.alive <= ours.alive - 2 && deadEnemies.length && deadEnemies.at(-1).respawn > 8 && !m.me.dead) {
    const obj = up.map((x) => x.name);
    out.push({
      id: 'advantage', weight: 100, title: `${deadEnemies.length} adversaires morts`, why: 'La fenêtre se ferme au premier retour adverse.',
      facts: [facts.alive, `prochain retour adverse dans ${mmss(deadEnemies[0].respawn)}`],
      options: [
        o('La tour la plus proche', 'une vague alliée y est ou y arrive', 'suis la vague, tape, repars avant leur retour', 'or sûr, même sans l\'équipe', 'sans vague, le temps est perdu'),
        ...(obj.length ? [o(obj.join(' ou '), jgl ? 'tu as ton Châtiment et au moins la moitié de tes PV' : 'ton jungler est en vie et à côté', jgl ? 'commence tout de suite, un allié suffit souvent' : 'accompagne-le, frappe avec lui', 'gain durable pour toute l\'équipe', 'demande des PV et un accès rapide')] : []),
        o('Rentrer acheter', 'tu as peu de PV ou beaucoup d\'or', 'rappel immédiat', 'objets prêts pour le prochain combat', 'laisse passer la fenêtre'),
      ],
    });
  } else if (ours.alive <= theirs.alive - 2 && deadAllies.length && deadAllies.at(-1).respawn > 8 && !m.me.dead) {
    out.push({
      id: 'disadvantage', weight: 95, title: `${deadAllies.length} alliés morts`, why: 'Un combat maintenant leur donnerait un kill de plus, rien d\'autre.',
      facts: [facts.alive, `prochain retour allié dans ${mmss(deadAllies[0].respawn)}`],
      options: [
        o('Rester sous ta tour', 'ils avancent vers toi', 'nettoie la vague de loin, sans engager', 'protège la tour', 'cède la rivière'),
        jgl ? o('Prendre leurs camps', 'tu les vois tous du même côté', 'va à l\'opposé, repars au premier qui disparaît', 'récupère une partie de la perte', 'risqué sans les voir') : o('Prendre la vague opposée', 'tu les vois tous du même côté', 'pousse puis repars au premier qui disparaît', 'récupère une partie de la perte', 'risqué sans les voir'),
      ],
    });
  }

  for (const x of m.objectives) {
    if (!(x.state === 'soon' && x.in <= 75) && !(x.state === 'up' && ['baron', 'elder', 'dragon'].includes(x.key))) continue;
    const mine = x.count?.[ours.team] || 0; const their = x.count?.[theirs.team] || 0;
    const soul = x.soulPoint?.includes(theirs.team) ? 'il leur donnerait l\'âme' : x.soulPoint?.includes(ours.team) ? 'il vous donnerait l\'âme' : null;
    out.push({
      id: `obj-${x.key}`, weight: x.state === 'soon' ? 80 - x.in / 10 : 35, title: x.state === 'soon' ? `${x.name} dans ${mmss(x.in)}` : `${x.name} disponible`,
      why: soul === 'il leur donnerait l\'âme' ? 'L\'âme adverse décide souvent la partie : celui-ci vaut plus que les précédents.' : low(level) ? 'Compte sur un ou deux alliés, pas sur cinq. Un kill juste avant vaut mieux qu\'un appel.' : 'La première équipe en place choisit le combat. Arriver tard laisse la zone à l\'adversaire.',
      facts: [facts.alive, foeJungler, x.key === 'dragon' ? `dragons ${mine} à ${their}` : null, soul].filter(Boolean), options: objective(x, role, level),
    });
  }

  const soon = Math.min(...m.objectives.filter((x) => x.state === 'soon').map((x) => x.in), 999);
  if (m.gold >= 1300 && !m.me.dead) {
    out.push({
      id: 'recall', weight: 40 + Math.min(20, (m.gold - 1300) / 100), title: `${m.gold.toLocaleString('fr-FR')} or non dépensé`, why: 'L\'or en poche ne sert à rien en combat.',
      facts: [soon < 200 ? `prochain objectif dans ${mmss(soon)}` : 'aucun objectif imminent'],
      options: [
        o('Rentrer maintenant', jgl ? 'tu as peu de PV ou aucun camp à côté' : 'ta vague est poussée ou tu as peu de PV', 'rappel hors de vue', 'objets prêts pour le prochain combat', jgl ? 'laisse les camps suivants' : 'perd une vague si elle n\'est pas poussée'),
        jgl ? o('Finir tes camps, puis rentrer', 'deux camps sont prêts sur ton chemin', 'pas de gank avant d\'avoir acheté', 'or et expérience en plus', 'arrive plus tard sur la carte') : o('Pousser, puis rentrer', 'la vague est au milieu de la voie', 'envoie-la sous leur tour, puis rappel', 'la vague s\'écrase sur leur tour', 'reste exposé quelques secondes'),
      ],
    });
  }

  if (m.time > 600) {
    // Le mieux équipé de l'équipe : lisible dans le tableau des scores.
    const best = m.players.filter((p) => p.ally && !p.me && p.role !== 'UTILITY').sort((a, b) => b.itemGold - a.itemGold)[0]; const mean = ours.itemGold / Math.max(1, ours.size);
    if (best && best.itemGold > mean * 1.25 && best.itemGold > m.me.itemGold) out.push({
      id: 'carry', weight: 32, title: `${best.champ.name} a le plus d'objets`, why: 'Aider un allié en avance rapporte plus que sauver un allié en retard.',
      facts: [`${best.k}/${best.d}/${best.a}`, facts.gold],
      options: [
        o(`Jouer avec ${best.champ.name}`, 'vous êtes du même côté de la carte', 'reste à un écran, combats ensemble', 'vos combats se gagnent plus facilement', 'moins de sbires pour toi'),
        o('Prendre l\'autre côté', 'trois adversaires ou plus vont de ce côté', jgl ? 'camps, tour ou objectif à l\'opposé' : 'pousse une vague à l\'opposé', 'de l\'or gratuit pendant ce temps', 'ce combat se joue sans toi'),
      ],
    });
    else if (diff <= -2500) out.push({
      id: 'behind', weight: 30, title: 'Votre équipe est derrière', why: 'Chaque minute sans mort réduit l\'écart d\'objets.', facts: [facts.gold, `tours ${ours.towers} à ${theirs.towers}`],
      options: [o('Temporiser', 'personne n\'est isolé chez eux', jgl ? 'camps de ton côté, aucun combat à découvert' : 'vagues sous ta tour, aucun combat à découvert', 'réduit l\'écart vague après vague', 'cède des objectifs'), o('Attraper un isolé', 'un adversaire avance seul et tu as un allié à côté', 'à deux ou trois, puis une tour', 'une prime peut renverser l\'écart', 'aggrave l\'écart en cas d\'échec')],
    });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 3);
}

/** État des voies, tel que le montre le tableau des scores. Des faits seulement, sans conclusion. */
export function laneFacts(m) {
  if (!m.me || m.map !== 11 || m.time > 1200) return null;
  const rows = [['TOP', ['TOP']], ['MIDDLE', ['MIDDLE']], ['BOTTOM', ['BOTTOM', 'UTILITY']]].map(([lane, roles]) => {
    const side = (ally) => m.players.filter((p) => p.ally === ally && roles.includes(p.role)); const a = side(true); const f = side(false); if (!a.length || !f.length) return null;
    const s = (l, k) => l.reduce((n, p) => n + p[k], 0);
    return { lane, gold: s(a, 'itemGold') - s(f, 'itemGold'), kills: s(a, 'k'), deaths: s(a, 'd'), level: s(a, 'level') - s(f, 'level') };
  });
  return rows.every(Boolean) ? rows : null;
}
