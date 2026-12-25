import { dist, EPIC, PIT, zone } from './context.js';
import { kGold, mmss, signed, sum } from '../util.js';

/**
 * Replay Quiz : des moments réels de tes parties, coupés juste avant la suite.
 *
 * La bonne réponse vient des mêmes règles que l'analyse d'après-match, et seulement quand la confiance est suffisante.
 * Les adversaires ne sont pas dessinés avant ta réponse : tu ne les voyais pas forcément. Les positions viennent d'un relevé par minute.
 * « Conséquence possible » est une lecture, pas une prédiction : la seule suite certaine est celle qui s'est produite.
 */
export const KINDS = { seul: 'Avancer seul', nombre: 'Combat en infériorité', objectif: 'Préparer un objectif', echange: 'Échanger un objectif', avantage: 'Convertir un avantage', combat: 'Prendre le bon combat' };
const EN = { dragon: 'le Dragon', baron: 'le Baron', herald: 'le Héraut', grub: 'les Larves' };
/** Nom avec article d'un objectif lu dans l'état de la partie. */
const the = (o) => ({ grubs: 'les Larves', elder: 'l\'Ancestral', baron: 'le Baron', herald: 'le Héraut', dragon: 'le Dragon' })[o.key] || o.name;
const plural = (n, a, b = `${a}s`) => `${n} ${n > 1 ? b : a}`;

export function buildQuiz(c, { deaths, objectives, fights, windows, teamDiff }) {
  if (!c.has.positions) return []; const { me, opp, M, kills } = c; const jgl = me.role === 'jungle'; const out = [];
  const farm = jgl ? 'Reculer et faire tes camps' : 'Reculer et farmer';
  const make = (kind, t, conf, labels, a, extra = []) => {
    if (t < 150 || !c.aliveAt(me.id, t)) return; const p = c.posAt(me.id, t); if (!p) return;
    const obj = c.objectives(t).filter((o) => o.state === 'up' || (o.state === 'soon' && o.in <= 90)); const lvl = [me, opp].map((x) => x && Math.floor(c.at(t, x.id, 'level') || 1)); const gold = c.cur(t);
    const allies = c.allies.filter((x) => x.id !== me.id && c.aliveAt(x.id, t)).map((x) => ({ champ: x.champ, pos: c.posAt(x.id, t) })).filter((x) => x.pos); const by = allies.filter((x) => dist(x.pos, p) < 2600).length;
    const until = Math.min(t + 90, M.duration); const ev = M.events.filter((e) => e.t > t && e.t <= until); const k = (o) => ev.filter((e) => e.type === 'kill' && c.mine(e) === o).length;
    const got = (o) => [...new Set(ev.filter((e) => c.mine(e) === o && (EPIC.includes(e.type) || ['tower', 'inhib'].includes(e.type))).map((e) => EN[e.type] || (e.type === 'tower' ? 'une tour' : 'un inhibiteur')))];
    const swing = Math.round(teamDiff(until) - teamDiff(t)); const died = ev.find((e) => e.type === 'kill' && e.victim === me.id);
    out.push({
      id: `${kind}-${Math.round(t)}`, kind, t: Math.round(t), conf,
      facts: [`${c.alive(c.allies, t)} contre ${c.alive(c.foes, t)} en vie`, `${signed(Math.round(teamDiff(t) / 100) * 100)} or pour ton équipe`, opp && `niveau ${lvl[0]}, ${opp.champ.name} niveau ${lvl[1]}`, `position : ${zone(p, me.team)}`, by ? `${plural(by, 'allié proche', 'alliés proches')}` : 'aucun allié proche', ...obj.slice(0, 2).map((o) => (o.state === 'up' ? `${o.name} disponible` : `${o.name} dans ${mmss(o.in)}`)), gold >= 1000 ? `environ ${kGold(gold)} or en poche` : null, ...extra].filter(Boolean),
      map: { team: me.team, me: { champ: me.champ, x: Math.round(p.x), y: Math.round(p.y) }, allies: allies.map((x) => ({ champ: x.champ, x: Math.round(x.pos.x), y: Math.round(x.pos.y) })), pits: [...new Set(obj.map((o) => (o.pit === 'bot' ? 'dragon' : 'baron')))].map((x) => ({ x: PIT[x].x, y: PIT[x].y })) },
      options: [['fight', 'Engager le combat'], ['farm', farm], ['prep', 'Préparer l\'objectif'], ['group', 'Rejoindre ton équipe']].map(([id, label]) => ({ id, label: labels[id] || label })),
      answer: { ...a, foes: c.foes.filter((x) => c.aliveAt(x.id, t)).map((x) => ({ champ: x.champ, pos: c.posAt(x.id, t) })).filter((x) => x.pos).map((x) => ({ champ: x.champ, x: Math.round(x.pos.x), y: Math.round(x.pos.y) })),
        next: `Dans les 90 secondes : ${[`${plural(k(true), 'kill')} pour vous, ${k(false)} pour eux`, got(true).length && `vous prenez ${got(true).join(' et ')}`, got(false).length && `ils prennent ${got(false).join(' et ')}`, died && `tu meurs à ${mmss(died.t)}`, Math.abs(swing) >= 300 && `écart d'or ${signed(swing)}`].filter(Boolean).join(', ')}.` },
    });
  };

  for (const d of deaths.filter((x) => x.avoidable && x.conf >= 0.5 && x.x !== undefined)) {
    const t = d.t - 20; const near = c.objectives(t).find((o) => o.state === 'up' || (o.state === 'soon' && o.in <= 75));
    if (['overextend', 'ambush'].includes(d.cat)) {
      make('seul', t, d.conf, { fight: 'Continuer à avancer' }, { best: near ? ['prep', 'group'] : ['farm', 'group'], ok: near ? ['farm'] : [], did: 'fight', didText: 'Tu es resté avancé, sans allié à côté.', why: `${d.cause} ${d.better}`, effects: { fight: 'Tu peux gagner une vague ou un kill, mais personne ne peut t\'aider si plusieurs adversaires arrivent.', farm: 'Tu perds un peu de terrain et tu gardes ta vie, ton or et ton niveau.', prep: near ? `Tu es en place pour ${the(near)} avant eux.` : 'Aucun objectif n\'est assez proche : tu attendrais pour rien.', group: 'Tu deviens plus dur à attraper, et ton équipe joue en surnombre.' } });
    } else if (d.cat === 'badfight' && d.foes >= (d.allies ?? 0) + 2) {
      make('nombre', d.t - 12, d.conf, {}, { best: ['farm'], ok: ['group'], did: 'fight', didText: 'Tu as pris le combat.', why: `${d.cause} ${d.better}`, effects: { fight: 'À deux de moins, il faut un exploit pour s\'en sortir sans mort.', farm: 'Tu cèdes la zone, mais ils n\'ont rien à tuer.', prep: 'L\'objectif se jouerait aussi en infériorité.', group: 'Bon réflexe si tes alliés sont en vie et peuvent te rejoindre à temps.' } }, [`combat proche, environ ${(d.allies ?? 0) + 1} contre ${d.foes}`]);
    } else if (d.cat === 'beforeObj' && d.lost && d.aliveUs >= 4 && d.aliveUs >= d.aliveThem) {
      make('objectif', t, d.conf, { fight: 'Tenter un dernier combat' }, { best: ['prep'], ok: ['group', 'farm'], did: 'fight', didText: `Tu meurs ${Math.round(c.M.events.find((e) => EPIC.includes(e.type) && !c.mine(e) && e.t > d.t)?.t - d.t)} s avant ${EN[d.lost]}.`, why: `Ta mort laisse ${EN[d.lost]} à l'adversaire. ${d.better}`, effects: { fight: 'Un kill aide, mais une mort donne l\'objectif.', farm: 'Tu restes en vie, sans aider à prendre la zone.', prep: 'Tu arrives vivant et le premier : c\'est l\'adversaire qui doit venir te chercher.', group: 'Tu arrives à plusieurs, un peu plus tard.' } });
    }
  }
  for (const o of objectives) {
    const t = o.t - 60; const name = EN[o.type]; const fought = kills.some((k) => k.t > t && k.t <= o.t && (k.killer === me.id || k.assists.includes(me.id)));
    const fx = { fight: `Un combat gagné ailleurs n'empêche pas de perdre ${name}.`, farm: jgl ? 'Deux camps de plus, et l\'objectif en moins.' : 'Une vague de plus, et l\'objectif en moins.', prep: 'Tu entres dans la zone avant eux et tu choisis le combat.', group: 'Tu arrives avec du monde, mais peut-être en second.' };
    if (!o.ours && ['absent', 'recall'].includes(o.key)) make('objectif', t, 0.6, o.key === 'recall' ? { farm: 'Rentrer à la base maintenant' } : {}, { best: ['prep'], ok: ['group'], did: fought && o.key === 'absent' ? 'fight' : 'farm', didText: o.key === 'recall' ? 'Tu es rentré à la base.' : fought ? 'Tu t\'es battu ailleurs.' : 'Tu étais loin de la zone.', why: o.text, effects: o.key === 'recall' ? { ...fx, farm: 'Tu reviens avec tes objets, mais après la bataille. Ce retour devait se faire une minute plus tôt.' } : fx });
    else if (o.ours && o.present && o.early && o.type !== 'grub') make('objectif', t, 0.65, {}, { best: ['prep'], ok: ['group'], did: 'prep', didText: 'Tu étais en place avant.', why: `${o.text} Être là 45 secondes avant laisse le choix du combat.`, effects: fx });
    else if (!o.ours && o.verdict === 'Bien échangé' && c.alive(c.allies, o.t - 15) < c.alive(c.foes, o.t - 15)) make('echange', o.t - 15, 0.65, { farm: 'Prendre autre chose à l\'opposé', prep: `Aller contester ${name}` }, { best: ['farm'], ok: [], did: o.present ? 'prep' : 'farm', didText: o.present ? `Tu étais près de l'objectif pendant que ton équipe prenait autre chose.` : 'Tu as laissé l\'objectif, et ton équipe a pris autre chose.', why: o.text, effects: { fight: `À ${o.up} contre ${o.down}, un combat perdu coûterait plus que l'objectif.`, farm: 'Tu perds l\'objectif, mais tu prends une valeur proche sans risque.', prep: `Contester à ${o.up} contre ${o.down} revient souvent à donner aussi des kills.`, group: 'Utile seulement si le groupe part prendre quelque chose.' } });
  }
  for (const w of windows.filter((x) => x.meAlive && x.until - x.t >= 18)) {
    const t = w.t + 2; const good = w.gains.length > 0; const mineLater = kills.some((k) => k.t > t && k.t <= w.until && k.killer === me.id); const shop = c.shops.some((s) => s.t > t && s.t <= w.until + 15); const cs = (c.at(Math.min(w.until + 30, M.duration), me.id, 'cs') || 0) - (c.at(t, me.id, 'cs') || 0);
    const did = good ? 'prep' : shop ? 'group' : mineLater ? 'fight' : cs >= 8 ? 'farm' : null; const names = { 'Baron Nashor': 'le Baron', Dragon: 'le Dragon', 'Dragon ancestral': 'l\'Ancestral', Héraut: 'le Héraut', 'Larves du Néant': 'les Larves' }; const target = w.open.find((x) => x === 'Baron Nashor') || w.open[0]; const [up, down] = [c.alive(c.allies, t), c.alive(c.foes, t)];
    if (up - down < 2) continue;
    // L'objectif doit être atteignable : on ne demande pas de prendre les Larves depuis la voie du bas en 20 secondes.
    const here = c.posAt(me.id, t); const pit = target && (['Dragon', 'Dragon ancestral'].includes(target) ? PIT.dragon : PIT.baron); if (!here || (pit && dist(here, pit) > 320 * (w.until - w.t) * 0.8)) continue;
    make('avantage', t, 0.6, { fight: 'Chercher un autre kill', farm: 'Retourner farmer', prep: target ? `Prendre ${names[target] || target}` : 'Pousser vers une tour', group: 'Rentrer acheter' }, { best: ['prep'], ok: [], did, didText: did === null ? 'Ton choix exact n\'est pas lisible dans les données. Rien n\'a été pris.' : { prep: `Ton équipe a pris : ${w.gains.join(', ')}.`, group: 'Tu es rentré à la base.', fight: 'Tu as cherché un autre kill.', farm: 'Tu es reparti farmer.' }[did], why: good ? `À ${up} contre ${down}, personne ne peut vraiment vous arrêter. ${w.verdict}` : w.verdict, effects: { fight: 'Les survivants reculent : la fenêtre se ferme pendant la poursuite.', farm: 'Tu gagnes un peu d\'or, ils reviennent sans avoir rien perdu.', prep: `Environ ${Math.round(w.until - w.t)} secondes à ${up} contre ${down} : c'est le moment le plus sûr.`, group: 'Tes objets attendront 20 secondes, pas cette fenêtre.' } }, [`fenêtre d'environ ${Math.round(w.until - w.t)} s`]);
  }
  for (const f of fights.filter((x) => x.good && x.mineIn && !x.died && x.us >= x.them && x.wonK >= x.lostK + 2)) make('combat', f.t - 8, 0.6, {}, { best: ['fight'], ok: ['group'], did: 'fight', didText: 'Tu as pris le combat, et ton équipe l\'a gagné.', why: `À environ ${f.us} contre ${f.them}, le combat était en votre faveur.${f.gains.length ? ` Il a donné : ${f.gains.join(', ')}.` : ' Rien n\'a été pris derrière : la suite était à améliorer.'}`, effects: { fight: 'Le nombre est bon et tes alliés sont là : c\'est ce genre de combat qu\'il faut prendre.', farm: 'Tes alliés se battraient avec un joueur de moins.', prep: 'Possible, mais l\'adversaire te suivrait avec le même nombre.', group: 'Bien si tu es un peu loin, sinon tu arrives en retard.' } }, [`combat proche, environ ${f.us} contre ${f.them}`]);

  // Au plus quatre moments par partie, de types différents d'abord, espacés d'au moins une minute.
  // Deux au plus ont « l'objectif » pour bonne réponse : sinon il suffirait de toujours cliquer dessus.
  const kept = []; const byKind = ['nombre', 'combat', 'echange', 'seul', 'objectif', 'avantage'].map((k) => out.filter((q) => q.kind === k).sort((a, b) => b.conf - a.conf));
  for (let i = 0; kept.length < 4 && i < 4; i++) for (const l of byKind) { const q = l[i]; if (q && kept.length < 4 && !kept.some((x) => Math.abs(x.t - q.t) < 60) && (q.answer.best[0] !== 'prep' || kept.filter((x) => x.answer.best[0] === 'prep').length < 2)) kept.push(q); }
  return kept.sort((a, b) => a.t - b.t);
}

export const score = (q, choice) => (q.answer.best.includes(choice) ? 1 : q.answer.ok.includes(choice) ? 0.5 : 0);
/** Question envoyée à l'écran : sans la réponse ni la suite. */
export const hide = (q, g) => { const { answer, conf, ...rest } = q; return { ...rest, game: g.id, date: g.date, champ: g.me.champ, role: g.me.role }; };

/** Prochaine question : jamais vue d'abord, puis les erreurs de plus de deux jours. Tire d'abord la bonne réponse, puis la situation :
 * aucune réponse ne domine tant qu'il reste des questions de chaque sorte. */
export function nextQuestion(games, answers, rnd = Math.random) {
  const seen = new Map(answers.map((a) => [`${a.game}/${a.qid}`, a])); const all = games.flatMap((g) => (g.coach?.quiz || []).map((q) => ({ g, q })));
  let l = all.filter(({ g, q }) => !seen.has(`${g.id}/${q.id}`)); const left = l.length;
  if (!l.length) l = all.filter(({ g, q }) => { const a = seen.get(`${g.id}/${q.id}`); return a.result < 1 && Date.now() - a.at > 2 * 86400000; });
  if (!l.length) return { total: all.length, left: 0, question: null };
  const best = [...new Set(l.map((x) => x.q.answer.best[0]))].sort(); const want = best[Math.floor(rnd() * best.length)]; const c = l.filter((x) => x.q.answer.best[0] === want); const x = c[Math.floor(rnd() * c.length)];
  return { total: all.length, left, question: hide(x.q, x.g) };
}
export function quizStats(answers) {
  const by = Object.entries(KINDS).map(([kind, label]) => { const l = answers.filter((a) => a.kind === kind); return { kind, label, n: l.length, score: l.length ? sum(l, (a) => a.result) / l.length : null }; }).filter((x) => x.n);
  const real = answers.filter((a) => a.did !== null && a.did !== undefined);
  return { n: answers.length, score: answers.length ? sum(answers, (a) => a.result) / answers.length : null, real: real.length >= 5 ? sum(real, (a) => a.did) / real.length : null, by };
}
