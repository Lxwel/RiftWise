import { buildContext, depth } from './context.js';
import { analyzeDeaths } from './deaths.js';
import { analyzeObjectives } from './objectives.js';
import { analyzeFights } from './fights.js';
import { analyzeLane, CS_GOAL } from './lane.js';
import { analyzeEconomy } from './economy.js';
import { analyzeJungle, jungleMetrics } from './jungle.js';
import { styleMetrics } from './style.js';
import { buildQuiz } from './quiz.js';
import { analyzeRole } from './role.js';
import { ERRORS, confLabel } from './taxonomy.js';
import { EXERCISES } from './training.js';
import { round1, signed, sum } from '../util.js';

/** À augmenter quand une règle change : les parties déjà analysées sont alors recalculées. */
export const ENGINE = 11;
const fr = (v) => String(round1(v)).replace('.', ',');
const n = (v, one, many = `${one}s`) => `${v} ${v > 1 ? many : one}`;

/** Rapport pédagogique d'une partie. `A` = analyse de base (fenêtres d'avantage, cibles, courbes). */
export function coachReport(M, dd, A, teamDiff) {
  const c = buildContext(M); const { me, opp } = c; const min = M.duration / 60;
  const deaths = analyzeDeaths(c); const objectives = analyzeObjectives(c, teamDiff); const fights = analyzeFights(c, A.targets); const lane = analyzeLane(c, deaths);
  const economy = M.goldIsEstimate ? null : analyzeEconomy(c, deaths, dd);

  const found = [];
  /** Une erreur n'est retenue que si la donnée qui la prouve existe et que la confiance est suffisante. */
  const add = (key, list, cost, conf, evidence) => { if (cost > 150 && conf >= 0.4) found.push({ key, title: ERRORS[key].title, cat: ERRORS[key].cat, severity: ERRORS[key].severity, count: Array.isArray(list) ? list.length : 1, cost: Math.round(cost), conf, confidence: confLabel(conf), evidence, drill: EXERCISES[key].how, at: Array.isArray(list) ? list.map((x) => x.t) : [] }); };
  const income = c.income() / 60; const price = (d) => 300 + income * d.back;
  const cat = (k) => deaths.filter((d) => d.cat === k && d.avoidable); const avg = (l) => (l.length ? sum(l, (d) => d.conf) / l.length : 0);
  for (const [key, text] of [['overextend', 'seul et loin côté adverse'], ['ambush', 'pris à plusieurs sans allié proche'], ['badfight', 'dans un combat perdu d\'avance'], ['position', 'en première victime d\'un combat groupé']]) { const l = cat(key); add(key, l, sum(l, price) * 1.1, avg(l), `${n(l.length, 'mort')} sur ${deaths.length} ${text}.`); }
  const bo = cat('beforeObj'); add('beforeObj', bo, sum(bo, (d) => price(d) + (({ baron: 2200, dragon: 900, herald: 700, grub: 500 })[d.lost] || 0) * 0.6), avg(bo), `${n(bo.length, 'objectif')} adverse${bo.length > 1 ? 's' : ''} pris pendant ta réapparition.`);
  const O = (k) => objectives.list.filter((o) => o.key === k);
  const ab = O('absent'); add('absent', ab, sum(ab, (o) => o.weight * 0.6), 0.6, `${n(ab.length, 'objectif contestable', 'objectifs contestables')} pris pendant que tu étais loin.`);
  const re = O('recall'); add('recall', re, sum(re, (o) => o.weight * 0.6), 0.75, `${n(re.length, 'retour')} à la base dans les 50 secondes avant un objectif perdu.`);
  const gi = O('give'); if (gi.length >= 2) add('give', gi, sum(gi, (o) => o.weight * 0.3), 0.5, `${n(gi.length, 'objectif cédé', 'objectifs cédés')} sans tour ni autre objectif en échange.`);
  const mw = A.windows.filter((w) => !w.gains.length && w.meAlive && w.until - w.t >= 15); add('windows', mw, mw.length * 550, 0.6, `${n(mw.length, 'avantage numérique', 'avantages numériques')} sur ${A.windows.length} sans tour ni objectif.`);
  const rich = deaths.filter((d) => d.gold && d.cat !== 'sacrifice'); const worse = rich.filter((d) => d.avoidable).length;
  if (c.has.wallet) add('gold', rich, (rich.length - worse) * 420 + worse * 160, 0.7, `${n(rich.length, 'mort')} avec plus de 1 300 or non dépensé.`);
  const cs = me.cs / min; const goal = CS_GOAL[me.role]; const d10 = opp && M.duration >= 600 && !M.goldIsEstimate ? Math.round((c.at(600, me.id, 'gold') || 0) - (c.at(600, opp.id, 'gold') || 0)) : null;
  if (goal && goal - cs > 0.8) add('farm', null, (goal - cs) * min * 21, 0.85, `${fr(cs)} sbires par minute, pour un repère de ${fr(goal)} ${me.role === 'jungle' ? 'en jungle' : `à ce poste`}${opp && opp.cs - me.cs > 15 ? `, et ${opp.cs - me.cs} de moins que ${opp.champ.name}` : ''}.`);
  if (d10 !== null && d10 < -500 && me.role !== 'utility') add('lane', null, -d10, 0.8, `${signed(d10)} or à 10 min face à ${opp.champ.name}.`);
  // Les balises n'ont pas de position dans les données : on sait seulement si TU en as posé une dans les trois minutes d'avant.
  const blind = c.has.wards && c.has.positions ? deaths.filter((d) => d.x !== undefined && d.cat !== 'sacrifice' && d.wards?.mine === 0 && d.t > 180 && depth(d, me.team) > 0.47) : null;
  if (blind?.length >= 2) add('blind', blind, blind.length * 260, 0.6, `${n(blind.length, 'mort')} sur ${deaths.length} sur la rivière ou côté adverse, sans balise posée par toi dans les 3 minutes d'avant.`);
  const wave = c.has.buys && !['utility', 'jungle'].includes(me.role) ? lane.recalls.filter((r) => !r.afterDeath && r.lostCs >= 8) : null;
  if (wave?.length) add('wave', wave, sum(wave, (r) => r.lostCs) * 21, 0.55, `${n(wave.length, 'retour')} à la base, pour environ ${sum(wave, (r) => r.lostCs)} sbires perdus.`);
  const after20 = c.has.positions ? objectives.list.filter((o) => o.t >= 1200 && o.verdict !== 'Mort avant l\'objectif' && c.aliveAt(me.id, o.t - 3)) : null; const lateobj = after20 && after20.filter((o) => !o.present && o.key !== 'absent' && o.good !== true);
  if (lateobj?.length >= 2 && lateobj.length >= after20.length / 2) add('lateobj', lateobj, lateobj.length * 300, 0.55, `Loin de ${lateobj.length} objectifs sur ${after20.length} après 20:00, alors que tu étais en vie.`);
  const vis = (me.vision || 0) / min; const ovis = opp ? (opp.vision || 0) / min : null;
  if (ovis && vis < ovis * 0.75) add('vision', null, (ovis - vis) * min * 45, 0.6, `${fr(vis)} par minute, contre ${fr(ovis)} pour ${opp.champ.name}.`);
  if (economy?.late > 120) add('slowitem', null, economy.late * 2.5, 0.7, `${economy.first.name} terminé ${fr(economy.late / 60)} min après le premier objet de ${opp.champ.name}.`);
  if (economy?.bad && min > 20) add('defence', null, 500, 0.5, economy.bad);
  const role = analyzeRole(c, fights, A.targets, dd); const aimed = role && !role.freeAim && role.job !== 'protect';
  if (aimed && role.missed.length >= 2 && role.checks.some((x) => x.key === 'targets' && x.verdict === 'ko')) add('target', role.missed, role.missed.length * 350, 0.5, `${role.missed.length} combats non gagnés où tu as aidé à tuer quelqu'un, mais aucune de leurs deux menaces.`);
  found.sort((a, b) => b.cost * (0.4 + b.conf) - a.cost * (0.4 + a.conf));

  // ---------- Indice de décision : seulement des situations jugeables, indépendant du KDA et du résultat ----------
  const judged = [
    ...deaths.filter((d) => d.avoidable).map((d) => ({ t: d.t, kind: 'mort évitable', good: false })),
    ...objectives.list.filter((o) => o.good !== null && o.verdict !== 'Mort avant l\'objectif').map((o) => ({ t: o.t, kind: 'objectif', good: o.good })),
    ...A.windows.filter((w) => w.meAlive).map((w) => ({ t: w.t, kind: 'avantage numérique', good: w.gains.length > 0 })),
    ...fights.filter((f) => f.good !== null && !(f.died && !f.good)).map((f) => ({ t: f.t, kind: 'combat', good: f.good })),
  ];
  const good = judged.filter((j) => j.good).length;
  const index = judged.length >= 5 ? Math.round((good / judged.length) * 100) : null;

  const jungle = analyzeJungle(c, objectives);
  const metrics = {
    ...jungleMetrics(jungle), ...styleMetrics(c, fights, A.axes, M.goldIsEstimate), blind: blind?.length ?? null, wave: wave?.length ?? null, lateobj: lateobj?.length ?? null, target: aimed ? role.missed.length : null,
    cs: round1(cs), vision: round1(vis), kp: A.axes.find((x) => x.key === 'kp')?.me ?? null, deaths: me.d, avoidable: deaths.filter((d) => d.avoidable).length, prep: objectives.prep === null ? null : Math.round(objectives.prep * 100), index, judged: judged.length, good,
    gold10: d10, firstItem: economy?.first ? round1(economy.first.t / 60) : null, windows: mw.length, gold: c.has.wallet ? rich.length : null, recall: c.has.buys ? re.length : null, absent: c.has.positions ? ab.length : null, give: gi.length,
    overextend: c.has.positions ? cat('overextend').length : null, ambush: c.has.positions ? cat('ambush').length : null, badfight: cat('badfight').length, position: c.has.positions ? cat('position').length : null, beforeObj: bo.length, defence: economy?.fits.length ? (economy.bad ? 1 : 0) : null,
  };
  const sources = [
    { label: 'Kills, objectifs et tours', ok: true, note: 'heure exacte' }, { label: 'Positions', ok: c.has.positions, note: c.has.positions ? 'une par minute, affinées par les kills' : 'absentes de cette source' },
    { label: 'Achats et retours à la base', ok: c.has.buys, note: c.has.buys ? 'heure de chaque achat' : 'absents de cette source' }, { label: 'Balises posées', ok: c.has.wards, note: c.has.wards ? 'nombre et heure, sans leur position' : 'absentes de cette source' },
    { label: 'Or', ok: !M.goldIsEstimate, note: M.goldIsEstimate ? 'estimé par la valeur des objets' : M.wallet ? 'relevé toutes les 10 secondes' : 'relevé chaque minute' },
    { label: 'Qui a frappé qui', ok: Boolean(role?.detail), note: role?.detail ? 'dégâts reçus par chaque ennemi avant sa mort' : 'demande ta clé Riot' },
    { label: 'Vagues, échanges de coups, sorts utilisés, champ de vision', ok: false, note: 'fournis par aucune API : à revoir en replay' },
  ];
  return { engine: ENGINE, deaths, objectives: objectives.list, fights, lane, economy, jungle, role, quiz: buildQuiz(c, { deaths, objectives: objectives.list, fights, windows: A.windows, teamDiff, lane, invades: A.invades }), findings: found.slice(0, 5), minor: found.slice(5), index, judged, metrics, sources };
}
