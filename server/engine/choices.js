import { mmss, signed } from '../util.js';

/**
 * Moments de décision en direct.
 *
 * Règle Riot : une appli ne doit pas dicter les décisions du joueur, mais peut signaler une décision importante
 * et présenter plusieurs choix. Chaque carte donne donc les faits visibles et AU MOINS deux options,
 * sans en recommander une. Le verdict argumenté (« il fallait... ») est réservé à l'analyse d'après-match.
 */
export function liveChoices(m) {
  if (!m.me || m.map !== 11 || m.over) return [];
  const out = [];
  const { ours, theirs } = m;
  const diff = ours.itemGold - theirs.itemGold;
  const facts = {
    alive: `${ours.alive} contre ${theirs.alive} en vie`,
    gold: `${signed(diff)} or d'objets`,
  };
  const deadEnemies = m.players.filter((p) => !p.ally && p.dead).sort((a, b) => a.respawn - b.respawn);
  const deadAllies = m.players.filter((p) => p.ally && p.dead).sort((a, b) => a.respawn - b.respawn);
  const upTop = m.objectives.find((o) => o.pit === 'top' && o.state === 'up');
  const upBot = m.objectives.find((o) => o.pit === 'bot' && o.state === 'up');

  if (theirs.alive <= ours.alive - 2 && deadEnemies.length && deadEnemies.at(-1).respawn > 8) {
    const obj = [upTop, upBot].filter(Boolean).map((o) => o.name);
    out.push({
      id: 'advantage', weight: 100, title: 'Avantage numérique', why: 'La fenêtre se ferme au premier retour adverse.',
      facts: [facts.alive, `prochain retour adverse dans ${mmss(deadEnemies[0].respawn)}`],
      options: [
        ...(obj.length ? [{ label: `Objectif disponible : ${obj.join(' ou ')}`, how: 'regroupez-vous et prenez-le avant leur retour', pro: 'gain durable pour toute l\'équipe', con: 'demande des PV et un accès rapide' }] : []),
        { label: 'Tour ou inhibiteur', how: 'suis la vague la plus avancée', pro: 'or garanti si une vague est proche', con: 'sans vague, le temps est perdu' },
        { label: 'Jungle adverse et vision', how: 'prends les camps proches et pose des balises', pro: 'prépare l\'objectif suivant', con: 'gain moins immédiat' },
        { label: 'Retour à la base', how: 'achète maintenant, avant le prochain combat', pro: 'dépense l\'or avant le prochain combat', con: 'laisse passer la fenêtre' },
      ].slice(0, 3),
    });
  } else if (ours.alive <= theirs.alive - 2 && deadAllies.length && deadAllies.at(-1).respawn > 8) {
    out.push({
      id: 'disadvantage', weight: 95, title: 'Infériorité numérique', why: 'Un combat maintenant donnerait plus que la zone elle-même.',
      facts: [facts.alive, `prochain retour allié dans ${mmss(deadAllies[0].respawn)}`],
      options: [
        { label: 'Défendre sous tour', how: 'attends le retour des alliés sous la tour', pro: 'protège les structures', con: 'cède la rivière' },
        { label: 'Échanger de l\'autre côté de la carte', how: 'va là où ils ne sont pas', pro: 'récupère une partie de la perte', con: 'risqué sans vision' },
        { label: 'Prendre une vague sûre', how: 'reste derrière la rivière', pro: 'or et expérience', con: 'ne ralentit pas l\'adversaire' },
      ],
    });
  }

  for (const o of m.objectives) {
    if (!(o.state === 'soon' && o.in <= 75) && !(o.state === 'up' && ['baron', 'elder', 'dragon'].includes(o.key))) continue;
    const mine = o.count?.[ours.team] || 0; const their = o.count?.[theirs.team] || 0;
    const extra = o.key === 'dragon' ? `dragons ${mine} à ${their}${o.soulPoint?.length ? `, ${o.soulPoint.includes(ours.team) ? 'âme possible pour vous' : 'âme possible pour eux'}` : ''}` : null;
    out.push({
      id: `obj-${o.key}`, weight: o.state === 'soon' ? 80 - o.in / 10 : 35, title: o.state === 'soon' ? `${o.name} dans ${mmss(o.in)}` : `${o.name} disponible`, why: 'La première équipe en place choisit le combat. Arriver tard laisse la zone à l\'adversaire.',
      facts: [facts.alive, facts.gold, extra].filter(Boolean),
      options: [
        { label: 'Contester à cinq', how: 'pousse la vague proche, pose la vision, arrivez ensemble', pro: 'accès à l\'objectif et au combat', con: diff < -1500 ? 'combat avec moins d\'objets qu\'eux' : 'les autres voies attendent' },
        { label: 'Échanger', how: 'pars vers la tour ou les camps à l\'opposé', pro: 'tour ou camps du côté opposé', con: `cède ${o.key === 'grubs' ? 'les larves' : 'l\'objectif'}` },
        { label: 'Tenter discrètement', how: 'vérifie la zone avec une balise avant de commencer', pro: 'peu coûteux s\'ils sont loin', con: 'sans vision, risque de se faire surprendre' },
      ],
    });
  }

  const soon = Math.min(...m.objectives.filter((o) => o.state === 'soon').map((o) => o.in), 999);
  if (m.gold >= 1300 && !m.me.dead) {
    out.push({
      id: 'recall', weight: 40 + Math.min(20, (m.gold - 1300) / 100), title: `${m.gold.toLocaleString('fr-FR')} or non dépensé`, why: 'L\'or en poche ne sert à rien en combat.',
      facts: [soon < 200 ? `prochain objectif dans ${mmss(soon)}` : 'aucun objectif imminent'],
      options: [
        { label: 'Rentrer maintenant', how: 'rappel immédiat, vague laissée', pro: 'objets prêts pour le prochain combat', con: 'perd une vague si elle n\'est pas poussée' },
        { label: 'Pousser puis rentrer', how: 'envoie la vague sous leur tour, puis rappel', pro: 'la vague s\'écrase sur leur tour', con: 'reste exposé quelques secondes' },
        { label: 'Rester', how: 'joue près d\'un allié', pro: 'garde la pression sur la carte', con: 'tout cet or dort' },
      ],
    });
  }

  if (m.time > 600 && Math.abs(diff) >= 2500) {
    const ahead = diff > 0;
    out.push({
      id: 'tempo', weight: 30, title: ahead ? 'Votre équipe est devant' : 'Votre équipe est derrière', why: ahead ? 'Une avance d\'or se perd avec le temps si elle n\'est pas convertie.' : 'Chaque minute sans perte réduit l\'écart d\'objets.',
      facts: [facts.gold, `tours ${ours.towers} à ${theirs.towers}`],
      options: ahead
        ? [{ label: 'Accélérer', how: 'groupez-vous sur le prochain objectif', pro: 'l\'avance en objets pèse surtout maintenant', con: 'un combat perdu la rend' }, { label: 'Étouffer la carte', how: 'balises dans leur jungle, vagues poussées', pro: 'vision et vagues, peu de risque', con: 'leur laisse le temps de monter en puissance' }]
        : [{ label: 'Temporiser', how: 'vagues sous tour, aucun combat à égalité', pro: 'réduit l\'écart vague après vague', con: 'cède des objectifs' }, { label: 'Chercher un isolé', how: 'à deux ou trois, avec de la vision', pro: 'une prime peut renverser l\'écart', con: 'aggrave l\'écart en cas d\'échec' }],
    });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, 3);
}
