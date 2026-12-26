import { readFileSync } from 'node:fs';
import { shrink } from './draft.js';
import { firstClear } from './pathing.js';
import { gankOdds, tempo } from './tempo.js';

/**
 * Plan de partie : quelle voie jouer, pourquoi, et quoi faire à chaque phase, selon ton poste, ton champion et ton élo.
 *
 * Règle Riot : une appli ne doit pas dicter une action à partir de l'état de la partie (« leur haut est en retard, va le ganker »).
 * Ce plan ne lit donc RIEN de la partie en cours : seulement les dix champions, connus dès l'écran de chargement, et l'horloge.
 * Il donne toujours une deuxième option (« Sinon ») et la condition pour changer d'avis. C'est au joueur de la constater.
 */
const C = JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8'));
const set = Object.fromEntries(Object.entries(C).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, new Set(v)]));
const is = (what, c) => Boolean(c) && set[what].has(c.id);

export const LANES = ['TOP', 'MIDDLE', 'BOTTOM'];
export const LANE = { TOP: { le: 'le haut', a: 'en haut', du: 'du haut' }, MIDDLE: { le: 'le milieu', a: 'au milieu', du: 'du milieu' }, BOTTOM: { le: 'le bas', a: 'en bas', du: 'du bas' } };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (l) => l.map((c) => c.name).join(' et ');
/** « de Jinx », « d'Ahri » */
const de = (c) => (/^[aeiouhyéè]/i.test(c.name) ? `d'${c.name}` : `de ${c.name}`);

// ---------- Niveau de jeu ----------
const BAND = { IRON: 'bas', BRONZE: 'bas', SILVER: 'bas', GOLD: 'bas', PLATINUM: 'moyen', EMERALD: 'moyen', DIAMOND: 'haut', MASTER: 'haut', GRANDMASTER: 'haut', CHALLENGER: 'haut' };
const TIER_FR = { IRON: 'Fer', BRONZE: 'Bronze', SILVER: 'Argent', GOLD: 'Or', PLATINUM: 'Platine', EMERALD: 'Émeraude', DIAMOND: 'Diamant', MASTER: 'Maître', GRANDMASTER: 'Grand Maître', CHALLENGER: 'Challenger' };
export const LEVELS = ['auto', 'bas', 'moyen', 'haut'];
const LEVEL_FR = { bas: 'Fer à Or', moyen: 'Platine et Émeraude', haut: 'Diamant et plus' };
/** Le matchmaking réunit des joueurs proches : ton rang sert de repère pour la partie. Aucun rang adverse n'est cherché. */
export function levelOf(profile, choice = 'auto') {
  if (LEVELS.includes(choice) && choice !== 'auto') return { key: choice, label: LEVEL_FR[choice], from: 'choisi dans les réglages' };
  const q = profile?.solo || profile?.flex; const key = BAND[q?.tier];
  return key ? { key, label: LEVEL_FR[key], from: `d'après ton rang, ${TIER_FR[q.tier]}` } : { key: 'bas', label: LEVEL_FR.bas, from: 'rang inconnu pour l\'instant' };
}

// ---------- Choix de la voie ----------
/** Note l'intérêt d'aider une voie. Chaque point vient d'un fait sur les champions et porte sa phrase. */
function rateLane(lane, x) {
  const roles = lane === 'BOTTOM' ? ['BOTTOM', 'UTILITY'] : [lane];
  const a = roles.map((r) => x.ally[r]).filter((c) => c && c !== x.me); const f = roles.map((r) => x.foe[r]).filter(Boolean);
  const good = []; const bad = []; let score = 0;
  const add = (v, text) => { score += v; (v > 0 ? good : bad).push({ v: Math.abs(v), text }); };
  if (!a.length) return { lane, score: -9, allies: a, foes: f, good, bad, carry: null };

  const late = a.filter((c) => is('late', c)); const early = a.filter((c) => is('early', c)); const cc = a.filter((c) => is('setup', c));
  const stuck = f.filter((c) => is('immobile', c)); const quick = f.filter((c) => is('mobile', c) && !C.trap[c.id]); const tough = f.filter((c) => is('tough', c)); const scary = f.filter((c) => is('late', c));
  if (cc.length) add(cc.length > 1 ? 1.1 : 0.8, `${list(cc)} ${cc.length > 1 ? 'ont' : 'a'} de quoi bloquer la cible : le gank est plus facile à réussir.`);
  else if (f.length) add(-0.4, `${list(a)} ${a.length > 1 ? 'bloquent' : 'bloque'} mal les cibles : le gank dépend surtout de toi.`);
  if (stuck.length) add(0.9 * (stuck.length / f.length) + 0.2, `${list(stuck)} n'${stuck.length > 1 ? 'ont' : 'a'} pas de dash : sans Saut éclair, difficile de s'enfuir.`);
  if (quick.length) add(-0.7 * (quick.length / f.length), `${list(quick)} ${quick.length > 1 ? 's\'échappent' : 's\'échappe'} facilement.`);
  if (tough.length) add(-0.6, `${list(tough)} ${tough.length > 1 ? 'encaissent' : 'encaisse'} beaucoup : un gank finit rarement en kill.`);
  if (late.length) add(0.8, `${list(late)} ${late.length > 1 ? 'montent' : 'monte'} en puissance avec le temps : de l'or tôt fait gagner la fin de partie.`);
  else if (early.length) add(0.6, `${list(early)} ${early.length > 1 ? 'dominent' : 'domine'} en début de partie : c'est tôt que l'aide rapporte le plus.`);
  if (scary.length) add(0.4, `${list(scary)} ${scary.length > 1 ? 'deviennent une menace' : 'devient une menace'} plus tard : autant prendre de l'avance tôt.`);
  const trap = f.filter((c) => C.trap[c.id]); if (trap.length) add(-(trap.some((c) => is('mobile', c)) ? 1 : 0.5) * (trap.length / f.length), `${trap[0].name} ${C.trap[trap[0].id]}.`);
  if (a.every((c) => is('tough', c))) add(-0.5, `${list(a)} peut tenir sa voie sans aide.`);
  if (lane === 'BOTTOM' && f.length) add(x.level === 'bas' ? 0.7 : 0.5, 'Deux cibles d\'un coup, et le Dragon est juste à côté.');
  if (lane === 'MIDDLE') add(-0.3, 'La voie est courte : la cible rentre vite sous sa tour.');
  // Tes propres statistiques collectées, si l'échantillon suffit.
  for (const c of a) for (const e of f) {
    const r = x.roleOf(c); if (r !== x.roleOf(e, true)) continue; const s = x.meta?.champ(r.toLowerCase(), Number(c.key)); const cell = s?.vs?.[`${r.toLowerCase()}:${e.key}`];
    if (!cell || cell[0] < 40) continue; const w = shrink(cell, 0.5, 40); if (Math.abs(w - 0.5) >= 0.02) add((w - 0.5) * 12, `${c.name} gagne ${Math.round((cell[1] / cell[0]) * 100)} % des parties contre ${e.name} (${cell[0]} parties collectées).`);
  }
  const carry = a.find((c) => late.includes(c)) || a.find((c) => c.tags.includes('Marksman')) || a[0];
  return { lane, score, allies: a, foes: f, carry, good: good.sort((p, q) => q.v - p.v).map((r) => r.text), bad: bad.sort((p, q) => q.v - p.v).map((r) => r.text) };
}

// ---------- Phases ----------
const phase = (from, to, title, act, why, or) => ({ from, to, title, do: act, why, or });

function jungle(x) {
  const { A, B, L } = x; const a = LANE[A.lane]; const b = LANE[B.lane]; const style = Object.keys(C.jungle).find((k) => C.jungle[k].includes(x.me.id)) || 'gank'; const botSide = A.lane === 'BOTTOM' || (A.lane === 'MIDDLE' && B.lane === 'BOTTOM');
  const end = A.lane === 'MIDDLE' ? LANE[botSide ? 'BOTTOM' : 'TOP'].du : a.du; const start = botSide ? 'du haut' : 'du bas';
  const buff = x.team ? ` Donc buff ${(x.team === 'ORDER') === botSide ? 'bleu' : 'rouge'} en premier.` : '';
  const farm = style === 'six' || style === 'farm';
  return {
    style: { gank: 'Champion de gank : ton début de partie est ta force.', six: 'Champion de niveau 6 : prends tes camps d\'abord, ton ultime décide des ganks.', farm: 'Champion de farm : tes camps passent avant les ganks incertains.', objectifs: 'Champion d\'objectifs : tu prends vite les monstres, sers-t\'en.' }[style],
    phases: [
      phase(0, 210, 'Premier tour de jungle', `Commence par le côté ${start}, finis par le côté ${end}.${buff}`, `Tu arrives niveau 3 ou 4 juste à côté ${a.du}, la voie que tu veux jouer.`, `Si on te vole un buff, prends les camps d'en face au lieu de courir après.`),
      phase(210, 480, farm ? 'Camps, puis gank' : `Joue ${a.le}`,
        farm ? `Enchaîne tous tes camps${style === 'six' ? ' jusqu\'au niveau 6, puis va ' + a.a + ' avec ton ultime' : ''}. Avant ça, passe ${a.a} seulement si l'adversaire est très avancé.` : `Va ${a.a} dès que l'adversaire a dépassé le milieu de la voie. Après un kill : ${A.lane === 'BOTTOM' ? 'Dragon avec ceux qui sont déjà là' : 'tape la tour avec ton allié'}.`,
        A.good[0], `Si la vague est collée à la tour adverse, passe ton tour : camps, ou gank ${b.a}.`),
      phase(480, 900, A.lane === 'BOTTOM' ? 'Tour du bas et Dragon' : A.lane === 'TOP' ? 'Larves et tour du haut' : `Milieu et ${botSide ? 'Dragon' : 'Larves'}`,
        L(botSide ? 'Prends le Dragon à deux ou trois, juste après un kill. N\'attends pas les cinq.' : 'Larves du Néant après un kill ou quand leur jungler se montre en bas. Deux suffisent.',
          botSide ? 'Fais pousser le bas et le milieu une minute avant le Dragon, puis entre en premier dans la rivière.' : 'Fais pousser le haut et le milieu avant les Larves, puis entre en premier dans la rivière.',
          botSide ? 'Prépare le Dragon une minute avant : priorité au milieu et en bas, vision posée, retour à la base déjà fait.' : 'Prépare les Larves une minute avant : priorité au milieu et en haut, vision posée, retour à la base déjà fait.'),
        L('À ce niveau, les gens viennent rarement à l\'appel. Un kill juste à côté règle le problème.', 'L\'équipe qui a poussé ses vagues arrive la première et choisit le combat.', 'Sans priorité de voie, l\'objectif se joue en retard et en infériorité.'),
        `Si personne ne bouge 30 secondes avant, laisse-le. Prends une tour ou leurs camps ${botSide ? 'en haut' : 'en bas'}.`),
      phase(900, 1500, 'Transforme ton avance', L(`Reste près ${de(A.carry)}. Après chaque kill, prends la tour la plus proche avant toute chose.`, `Joue avec ${A.carry.name}, garde tes camps à jour et place ta vision du côté du prochain objectif.`, `Joue le côté ${A.lane === 'MIDDLE' ? 'du prochain objectif' : a.du} avec ${A.carry.name}, et échange l'autre côté si leur équipe s'y engage.`),
        L('Les kills seuls ne gagnent pas la partie. Les tours, si.', 'Une avance qui ne prend ni tour ni objectif disparaît.', 'Le tempo compte plus que le nombre de kills.'), `Si ${A.carry.name} est en retard, colle-toi à l'allié qui a le plus d'objets.`),
      phase(1500, 9999, 'Ferme la partie', L('Attends une mort adverse, puis Baron ou inhibiteur. Garde ton Châtiment pour l\'objectif.', 'Pose la vision au Baron, attrape quelqu\'un qui vient la nettoyer, puis lance-le.', 'Joue la vision autour du Baron et de l\'Ancestral, avec les vagues latérales poussées avant.'),
        'Les réapparitions sont longues : une seule mort ouvre le Baron ou la base.', 'Si vous êtes derrière, ne contestez pas à découvert : défendez sous tour et attendez leur erreur.'),
    ],
  };
}

function topLane(x) {
  const { me, vs, L, carry } = x; const split = is('split', me); const push = is('siege', me);
  const strong = is('early', me) && !is('early', vs); const weak = is('early', vs) && !is('early', me); const v = vs?.name || 'ton adversaire';
  return {
    style: push && !split ? 'Champion de poussée : la tour adverse doit tomber en premier.' : split ? 'Champion de poussée latérale : tu gagnes en forçant deux adversaires à venir sur toi.' : is('tough', me) ? 'Première ligne : tu tiens ta voie, puis tu engages pour ton carry.' : 'Prends l\'avantage dans ta voie, puis choisis où l\'utiliser.',
    phases: [
      phase(0, 210, 'Premières vagues', strong || push ? 'Pousse les deux premières vagues et prends le niveau 2 en premier.' : weak ? `Laisse la vague venir vers ta tour. Prends les sbires sûrs, évite l'échange long contre ${v}.` : 'Prends chaque sbire et garde la vague de ton côté.', strong ? `${me.name} domine ${v} au début.` : push ? `${v} doit rester sous sa tour pour prendre ses sbires.` : weak ? `${v} te domine au début.` : 'Loin de leur tour, tu es exposé au premier gank.', 'Si leur jungler se montre en bas, tu peux avancer sans risque.'),
      phase(210, 840, 'Gagne ta voie', L('Une seule consigne : ne meurs pas deux fois. Balise dans la rivière dès que tu dépasses le milieu de la voie.', 'Gèle la vague devant ta tour quand tu es devant. Écrase-la sur la leur avant chaque retour.', 'Construis une grosse vague avant chaque retour, et note le côté où leur jungler termine.'), L(`En bas élo, ${v} fera l'erreur avant toi si tu restes patient.`, 'La vague décide qui peut rentrer, bouger ou se faire ganker.', 'L\'état de la vague décide de tout le tempo de la voie.'), 'Si tu es derrière : sbires sous ta tour, et demande de l\'aide seulement quand la vague est chez toi.'),
      phase(840, 1500, split ? 'Pousse seul, loin des autres' : push ? 'Une tour, puis la suivante' : 'Rejoins le bon combat', push && !split ? 'Fais tomber la tour de ta voie, puis va pousser le milieu avec ton équipe.' : split ? 'Prends la voie opposée au prochain objectif et pousse. Dès que deux adversaires viennent, recule : ton équipe est en surnombre ailleurs.' : `Pousse ta vague, puis rejoins ${carry.name}.`, split ? L('Personne ne sait répondre à ça en bas élo : ils viennent à trois ou te laissent la tour.', 'Tu obliges leur équipe à se diviser juste avant l\'objectif.', 'La pression latérale achète l\'objectif sans combat.') : push ? 'Tu fais tomber les tours plus vite que la plupart des champions.' : is('tough', me) ? `${carry.name} a besoin de quelqu'un devant pour faire ses dégâts.` : 'À deux, vous gagnez les combats que chacun perdrait seul.', split ? 'Si tu ne gagnes pas le un contre un, reste avec ton équipe.' : 'Si personne ne se regroupe, prends la tour de ta voie : c\'est de l\'or sûr.'),
      phase(1500, 9999, 'Fin de partie', split ? 'Garde ta Téléportation et pousse jusqu\'à ce qu\'ils réagissent.' : !is('tough', me) ? `Reste à côté ${de(carry)} et frappe ce qui vient sur vous.` : `Reste entre ${carry.name} et leur équipe. Engage seulement si tes alliés sont à l'écran.`, 'Une mort isolée maintenant peut coûter la partie.', 'Si tu ne vois personne sur la carte, arrête-toi à la rivière.'),
    ],
  };
}

function midLane(x) {
  const { me, vs, A, L } = x; const a = LANE[A.lane]; const roam = is('roam', me); const push = is('siege', me); const v = vs?.name || 'ton adversaire'; const weak = is('early', vs) && !is('early', me); const late = is('late', me) && !push;
  return {
    style: roam ? 'Champion mobile : ta voie sert surtout à aller gagner celle des autres.' : push ? 'Champion de poussée : prends la tour, elle t\'ouvre toute la carte.' : 'Champion de dégâts : prends tes sbires et arrive aux combats avec tes objets.',
    phases: [
      phase(0, 210, 'Premières vagues', weak ? `Reste loin ${de(vs)} et prends les sbires sûrs.` : late ? 'Prends chaque sbire et garde la vague de ton côté.' : 'Pousse les premières vagues pour bouger en premier.', weak ? `${v} te domine au début.` : late ? 'Tu deviens fort plus tard : rien ne presse.' : 'Celui qui pousse aide son jungler au premier crabe.', 'Sans Saut éclair, reste de ton côté de la rivière.'),
      phase(210, 840, roam ? `Pousse, puis va ${a.a}` : late ? 'Farme, puis choisis ton combat' : 'Pousse, prends la tour', late && !roam ? `Prends tes sbires jusqu'à ton premier objet. Va ${a.a} seulement si un combat y commence.` : roam ? `Vague poussée sous leur tour, puis va ${a.a}. Jamais avant.` : `Pousse chaque vague et tape la tour. Va ${a.a} seulement si un combat y commence.`, roam ? A.good[0] || 'Le milieu est la voie la plus proche de tout.' : late ? 'Tes objets te rendent bien plus fort que les kills tentés trop tôt.' : 'La tour du milieu tombée, toute la carte s\'ouvre pour ton équipe.', L(`Si tu as ${push ? 'la vague' : 'de l\'avance'}, reste au milieu : une tour vaut mieux qu'une balade sans kill.`, 'Si ta vague n\'est pas poussée, reste : tu perdrais plus que ce que tu gagnes.', 'Sans priorité, préviens et garde ta vague : un déplacement en retard coûte une vague et des plaques.')),
      phase(840, 1500, 'Tiens le milieu', L('Prends la vague du milieu toutes les 30 secondes, puis regarde la carte. Reste avec ton équipe, pas devant elle.', 'Garde le milieu poussé avant chaque objectif, puis entre dans la rivière avec ton jungler.', 'Échange avec le duo du bas selon les vagues, et garde la priorité avant chaque objectif.'), 'Le milieu poussé donne le temps d\'aller partout.', 'Si les vagues latérales sont abandonnées, prends-en une : c\'est de l\'or gratuit.'),
      phase(1500, 9999, 'Combats groupés', 'Reste au deuxième rang et frappe la cible la plus proche, pas celle que tu rêves de tuer.', 'Vivant, tu fais plus de dégâts qu\'avec un beau plongeon.', 'Si tu es très en avance, cherche quelqu\'un d\'isolé avec un allié.'),
    ],
  };
}

function adc(x) {
  const { me, L } = x; const sup = x.ally.UTILITY; const foeSup = x.foe.UTILITY; const fight = is('early', me) || (is('engage', sup) && !is('late', me)); const danger = is('engage', foeSup); const s = sup?.name || 'ton support';
  return {
    style: is('late', me) ? 'Tireur de fin de partie : chaque sbire compte, chaque mort tôt coûte double.' : fight ? 'Voie agressive : prends l\'avantage avant leurs premiers gros objets.' : 'Prends tes sbires et choisis tes échanges.',
    phases: [
      phase(0, 210, 'Premières vagues', fight ? 'Prends le niveau 2 en premier : première vague, plus trois sbires de la suivante. Puis attaque.' : 'Prends chaque sbire et laisse la vague venir.', fight ? `Avec ${s}, tu gagnes le combat au niveau 2.` : 'Tu deviens fort plus tard : rien ne presse.', danger ? `Reste derrière tes sbires : ils bloquent les crochets et retardent ${foeSup.name}.` : 'Si vous perdez l\'échange, reculez sous la tour.'),
      phase(210, 840, fight ? 'Tour et Dragon' : 'Farme en sécurité', fight ? `Attaque quand ${s} attaque. Après un kill : tour, ou Dragon si ton jungler est là.` : L('Vise 7 sbires par minute. Ne dépasse pas le milieu de la voie sans balise.', 'Rentre seulement quand ta vague est écrasée sur leur tour.', 'Cale tes retours sur ton premier composant et sur le Dragon.'), fight ? 'Ton avance de début ne dure pas : change-la en tour.' : 'Quinze sbires valent à peu près un kill, sans le risque.', danger ? `Si ${foeSup.name} disparaît, recule tout de suite.` : 'Si ton support part, reste sous ta tour jusqu\'à son retour.'),
      phase(840, 1500, 'Va au milieu', 'Prends la vague du milieu, avec ton équipe derrière toi.', 'La voie y est courte : tu farmes sans te faire attraper seul.', L('Si personne ne t\'accompagne, ne va jamais seul dans une voie latérale après la rivière.', 'Prends une vague latérale seulement si leurs plongeurs sont visibles.', 'Prends la vague latérale du côté où ta vision est posée.')),
      phase(1500, 9999, 'Combats groupés', 'Frappe ce qui est à portée, en reculant. Arrive en dernier, pars en premier.', 'Tu es la source de dégâts : tant que tu es en vie, le combat est gagnable.', 'Si tu es focalisé à chaque combat, regarde l\'onglet Champ Select pour l\'objet défensif.'),
    ],
  };
}

function support(x) {
  const { me, L, carry, A } = x; const ad = x.ally.BOTTOM; const n = ad?.name || 'ton tireur'; const eng = is('engage', me); const heal = is('enchant', me); const jgl = x.ally.JUNGLE;
  return {
    style: eng ? 'Support d\'engagement : c\'est toi qui décides quand le combat commence.' : heal ? 'Support de protection : garde ton carry en vie, il fera le reste.' : 'Support de dégâts : use-les en voie, puis contrôle la rivière.',
    phases: [
      phase(0, 210, 'Premières vagues', eng ? 'Avance au niveau 2 et attaque le premier qui se place mal.' : 'Frappe à chaque fois qu\'ils vont chercher un sbire.', eng ? 'Un contrôle au niveau 2 donne souvent un kill ou un Saut éclair.' : 'Chaque point de vie perdu les oblige à reculer.', `Si ${n} est loin derrière, n'engage pas : tu serais seul.`),
      phase(210, 840, 'Gagne la voie, puis bouge', L(`Attaque seulement si ${n} peut suivre. Quand ${n} rentre à la base, pose une balise dans la rivière.`, `Écrasez la vague, puis va ${A.lane === 'BOTTOM' ? 'au milieu' : LANE[A.lane].a} avec ${jgl?.name || 'ton jungler'}.`, 'Bouge sur chaque vague écrasée, puis reviens avant la suivante. Pose la vision du Dragon une minute avant.'), 'Un support qui ne fait que rester perd la moitié de son utilité.', `Si ${n} se fait plonger dès que tu pars, reste.`),
      phase(840, 1500, 'Reste avec le plus fort', eng ? `Marche devant ${carry.name} et ouvre le combat pour ce joueur.` : `Reste collé à ${carry.name}.`, L('Un carry bien protégé gagne seul des parties en bas élo.', 'Ta vision décide qui se fait surprendre.', 'La vision posée tôt décide de l\'objectif suivant.'), 'Si un autre allié a beaucoup plus d\'objets, suis plutôt cet allié.'),
      phase(1500, 9999, 'Fin de partie', 'Pose la vision avec quelqu\'un, jamais seul. Garde ton contrôle pour celui qui plonge.', 'Un support mort avant le Baron, c\'est le Baron perdu.', eng ? 'Si une cible est isolée, engage sans attendre.' : 'Si vous êtes devant, nettoie leur vision avant de lancer un objectif.'),
    ],
  };
}

const BUILD = { JUNGLE: jungle, TOP: topLane, MIDDLE: midLane, BOTTOM: adc, UTILITY: support };

/**
 * @param slots { ally: {TOP: champion, ...}, foe: {...} } champions Data Dragon par poste (les manquants sont permis)
 */
export function gamePlan({ role, me, ally, foe, team = null, mode = 'CLASSIC', level, meta = null, stats = null, items = null, record = null }) {
  if (!BUILD[role] || !me) return null;
  const roleOf = (c, enemy) => Object.keys(enemy ? foe : ally).find((r) => (enemy ? foe : ally)[r] === c) || role;
  const x = { me, role, ally, foe, team, meta, roleOf, level: level.key, vs: foe[role] || null, L: (a, b, c) => ({ bas: a, moyen: b, haut: c })[level.key] };
  const mine = role === 'UTILITY' ? 'BOTTOM' : role;
  const rated = LANES.map((l) => rateLane(l, x)).filter((l) => l.allies.length && (role === 'JUNGLE' || l.lane !== mine)).sort((p, q) => q.score - p.score);
  if (!rated.length) return null; // équipe encore trop incomplète pour choisir
  [x.A, x.B = x.A] = rated;
  const worth = (c) => (is('late', c) ? 2 : 0) + (c.tags.includes('Marksman') ? 1.5 : 0) + (is('early', c) ? 0.5 : 0) - (is('tough', c) ? 2 : 0) - (is('enchant', c) || is('engage', c) ? 2 : 0);
  x.carry = Object.entries(ally).filter(([r, c]) => c && c !== me && r !== 'UTILITY').map(([, c]) => c).sort((p, q) => worth(q) - worth(p))[0] || me;
  const { style, phases } = BUILD[role](x);
  // Le premier tour suit les horaires de la Faille classique : pas de route précise en Swiftplay.
  const botSide = x.A.lane === 'BOTTOM' || (x.A.lane === 'MIDDLE' && x.B.lane === 'BOTTOM');
  const clear = role === 'JUNGLE' && mode !== 'SWIFTPLAY' ? firstClear({ me, foe: x.vs, team, A: x.A, laneA: LANE[x.A.lane], botSide, stats, items, level: level.key }) : null;
  if (clear && team) { phases[0].do = `${clear.route[team].join(', ')}. ${clear.kind === 'three' ? `Puis gank ${LANE[x.A.lane].a}.` : `Tu finis ${clear.ends}.`}`; phases[0].or = clear.cards[0].or; }
  if (clear?.kind === 'three' && phases[1].title === 'Camps, puis gank') phases[1].do = `Après ce premier gank, réussi ou non : ${phases[1].do.charAt(0).toLowerCase()}${phases[1].do.slice(1)}`;
  // Swiftplay va plus vite : mêmes étapes, bornes rapprochées.
  const k = mode === 'SWIFTPLAY' ? 0.7 : 1;
  const pub = (l) => ({ lane: l.lane, allies: l.allies.map(ref), foes: l.foes.map(ref), why: l.good.slice(0, 3), against: l.bad.slice(0, 2), odds: role === 'JUNGLE' ? gankOdds(l.allies, l.foes) : null });
  const { A, B } = x; const leave = role === 'JUNGLE' && rated.length === 3 ? rated[2] : null; const close = rated.length > 1 && A.score - B.score < 0.35;
  return {
    role, champ: ref(me), level, style, headline: role === 'JUNGLE' ? `Joue ${LANE[A.lane].le}` : phases[1].title, second: role === 'JUNGLE' && rated.length > 1 ? `puis ${LANE[B.lane].le}` : null, close,
    first: pub(A), then: rated.length > 1 ? pub(B) : null, leave: leave && pub(leave),
    change: role === 'JUNGLE' && rated.length > 1 ? `${cap(LANE[A.lane].le)} a déjà deux morts de retard sans toi ? Passe ${LANE[B.lane].a}. Aide la voie qui gagne, pas celle qui coule.` : null,
    clear, tempo: tempo({ me, role, ally, foe, record }),
    phases: phases.map((p) => ({ ...p, from: Math.round(p.from * k), to: p.to >= 9999 ? null : Math.round(p.to * k) })),
  };
}
const ref = (c) => ({ key: Number(c.key), id: c.id, name: c.name });

/** Étape en cours : ne dépend que de l'horloge. */
export const stepAt = (plan, t) => (plan ? plan.phases.find((p) => t >= p.from && (p.to === null || t < p.to)) || null : null);
