import { depth, dist, EPIC, PIT, zone } from './context.js';
import { kGold, mmss, signed, sum } from '../util.js';

/**
 * Replay Quiz : des moments réels de tes parties, coupés juste avant la suite.
 *
 * La bonne réponse vient des mêmes règles que l'analyse d'après-match, et seulement quand la confiance est suffisante.
 * Avant ta réponse, seuls les adversaires impliqués dans un événement public des 30 dernières secondes sont dessinés : les autres, tu ne les voyais pas forcément.
 * Les positions viennent d'un relevé par minute : chacune porte `gap`, l'écart en secondes avec le relevé le plus proche.
 * « Conséquence possible » est une lecture, pas une prédiction : la seule suite certaine est celle qui s'est produite.
 */
/** Huit catégories, celles de l'écran. Chaque situation appartient à une seule. */
export const CATS = { macro: 'Décisions macro', objectifs: 'Préparation des objectifs', vagues: 'Gestion des vagues', placement: 'Positionnement', combat: 'Prise de combat', vision: 'Vision', jungler: 'Gestion du jungler', economie: 'Économie et achats' };
/** `skill` : ce que la question travaille. `trap` : l'erreur classique. `keys` : les critères qui pèsent dans la réponse. */
const KIND = {
  seul: { cat: 'placement', skill: 'Savoir jusqu\'où avancer quand personne n\'est à côté de toi.', trap: 'Avancer « juste encore un peu » parce que rien ne s\'est passé jusque-là.', keys: ['force', 'retreat', 'vision'] },
  jungler: { cat: 'jungler', skill: 'Tenir compte du jungler adverse quand il n\'est pas visible.', trap: 'Jouer comme si leur jungler était loin, sans aucun signe de lui.', keys: ['retreat', 'vision', 'timing'] },
  invade: { cat: 'jungler', skill: 'Profiter de la mort du jungler adverse.', trap: 'Finir ses propres camps alors que les siens sont libres.', keys: ['timing', 'force', 'objective'] },
  nombre: { cat: 'combat', skill: 'Compter avant d\'engager.', trap: 'Se battre parce qu\'un allié a déjà commencé.', keys: ['force', 'retreat'] },
  combat: { cat: 'combat', skill: 'Reconnaître un bon combat et ne pas le laisser passer.', trap: 'Hésiter, puis arriver quand il est fini.', keys: ['force', 'resources'] },
  objectif: { cat: 'objectifs', skill: 'Être en place avant que l\'objectif apparaisse.', trap: 'Prendre une dernière vague et arriver en retard.', keys: ['objective', 'timing', 'force'] },
  echange: { cat: 'macro', skill: 'Céder un objectif et prendre autre chose à la place.', trap: 'Contester par principe, et perdre l\'objectif plus des kills.', keys: ['force', 'objective', 'retreat'] },
  avantage: { cat: 'macro', skill: 'Transformer un avantage numérique en objectif.', trap: 'Poursuivre les survivants pendant que le temps passe.', keys: ['force', 'timing', 'objective'] },
  balise: { cat: 'vision', skill: 'Éclairer avant de traverser la rivière.', trap: 'Garder sa balise « pour plus tard » et avancer sans rien voir.', keys: ['vision', 'retreat', 'force'] },
  vague: { cat: 'vagues', skill: 'Choisir le moment de ton retour à la base.', trap: 'Rentrer dès qu\'on a assez d\'or, sans regarder la vague.', keys: ['timing', 'resources'] },
  achat: { cat: 'economie', skill: 'Dépenser ton or avant de te battre.', trap: 'Rester pour une dernière action avec un objet entier en poche.', keys: ['resources', 'timing', 'retreat'] },
};
export const catOf = (kind) => KIND[kind]?.cat || 'macro';
const KEY = { objective: 'Contrôle de l\'objectif', force: 'Rapport de force', vision: 'Vision', resources: 'Gestion des ressources', retreat: 'Options de repli', timing: 'Timing' };
/** Catégorie travaillée par chaque erreur récurrente. */
const FROM_ERROR = { overextend: 'placement', position: 'placement', ambush: 'jungler', badfight: 'combat', target: 'combat', beforeObj: 'objectifs', absent: 'objectifs', recall: 'objectifs', lateobj: 'objectifs', give: 'macro', windows: 'macro', gold: 'economie', slowitem: 'economie', defence: 'economie', farm: 'vagues', lane: 'vagues', wave: 'vagues', vision: 'vision', blind: 'vision' };
export const weakCats = (keys) => [...new Set(keys.map((k) => FROM_ERROR[k]).filter(Boolean))];
const AT = { top: 'en haut', jungle: 'en jungle', middle: 'au milieu', bottom: 'en bas', utility: 'en support' };
const NUM = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq']; const Cap = (x) => x.charAt(0).toUpperCase() + x.slice(1); const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l.at(-1)}` : l[0] || '');

const EN = { dragon: 'le Dragon', baron: 'le Baron', herald: 'le Héraut', grub: 'les Larves' };
/** Nom avec article d'un objectif lu dans l'état de la partie. */
const the = (o) => ({ grubs: 'les Larves', elder: 'l\'Ancestral', baron: 'le Baron', herald: 'le Héraut', dragon: 'le Dragon' })[o.key] || o.name;
const plural = (n, a, b = `${a}s`) => `${n} ${n > 1 ? b : a}`;

export function buildQuiz(c, { deaths, objectives, fights, windows, teamDiff, lane = null, invades = [] }) {
  if (!c.has.positions) return []; const { me, opp, M, kills } = c; const jgl = me.role === 'jungle'; const out = [];
  const farm = jgl ? 'Reculer et faire tes camps' : 'Reculer et farmer';
  const make = (kind, t, conf, labels, a, extra = []) => {
    if (t < 150 || !c.aliveAt(me.id, t)) return; const p = c.posAt(me.id, t); if (!p) return;
    const obj = c.objectives(t).filter((o) => o.state === 'up' || (o.state === 'soon' && o.in <= 90)); const lvl = [me, opp].map((x) => x && Math.floor(c.at(t, x.id, 'level') || 1)); const gold = c.cur(t);
    const mark = (x, pos) => ({ champ: x.champ, x: Math.round(pos.x), y: Math.round(pos.y), lvl: Math.floor(c.at(t, x.id, 'level') || 1), gap: Math.round(pos.gap) });
    const allies = c.allies.filter((x) => x.id !== me.id && c.aliveAt(x.id, t)).map((x) => ({ x, pos: c.posAt(x.id, t) })).filter((x) => x.pos); const close = allies.filter((x) => dist(x.pos, p) < 2600); const by = close.length; if (['seul', 'jungler', 'balise'].includes(kind) && by) return; // un allié était à côté : la question n'aurait pas de sens
    // Adversaires dont la position était publique : ils viennent de participer à un kill, un objectif ou une tour.
    const shown = (x) => M.events.filter((e) => e.t <= t && e.t > t - 30 && e.x && (e.killer === x.id || e.assists?.includes(x.id)) && ['kill', 'tower', ...EPIC].includes(e.type)).at(-1);
    const foes = c.foes.filter((x) => c.aliveAt(x.id, t)); const seen = foes.map((x) => ({ x, e: shown(x) })).filter((o) => o.e);
    const [up, down] = [c.alive(c.allies, t), c.alive(c.foes, t)]; const diff = Math.round(teamDiff(t) / 100) * 100;
    // « Prépare l'objectif » n'est un bon conseil ni en infériorité, ni si leur groupe tient déjà la fosse.
    const held = Object.values(PIT).some((x) => seen.filter((o) => dist(o.e, x) < 2600).length >= Math.max(3, by + 2)); if (a.best.includes('prep') && ['objectif', 'seul'].includes(kind) && (up < down || held)) return; const where = zone(p, me.team); const deep = depth(p, me.team);
    const wards = c.has.wards ? { mine: c.wards.filter((w) => w.who === me.id && w.t > t - 120 && w.t <= t).length, team: c.wards.filter((w) => c.byId[w.who]?.team === me.team && w.t > t - 120 && w.t <= t).length } : null;
    const oText = (o) => (o.state === 'up' ? 'disponible' : `dans ${mmss(o.in)}`); const soon = obj.filter((o) => o.state === 'soon').sort((x, y) => x.in - y.in)[0];
    const info = [
      { k: 'force', l: 'Rapport de force', v: `${up} contre ${down} en vie`, more: up < down ? 'tu es en infériorité' : up > down ? 'tu es en supériorité' : 'à égalité' },
      { k: 'gold', l: 'Écart d\'or', v: diff ? `${signed(diff)} pour ton équipe` : 'Équipes à égalité' },
      opp && { k: 'level', l: 'Niveaux', v: `toi ${lvl[0]}, ${opp.champ.name} ${lvl[1]}` },
      { k: 'pos', l: 'Position', v: Cap(where) },
      { k: 'near', l: 'Alliés proches', v: by ? and(close.map((o) => `${o.x.champ.name} (niv. ${Math.floor(c.at(t, o.x.id, 'level') || 1)})`)) : 'Aucun' },
      { k: 'foes', l: 'Adversaires repérés', v: seen.length ? and(seen.map((o) => o.x.champ.name)) : 'Aucun', more: `${foes.length - seen.length} sans signe depuis 30 s` },
      { k: 'obj', l: 'Objectifs', v: obj.length ? obj.slice(0, 3).map((o) => `${o.name} ${oText(o)}`).join(', ') : 'Aucun dans les 90 s' },
      { k: 'vision', l: 'Balises, 2 dernières minutes', v: wards ? `${wards.team} par ton équipe, dont ${wards.mine} par toi` : 'Nombre inconnu', more: wards ? 'emplacements non fournis par Riot' : null },
      gold >= 1000 && { k: 'wallet', l: 'Or en poche', v: `environ ${kGold(gold)}` }, ...extra,
    ].filter(Boolean);
    const story = [`Tu joues ${me.champ.name}${AT[me.role] ? ` ${AT[me.role]}` : ''}.`, `Position : ${where}.`, by ? `${Cap(NUM[by])} allié${by > 1 ? 's sont proches' : ' est proche'}.` : 'Aucun allié n\'est proche.', obj.length ? `${Cap(the(obj[0]))} ${obj[0].state === 'up' ? (obj[0].key === 'grubs' ? 'sont disponibles' : 'est disponible') : `${obj[0].key === 'grubs' ? 'apparaissent' : 'apparaît'} dans ${Math.floor(obj[0].in)} secondes`}.` : null].filter(Boolean).join(' ');
    const said = {
      objective: obj.length ? obj.slice(0, 2).map((o) => `${o.name} ${oText(o)}`).join(', ') : 'Aucun objectif dans les 90 secondes.', force: `${up} contre ${down} en vie, ${by ? `${plural(by, 'allié')} à côté de toi` : 'personne à côté de toi'}.`,
      vision: wards ? `${plural(wards.team, 'balise posée', 'balises posées')} par ton équipe en 2 minutes, ${wards.mine ? `dont ${wards.mine} par toi` : 'aucune par toi'}.` : 'Non mesurée sur cette partie.', resources: `${gold >= 100 ? `Environ ${kGold(gold)} or en poche` : 'Presque rien en poche'}${opp ? `, niveau ${lvl[0]} contre ${lvl[1]}` : ''}.`,
      retreat: `${deep > 0.54 ? 'Côté adverse : la sortie est longue' : deep < 0.46 ? 'De ton côté : tu peux reculer' : 'Sur la rivière : repli possible'}${by ? ', avec de l\'aide proche' : ', sans aide proche'}.`, timing: a.timing || (soon ? `${soon.name} dans ${mmss(soon.in)}.` : 'Pas de compte à rebours ici.'),
    };
    const K = KIND[kind]; const good = a.best.length + a.ok.length; const lure = obj.length > 0 && !a.best.includes('prep'); // un objectif attire, mais ce n'est pas la réponse
    const level = Math.max(1, Math.min(3, 1 + (good >= 2 ? 1 : 0) + (a.best.length >= 2 ? 1 : 0) + (lure ? 1 : 0) - (Math.abs(up - down) >= 2 || extra.some((x) => x.k === 'fight') ? 1 : 0))); delete a.timing;
    const until = Math.min(t + 90, M.duration); const ev = M.events.filter((e) => e.t > t && e.t <= until); const k = (o) => ev.filter((e) => e.type === 'kill' && c.mine(e) === o).length;
    const got = (o) => [...new Set(ev.filter((e) => c.mine(e) === o && (EPIC.includes(e.type) || ['tower', 'inhib'].includes(e.type))).map((e) => EN[e.type] || (e.type === 'tower' ? 'une tour' : 'un inhibiteur')))];
    const swing = Math.round(teamDiff(until) - teamDiff(t)); const died = ev.find((e) => e.type === 'kill' && e.victim === me.id);
    out.push({
      id: `${kind}-${Math.round(t)}`, kind, cat: K.cat, skill: K.skill, level, t: Math.round(t), conf, story, info,
      map: { team: me.team, me: mark(me, p), allies: allies.map((o) => mark(o.x, o.pos)), seen: seen.map((o) => ({ champ: o.x.champ, x: Math.round(o.e.x), y: Math.round(o.e.y), lvl: Math.floor(c.at(t, o.x.id, 'level') || 1), ago: Math.round(t - o.e.t) })), pits: [...new Map(obj.map((o) => [o.pit === 'bot' ? 'dragon' : 'baron', o])).entries()].map(([x, o]) => ({ x: PIT[x].x, y: PIT[x].y, label: `${o.name} ${o.state === 'up' ? 'disponible' : mmss(o.in)}` })) },
      options: [['fight', 'Engager le combat'], ['farm', farm], ['prep', 'Préparer l\'objectif'], ['group', 'Rejoindre ton équipe']].map(([id, label]) => ({ id, label: labels[id] || label })),
      answer: { ...a, trap: K.trap, keys: Object.keys(KEY).map((k) => ({ key: k, label: KEY[k], text: said[k], weighs: K.keys.includes(k) })), foes: foes.map((x) => ({ x, pos: c.posAt(x.id, t) })).filter((o) => o.pos).map((o) => mark(o.x, o.pos)),
        next: `Dans les 90 secondes : ${[`${plural(k(true), 'kill')} pour vous, ${k(false)} pour eux`, got(true).length && `vous prenez ${got(true).join(' et ')}`, got(false).length && `ils prennent ${got(false).join(' et ')}`, died && `tu meurs à ${mmss(died.t)}`, Math.abs(swing) >= 300 && `écart d'or ${signed(swing)}`].filter(Boolean).join(', ')}.` },
    });
  };

  for (const d of deaths.filter((x) => x.avoidable && x.conf >= 0.5 && x.x !== undefined)) {
    const t = d.t - 20; const near = c.objectives(t).find((o) => o.state === 'up' || (o.state === 'soon' && o.in <= 75));
    const k = kills.find((x) => x.victim === me.id && x.t === d.t); const jg = c.foes.find((x) => x.role === 'jungle');
    const sign = jg && M.events.filter((e) => e.t <= t && (e.killer === jg.id || e.victim === jg.id || e.assists?.includes(jg.id))).at(-1);
    if (d.cat === 'ambush' && !jgl && jg && k && [k.killer, ...k.assists].includes(jg.id) && (!sign || t - sign.t > 30)) {
      make('jungler', t, d.conf, { fight: 'Continuer à avancer', farm: 'Reculer vers ta tour', prep: 'Poser une balise côté rivière', group: 'Te rapprocher d\'un allié' }, { best: ['farm'], ok: ['prep', 'group'], timing: sign ? `Dernier signe de ${jg.champ.name} il y a ${mmss(t - sign.t)}.` : `${jg.champ.name} n'a donné aucun signe depuis le début.`, did: 'fight', didText: 'Tu es resté avancé.', why: `${d.cause} ${d.better}`, effects: { fight: 'Si leur jungler est de ton côté, tu te retrouves à un contre deux.', farm: 'Tu perds peut-être quelques sbires, et leur jungler s\'est déplacé pour rien.', prep: 'La balise te prévient, à condition de reculer dès qu\'elle le montre.', group: 'Utile si l\'allié est vraiment à portée. Sinon, le trajet est aussi risqué.' } }, [{ k: 'jungler', l: 'Leur jungler', v: jg.champ.name, more: sign ? `dernier signe il y a ${mmss(t - sign.t)}` : 'aucun signe jusqu\'ici' }]);
    } else if (['overextend', 'ambush'].includes(d.cat)) {
      make('seul', t, d.conf, { fight: 'Continuer à avancer' }, { best: near ? ['prep', 'group'] : ['farm', 'group'], ok: near ? ['farm'] : [], did: 'fight', didText: 'Tu es resté avancé, sans allié à côté.', why: `${d.cause} ${d.better}`, effects: { fight: 'Tu peux gagner une vague ou un kill, mais personne ne peut t\'aider si plusieurs adversaires arrivent.', farm: 'Tu perds un peu de terrain et tu gardes ta vie, ton or et ton niveau.', prep: near ? `Tu es en place pour ${the(near)} avant eux.` : 'Aucun objectif n\'est assez proche : tu attendrais pour rien.', group: 'Tu deviens plus dur à attraper, et ton équipe joue en surnombre.' } });
    } else if (d.cat === 'badfight' && d.attackers > 1 && d.foes >= (d.allies ?? 0) + 2) {
      make('nombre', d.t - 12, d.conf, {}, { best: ['farm'], ok: ['group'], did: 'fight', didText: 'Tu as pris le combat.', why: `${d.cause} ${d.better}`, effects: { fight: 'À deux de moins, il faut un exploit pour s\'en sortir sans mort.', farm: 'Tu cèdes la zone, mais ils n\'ont rien à tuer.', prep: 'L\'objectif se jouerait aussi en infériorité.', group: 'Bon réflexe si tes alliés sont en vie et peuvent te rejoindre à temps.' } }, [{ k: 'fight', l: 'Combat proche', v: `environ ${(d.allies ?? 0) + 1} contre ${d.foes}` }]);
    } else if (d.cat === 'beforeObj' && d.lost && d.aliveUs >= 4 && d.aliveUs >= d.aliveThem) {
      make('objectif', t, d.conf, { fight: 'Tenter un dernier combat', prep: `Préparer ${EN[d.lost]}` }, { best: ['prep'], ok: ['group', 'farm'], did: 'fight', didText: `Tu meurs juste avant qu'ils prennent ${EN[d.lost]}.`, why: `Ta mort laisse ${EN[d.lost]} à l'adversaire. ${d.better}`, effects: { fight: 'Un kill aide, mais une mort donne l\'objectif.', farm: 'Tu restes en vie, sans aider à prendre la zone.', prep: 'Tu arrives vivant et le premier : c\'est l\'adversaire qui doit venir te chercher.', group: 'Tu arrives à plusieurs, un peu plus tard.' } });
    }
  }
  for (const o of objectives) {
    const t = o.t - 60; const name = EN[o.type]; const fought = kills.some((k) => k.t > t && k.t <= o.t && (k.killer === me.id || k.assists.includes(me.id)));
    const fx = { fight: `Un combat gagné ailleurs n'empêche pas de perdre ${name}.`, farm: jgl ? 'Deux camps de plus, et l\'objectif en moins.' : 'Une vague de plus, et l\'objectif en moins.', prep: 'Tu entres dans la zone avant eux et tu choisis le combat.', group: 'Tu arrives avec du monde, mais peut-être en second.' };
    if (!o.ours && ['absent', 'recall'].includes(o.key)) make('objectif', t, 0.6, { prep: `Préparer ${name}`, ...(o.key === 'recall' && { farm: 'Rentrer à la base maintenant' }) }, { best: ['prep'], ok: ['group'], did: fought && o.key === 'absent' ? 'fight' : 'farm', didText: o.key === 'recall' ? 'Tu es rentré à la base.' : fought ? 'Tu t\'es battu ailleurs.' : 'Tu étais loin de la zone.', why: o.text, effects: o.key === 'recall' ? { ...fx, farm: 'Tu reviens avec tes objets, mais après la bataille. Ce retour devait se faire une minute plus tôt.' } : fx });
    else if (o.ours && o.present && o.early && o.type !== 'grub') make('objectif', t, 0.65, { prep: `Préparer ${name}` }, { best: ['prep'], ok: ['group'], did: 'prep', didText: 'Tu étais en place avant.', why: `${o.text} Être là 45 secondes avant laisse le choix du combat.`, effects: fx });
    else if (!o.ours && o.verdict === 'Bien échangé' && c.alive(c.allies, o.t - 15) < c.alive(c.foes, o.t - 15)) make('echange', o.t - 15, 0.65, { farm: 'Prendre autre chose à l\'opposé', prep: `Aller contester ${name}` }, { best: ['farm'], ok: [], did: o.present ? 'prep' : 'farm', didText: o.present ? `Tu étais près de l'objectif pendant que ton équipe prenait autre chose.` : 'Tu as laissé l\'objectif, et ton équipe a pris autre chose.', why: o.text, effects: { fight: `À ${o.up} contre ${o.down}, un combat perdu coûterait plus que l'objectif.`, farm: 'Tu perds l\'objectif, mais tu prends une valeur proche sans risque.', prep: `Contester à ${o.up} contre ${o.down} revient souvent à donner aussi des kills.`, group: 'Utile seulement si le groupe part prendre quelque chose.' } });
  }
  for (const w of windows.filter((x) => x.meAlive && x.until - x.t >= 18)) {
    const t = w.t + 2; const good = w.gains.length > 0; const mineLater = kills.some((k) => k.t > t && k.t <= w.until && k.killer === me.id); const shop = c.shops.some((s) => s.t > t && s.t <= w.until + 15); const cs = (c.at(Math.min(w.until + 30, M.duration), me.id, 'cs') || 0) - (c.at(t, me.id, 'cs') || 0);
    const did = good ? 'prep' : shop ? 'group' : mineLater ? 'fight' : cs >= 8 ? 'farm' : null; const names = { 'Baron Nashor': 'le Baron', Dragon: 'le Dragon', 'Dragon ancestral': 'l\'Ancestral', Héraut: 'le Héraut', 'Larves du Néant': 'les Larves' }; const target = w.open.find((x) => x === 'Baron Nashor') || w.open[0]; const [up, down] = [c.alive(c.allies, t), c.alive(c.foes, t)];
    if (up - down < 2) continue;
    // L'objectif doit être atteignable : on ne demande pas de prendre les Larves depuis la voie du bas en 20 secondes.
    const here = c.posAt(me.id, t); const pit = target && (['Dragon', 'Dragon ancestral'].includes(target) ? PIT.dragon : PIT.baron); if (!here || (pit && dist(here, pit) > 320 * (w.until - w.t) * 0.8)) continue;
    make('avantage', t, 0.6, { fight: 'Chercher un autre kill', farm: 'Retourner farmer', prep: target ? `Prendre ${names[target] || target}` : 'Pousser vers une tour', group: 'Rentrer acheter' }, { best: ['prep'], ok: [], timing: `Environ ${Math.round(w.until - w.t)} secondes avant le retour des morts.`, did, didText: did === null ? 'Ton choix exact n\'est pas lisible dans les données. Rien n\'a été pris.' : { prep: `Ton équipe a pris : ${w.gains.join(', ')}.`, group: 'Tu es rentré à la base.', fight: 'Tu as cherché un autre kill.', farm: 'Tu es reparti farmer.' }[did], why: good ? `À ${up} contre ${down}, personne ne peut vraiment vous arrêter. ${w.verdict}` : w.verdict, effects: { fight: 'Les survivants reculent : la fenêtre se ferme pendant la poursuite.', farm: 'Tu gagnes un peu d\'or, ils reviennent sans avoir rien perdu.', prep: `Environ ${Math.round(w.until - w.t)} secondes à ${up} contre ${down} : c'est le moment le plus sûr.`, group: 'Tes objets attendront 20 secondes, pas cette fenêtre.' } }, [{ k: 'window', l: 'Fenêtre', v: `environ ${Math.round(w.until - w.t)} s` }]);
  }
  for (const f of fights.filter((x) => x.good && x.mineIn && !x.died && x.us >= x.them && x.wonK >= x.lostK + 2)) make('combat', f.t - 8, 0.6, {}, { best: ['fight'], ok: ['group'], did: 'fight', didText: 'Tu as pris le combat, et ton équipe l\'a gagné.', why: `À environ ${f.us} contre ${f.them}, le combat était en votre faveur.${f.gains.length ? ` Il a donné : ${f.gains.join(', ')}.` : ' Rien n\'a été pris derrière : la suite était à améliorer.'}`, effects: { fight: 'Le nombre est bon et tes alliés sont là : c\'est ce genre de combat qu\'il faut prendre.', farm: 'Tes alliés se battraient avec un joueur de moins.', prep: 'Possible, mais l\'adversaire te suivrait avec le même nombre.', group: 'Bien si tu es un peu loin, sinon tu arrives en retard.' } }, [{ k: 'fight', l: 'Combat proche', v: `environ ${f.us} contre ${f.them}` }]);

  // Traverser sans éclairer : seulement si le nombre de balises est connu.
  for (const d of deaths.filter((x) => x.x !== undefined && x.cat !== 'sacrifice' && x.wards?.mine === 0 && x.t > 180 && x.allies === 0 && depth(x, me.team) > 0.5)) make('balise', d.t - 25, 0.55, { fight: 'Avancer tout de suite', farm: 'Rester de ton côté', prep: 'Poser une balise, puis avancer', group: 'Attendre un allié pour avancer' }, { best: ['prep', 'group'], ok: ['farm'], did: 'fight', didText: 'Tu as avancé sans avoir posé de balise depuis trois minutes.', why: `Tu meurs seul (${d.zone}), sans balise posée par toi dans les trois minutes d'avant. Riot ne dit pas si tu en avais une en réserve : si non, attendre un allié était le bon choix.`, effects: { fight: 'Tu découvres les adversaires en même temps qu\'ils te découvrent.', farm: 'Aucun risque, mais tu laisses la zone à l\'adversaire.', prep: 'Tu vois qui arrive avant d\'être trop loin pour reculer.', group: 'À deux, une embuscade devient un combat.' } });
  // Retour qui coûte une vague. L'état exact de la vague n'existe dans aucune API : on ne connaît que les sbires perdus.
  for (const r of (lane?.recalls || []).filter((x) => !jgl && !x.afterDeath && x.lostCs >= 8 && !c.objectives(x.t - 20).some((o) => o.state === 'soon' && o.in <= 45))) make('vague', r.t - 20, 0.55, { fight: 'Chercher un dernier échange', farm: 'Pousser la vague, puis rentrer', group: 'Rentrer tout de suite' }, { best: ['farm'], ok: ['group'], did: 'group', didText: 'Tu es rentré tout de suite.', why: `Ce retour t'a coûté environ ${r.lostCs} sbires par rapport à ton rythme habituel. Une vague poussée jusqu'à leur tour meurt chez eux pendant ton absence. Riot ne donne ni tes PV ni l'état de la vague : si tu étais presque mort, rentrer tout de suite restait juste.`, effects: { fight: 'Un échange raté te fait perdre la vague et ta vie.', farm: 'Tu rentres quelques secondes plus tard, sans rien perdre derrière toi.', prep: 'Bon réflexe si l\'objectif est proche, mais tu y vas sans tes objets.', group: 'Tu es en sécurité, et la vague qui arrive est perdue.' } });
  // Mourir avec un objet en poche.
  for (const d of deaths.filter((x) => x.gold && x.cat !== 'sacrifice')) {
    const t = d.t - 30; const held = c.cur(t); if (!(held >= 1200) || c.objectives(t).some((o) => o.state === 'soon' && o.in <= 60)) continue;
    make('achat', t, 0.6, { fight: 'Rester et chercher un combat', farm: jgl ? 'Prendre encore un camp' : 'Prendre encore une vague', group: 'Rentrer acheter' }, { best: ['group'], ok: ['farm'], did: 'fight', didText: 'Tu es resté sur la carte.', why: `Tu meurs 30 secondes plus tard avec environ ${kGold(d.gold)} or en poche. Cet or ne t'aidait pas dans le combat, et il n'est dépensé qu'après ta réapparition.`, effects: { fight: 'Tu te bats plus faible que ce que tu as gagné.', farm: 'Raisonnable si c\'est sûr et tout près, à condition de rentrer juste après.', prep: 'Sans objectif proche, tu attends sur place avec de l\'or inutile.', group: 'Tu reviens avec ton objet, et le prochain combat change.' } });
  }
  // Jungler adverse mort : ses camps sont libres.
  for (const i of invades.filter((x) => jgl && x.seconds >= 35)) {
    const t = i.t + 2; const o = c.objectives(t).find((x) => x.state === 'up' || (x.state === 'soon' && x.in <= 20)); const end = i.t + i.seconds; const act = kills.some((k) => k.t > t && k.t <= end && c.mine(k) && (k.killer === me.id || k.assists.includes(me.id))); const took = M.events.some((e) => EPIC.includes(e.type) && c.mine(e) && e.t > t && e.t <= end); const shop = c.shops.some((x) => x.t > t && x.t <= end);
    if (c.alive(c.allies, t) < c.alive(c.foes, t)) continue;
    const did = i.used ? 'farm' : took ? 'prep' : act ? 'fight' : shop ? 'group' : null;
    make('invade', t, 0.6, { fight: 'Ganker une voie', farm: 'Prendre les camps de leur jungle', prep: o ? `Prendre ${the(o)}` : 'Pousser une tour avec un allié', group: 'Rentrer à la base' }, { best: o ? ['prep', 'farm'] : ['farm'], ok: o ? ['fight'] : ['prep', 'fight'], timing: `Environ ${i.seconds} secondes avant que leur jungler soit de retour dans sa jungle.`, did, didText: did ? { farm: `Tu en as profité : ${i.gained} sbires de jungle gagnés.`, prep: 'Ton équipe a pris un objectif.', fight: 'Tu as participé à un kill.', group: 'Tu es rentré à la base.' }[did] : 'Ton choix exact n\'est pas lisible dans les données.', why: `Leur jungler est mort : pendant environ ${i.seconds} secondes, personne ne défend ses camps.${i.used ? '' : ` Tu n'as gagné que ${i.gained} sbires de jungle sur ce temps.`}`, effects: { fight: 'Bon choix si une voie est avancée. Tu laisses quand même ses camps.', farm: 'Tu prends de l\'or et de l\'expérience qu\'il n\'aura pas à son retour.', prep: o ? 'Sans jungler, ils n\'ont pas de Châtiment pour te le voler.' : 'Une tour ne disparaît pas, contrairement à cette fenêtre.', group: 'Tu perds toute la fenêtre.' } }, [{ k: 'window', l: 'Fenêtre', v: `environ ${i.seconds} s` }]);
  }

  // Au plus six moments par partie, de types différents d'abord, espacés d'au moins une minute.
  // Deux au plus ont « l'objectif » pour bonne réponse : sinon il suffirait de toujours cliquer dessus.
  const kept = []; const byKind = ['vague', 'achat', 'balise', 'jungler', 'invade', 'echange', 'nombre', 'combat', 'seul', 'objectif', 'avantage'].map((k) => out.filter((q) => q.kind === k).sort((a, b) => b.conf - a.conf));
  for (let i = 0; kept.length < 6 && i < 4; i++) for (const l of byKind) { const q = l[i]; if (q && kept.length < 6 && !kept.some((x) => Math.abs(x.t - q.t) < 60) && (q.answer.best[0] !== 'prep' || kept.filter((x) => x.answer.best[0] === 'prep').length < 2)) kept.push(q); }
  return kept.sort((a, b) => a.t - b.t);
}

export const score = (q, choice) => (q.answer.best.includes(choice) ? 1 : q.answer.ok.includes(choice) ? 0.5 : 0);
/** Question envoyée à l'écran : sans la réponse ni la suite. */
export const LEVELS = ['', 'Facile', 'Moyenne', 'Difficile'];
export const hide = (q, g) => { const { answer, conf, ...rest } = q; return { ...rest, category: CATS[q.cat], difficulty: LEVELS[q.level], game: g.id, date: g.date, champ: g.me.champ, role: g.me.role }; };

const all = (games) => games.flatMap((g) => (g.coach?.quiz || []).map((q) => ({ g, q, id: `${g.id}/${q.id}` })));
/** Tire d'abord la bonne réponse, puis la situation : aucune réponse ne domine tant qu'il reste des questions de chaque sorte. */
const draw = (l, rnd) => { const best = [...new Set(l.map((x) => x.q.answer.best[0]))].sort(); const want = best[Math.floor(rnd() * best.length)]; const c = l.filter((x) => x.q.answer.best[0] === want); return c[Math.floor(rnd() * c.length)]; };

export const LENGTH = 10;
/**
 * Questions d'une session. Jamais vues d'abord, puis les erreurs de plus de deux jours.
 * `mode` : « mix » (une sur deux vise tes erreurs récurrentes), une catégorie, ou « revoir » (tes mauvaises réponses).
 */
export function pickSession(games, answers, { mode = 'mix', weak = [], n = LENGTH } = {}, rnd = Math.random) {
  const by = new Map(answers.map((a) => [`${a.game}/${a.qid}`, a])); const pool = all(games); const out = [];
  const wrong = pool.filter((x) => by.has(x.id) && by.get(x.id).result < 1); const fresh = pool.filter((x) => !by.has(x.id));
  let l = mode === 'revoir' ? wrong : [...fresh]; if (CATS[mode]) l = l.filter((x) => x.q.cat === mode);
  const late = wrong.filter((x) => Date.now() - by.get(x.id).at > 2 * 86400000 && (!CATS[mode] || x.q.cat === mode));
  while (out.length < n) {
    if (!l.length) { l = late.filter((x) => !out.includes(x)); if (!l.length || mode === 'revoir') break; }
    const aim = mode === 'mix' && out.length % 2 === 0 ? l.filter((x) => weak.includes(x.q.cat)) : []; const x = draw(aim.length ? aim : l, rnd); out.push(x); l = l.filter((y) => y !== x);
  }
  return out.map((x) => ({ game: x.g.id, qid: x.q.id }));
}
/** Ce qui reste à faire, par catégorie. */
export function stock(games, answers) {
  const by = new Map(answers.map((a) => [`${a.game}/${a.qid}`, a])); const pool = all(games); const left = pool.filter((x) => !by.has(x.id));
  return { total: pool.length, left: left.length, wrong: pool.filter((x) => by.has(x.id) && by.get(x.id).result < 1).length, cats: Object.entries(CATS).map(([key, label]) => ({ key, label, left: left.filter((x) => x.q.cat === key).length })) };
}
const count = (l) => ({ right: l.filter((a) => a.result === 1).length, half: l.filter((a) => a.result > 0 && a.result < 1).length, wrong: l.filter((a) => a.result === 0).length });
export function quizStats(answers) {
  const by = Object.entries(CATS).map(([cat, label]) => { const l = answers.filter((a) => catOf(a.kind) === cat); return { cat, label, n: l.length, score: l.length ? sum(l, (a) => a.result) / l.length : null }; }).filter((x) => x.n);
  const real = answers.filter((a) => a.did !== null && a.did !== undefined);
  return { n: answers.length, ...count(answers), score: answers.length ? sum(answers, (a) => a.result) / answers.length : null, real: real.length >= 5 ? sum(real, (a) => a.did) / real.length : null, by };
}
