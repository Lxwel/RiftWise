import { champ, day, esc, ic, mmss, nf, pct, plural, ROLE } from '../lib.js';
import { face, rift } from './coach.js';

const L = 'ABCD'; const S = 400;
const INFO = { force: 'swords', gold: 'coin', level: 'level', pos: 'mapPin', near: 'group', foes: 'warn', obj: 'flag', vision: 'eye', wallet: 'wallet', fight: 'swords', window: 'clock', jungler: 'tree' };
const RESULT = (r) => (r === 1 ? ['up', 'check', 'Bonne décision'] : r > 0 ? ['gold', 'check', 'Acceptable'] : ['down', 'cross', 'À éviter ici']);
const cls = (r) => (r === null ? '' : r === 1 ? 'r1' : r > 0 ? 'r5' : 'r0');

/** Écarte les portraits superposés, sans déplacer le tien. L'écart reste sous la précision d'un relevé par minute. */
function spread(list, gap) {
  for (let k = 0; k < 40; k++) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i]; const b = list[j]; let dx = b.X - a.X; let dy = b.Y - a.Y; let d = Math.hypot(dx, dy); if (d >= gap) continue;
    if (d < 0.01) { dx = Math.cos(j * 2.4); dy = Math.sin(j * 2.4); d = 1; } const m = (gap - Math.min(d, gap)) / 2 + 0.01; const f = a.me ? [0, 2] : b.me ? [2, 0] : [1, 1];
    a.X -= (dx / d) * m * f[0]; a.Y -= (dy / d) * m * f[0]; b.X += (dx / d) * m * f[1]; b.Y += (dy / d) * m * f[1];
  }
  return list;
}

/** Le zoom garde toi et l'objectif le plus proche à l'écran quand c'est possible. */
function center(m, w) { const p = m.pits.map((x) => ({ ...x, d: Math.max(Math.abs(x.x - m.me.x), Math.abs(x.y - m.me.y)) })).sort((a, b) => a.d - b.d)[0]; return p && p.d < 15000 * w * 0.75 ? { x: (p.x + m.me.x) / 2, y: (p.y + m.me.y) / 2 } : { x: m.me.x, y: m.me.y }; }

function scene(q, a, zoom) {
  const m = q.map; const w = zoom ? 0.5 : 1; const k = zoom ? 0.6 : 1; // zoom : les portraits gardent la même taille à l'écran
  const foes = a ? a.foes : m.seen;
  const map = rift(S, (X, Y) => {
    const put = (p, color, me) => ({ X: X(p.x), Y: Y(p.y), p, color, me }); const r = 10.5 * k;
    const l = spread([put(m.me, 'var(--or)', true), ...m.allies.map((p) => put(p, 'var(--nous)')), ...foes.map((p) => put(p, 'var(--eux)'))], r * 2.3);
    const halo = m.me.gap > 12 ? `<circle cx="${X(m.me.x)}" cy="${Y(m.me.y)}" r="${(Math.min(m.me.gap * 165, 2600) / 15000) * S}" fill="var(--or)" fill-opacity=".07" stroke="var(--or)" stroke-opacity=".7" stroke-width="${1.2 * k}" stroke-dasharray="${4 * k} ${3 * k}"/>` : '';
    const pits = m.pits.map((p) => `<g><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${19 * k}" fill="none" stroke="var(--violet)" stroke-width="${2 * k}"/></g>`).join('');
    const names = m.pits.map((p) => `<text class="plab" style="font-size:${10 * k}px;stroke-width:${3 * k}px" x="${X(p.x)}" y="${Y(p.y) + 31 * k}" text-anchor="middle">${esc(p.label)}</text>`).join('');
    const token = (o) => { const lv = o.p.lvl; const R = o.me ? r * 1.22 : r; const loose = !o.me && (o.p.gap > 12); return `<g>${face(o.X, o.Y, o.p.champ, o.color, R, loose, k)}<circle cx="${o.X + R * 0.86}" cy="${o.Y + R * 0.86}" r="${5.6 * k}" fill="#04090e" stroke="${o.color}" stroke-width="${0.9 * k}"/><text class="bdg" style="font-size:${7.4 * k}px" x="${o.X + R * 0.86}" y="${o.Y + R * 0.86 + 2.7 * k}" text-anchor="middle">${lv}</text></g>`; };
    return `${pits}${halo}${l.slice(1).map(token).join('')}${token(l[0])}${names}`;
  }, `Faille de l'invocateur au moment de la question. ${q.story}`, w < 1 ? { ...center(m, w), w } : null);
  const unknown = a ? '' : `<span><i style="background:var(--eux)"></i>${m.seen.length ? 'adversaires vus il y a moins de 30 s' : 'aucun adversaire repéré'}</span>`;
  return `<div class="qmap">${map}<button type="button" class="zoomb" data-act="quizZoom">${ic('zoom')}${zoom ? 'Toute la carte' : 'Zoomer sur toi'}</button><div class="mlegend"><span><i style="background:var(--or)"></i>toi</span><span><i style="background:var(--nous)"></i>alliés</span>${a ? '<span><i style="background:var(--eux)"></i>adversaires, révélés</span>' : unknown}<span><i class="halo"></i>position estimée</span></div><p class="small soft" style="margin-top:6px">Riot relève une position par minute. En pointillé : estimation entre deux relevés.${m.me.gap > 12 ? ` Ton relevé le plus proche est à ${m.me.gap} s.` : ''}</p></div>`;
}

const dial = (st) => { const c = 2 * Math.PI * 41; return `<svg class="qdial" viewBox="0 0 100 100" role="img" aria-label="${Math.round((st.score || 0) * 100)} % de réussite"><circle cx="50" cy="50" r="41" fill="none" stroke="#1c2f3c" stroke-width="8"/>${st.score ? `<circle cx="50" cy="50" r="41" fill="none" stroke="var(--or)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * (st.score || 0)).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/>` : ''}<text x="50" y="58" text-anchor="middle">${st.score === null ? '–' : `${Math.round(st.score * 100)} %`}</text></svg>`; };
const counts = (st) => `<ul><li>${ic('check', 'up')}${plural(st.right, 'bonne réponse', 'bonnes réponses')}</li>${st.half ? `<li>${ic('minus', 'gold')}${plural(st.half, 'acceptable')}</li>` : ''}<li>${ic('cross', 'down')}${plural(st.wrong, 'à revoir', 'à revoir')}</li><li class="soft">${plural(st.n, 'question')} au total</li></ul>`;
const scoreCard = (st, s) => `<div class="card"><h2>Ton score</h2>${st.n ? `<div class="qscore">${dial(st)}${counts(st)}</div>${st.real === null ? '' : `<p class="small soft" style="margin-top:10px">Dans les mêmes situations, en partie : ${pct(st.real, 0)}.</p>`}` : '<p class="soft" style="margin-top:8px">Réponds à ta première question.</p>'}${s ? `<div class="gauge" style="margin-top:14px;height:5px"><i style="width:${(s.items.filter((x) => x.result !== null).length / s.items.length) * 100}%"></i></div><p class="small soft" style="margin-top:6px">Session${s.mode ? ` « ${esc(s.mode)} »` : ''} : ${s.items.filter((x) => x.result !== null).length} sur ${s.items.length}</p>` : ''}</div>`;
const goalCard = (q) => `<div class="card qgoal"><h2>Objectif de la question</h2><p style="margin-top:8px">${esc(q.skill)}</p><dl><dt>Catégorie</dt><dd>${esc(q.category)}</dd><dt>Difficulté</dt><dd>${esc(q.difficulty)}</dd></dl></div>`;
const KEYS = ['Contrôle de l\'objectif', 'Rapport de force', 'Vision', 'Gestion des ressources', 'Options de repli', 'Timing'];
const keysCard = (a) => `<div class="card"><h2>Clés d'analyse</h2><p class="small soft" style="margin-top:4px">${a ? 'En or, celles qui ont pesé dans la réponse.' : 'À vérifier dans ta tête avant de répondre.'}</p><ul class="qkeys">${a ? a.keys.map((k) => `<li class="${k.weighs ? 'on' : ''}">${k.weighs ? ic('check', 'gold') : '<span></span>'}<div><b>${esc(k.label)}</b><small>${esc(k.text)}</small></div></li>`).join('') : KEYS.map((k) => `<li><span class="box"></span><b style="font-weight:500">${k}</b></li>`).join('')}</ul></div>`;

/** Choix d'une session. */
function lobby(Z) {
  const s = Z.session; const going = s && !s.ended; const weak = Z.weak.filter((w) => Z.cats.find((c) => c.key === w.key)?.left); const mode = (m, label, sub, main, off) => `<button class="${main ? 'main' : ''}" data-act="quizStart" data-mode="${m}" ${off ? 'disabled' : ''}>${label}<small>${sub}</small></button>`;
  if (!Z.total) return `<div class="card empty"><h2>${Z.busy ? 'Tes parties sont en cours d\'analyse' : 'Pas encore de situation'}</h2><p class="soft">${Z.busy ? 'Les questions arrivent dès que les premières parties sont prêtes.' : 'Les questions viennent de tes propres parties. Il en faut au moins une avec sa chronologie complète.'}</p><button style="margin-top:12px" data-act="quizReload">Actualiser</button></div>`;
  return `<div class="quizp"><div class="stack"><div class="card"><h2>Que ferais-tu à ta place ?</h2><p class="soft" style="margin-top:6px">Des moments réels de tes parties, arrêtés juste avant la suite. ${plural(Z.left, 'situation')} encore jamais vue${Z.left > 1 ? 's' : ''}.${weak.length ? ` Une question sur deux vise ce qui te coûte le plus : ${esc(weak.map((w) => w.label.toLowerCase()).join(', '))}.` : ''}</p>
      <div class="qmodes">${going ? `<button class="main" data-act="quizResume">Reprendre la session<small>${s.items.filter((x) => x.result !== null).length} sur ${s.items.length} faites${s.mode ? `, ${esc(s.mode.toLowerCase())}` : ''}</small></button>` : ''}${mode('mix', 'Nouvelle session', 'jusqu\'à 10 situations', !going, !Z.left && !Z.wrong)}${mode('revoir', 'Revoir mes erreurs', plural(Z.wrong, 'situation'), false, !Z.wrong)}</div>${going ? '<p class="small soft" style="margin-top:8px">Une nouvelle session remplace celle en cours. Tes réponses déjà données restent dans ton score.</p>' : ''}</div>
    <div class="card"><h2>Travailler un sujet</h2><div class="qmodes">${Z.cats.map((c) => mode(c.key, esc(c.label), c.left ? plural(c.left, 'situation') : 'rien de nouveau', false, !c.left)).join('')}</div></div></div>
    <aside>${scoreCard(Z.stats)}${byCat(Z.stats)}${Z.past.length ? `<div class="card"><h2>Sessions terminées</h2><table style="margin-top:6px"><tbody>${Z.past.map((p) => `<tr><td>${day(p.at)}</td><td class="soft">${esc(p.mode || 'Mélange')}</td><td class="r num">${pct(p.score, 0)}</td></tr>`).join('')}</tbody></table></div>` : ''}</aside></div>`;
}
const byCat = (st) => (st.by.length ? `<div class="card"><h2>Par sujet</h2><table style="margin-top:6px"><tbody>${st.by.map((b) => `<tr><td>${esc(b.label)}</td><td class="r num">${pct(b.score, 0)}</td><td class="r soft">${b.n}</td></tr>`).join('')}</tbody></table></div>` : '');

function recap(Z) {
  const r = Z.recap; const weak = [...r.by].sort((a, b) => a.score - b.score)[0];
  return `<div class="quizp"><div class="stack"><div class="card"><h2>Bilan de la session</h2><p style="margin-top:6px">${plural(r.right, 'bonne décision', 'bonnes décisions')} sur ${r.n}${r.half ? `, et ${plural(r.half, 'choix acceptable', 'choix acceptables')}` : ''}.${weak && weak.score < 0.7 ? ` À retravailler en premier : <b>${esc(weak.label.toLowerCase())}</b>.` : ' Rien ne ressort comme un vrai point faible.'}${r.real === null ? '' : ` Dans ces mêmes moments, en partie, tu étais à ${pct(r.real, 0)}.`}</p>
      <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Moment</th><th>Sujet</th><th>Ta réponse</th><th>Le plus juste</th><th></th></tr></thead><tbody>${r.list.map((x) => `<tr data-act="quizAt" data-i="${x.n}"><td><div class="row" style="flex-wrap:nowrap">${x.champ ? champ(x.champ, 's') : ''}<span class="num">${x.t === null ? '–' : mmss(x.t)}</span></div></td><td class="soft">${esc(x.category)}</td><td>${esc(x.choice || '–')}</td><td>${esc(x.best.map((y, n) => (n ? y.replace(/^./, (z) => z.toLowerCase()) : y)).join(', ou ') || '–')}</td><td class="r">${ic(RESULT(x.result)[1], RESULT(x.result)[0])}</td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="margin-top:16px"><button class="main" data-act="quizStart" data-mode="mix" ${Z.left || Z.wrong ? '' : 'disabled'}>Nouvelle session</button><button data-act="quizLobby">Choisir un sujet</button></div></div></div><aside>${scoreCard(Z.stats)}${byCat(r)}</aside></div>`;
}

export function quizView(ui) {
  const Z = ui.quiz; if (ui.quizError) return `<div class="card"><p class="err">${esc(ui.quizError)}</p><button data-act="quizReload">Réessayer</button></div>`; if (!Z) return '<div class="card"><p class="soft">Chargement…</p></div>';
  const s = Z.session; if (!s || ui.quizLobby) return lobby(Z); if (s.ended && !ui.quizReview) return recap(Z);
  const q = Z.view; const i = s.index; const done = s.items[i].result !== null;
  const nav = `<div class="qnav"><button data-act="quizAt" data-i="${i - 1}" ${i ? '' : 'disabled'}>${ic('back')}Précédente</button><div class="qdots">${s.items.map((x, n) => `<button data-act="quizAt" data-i="${n}" class="${cls(x.result)}" ${n === i ? 'aria-current="step"' : ''} ${x.result === null && n !== s.next ? 'disabled' : ''} aria-label="Question ${n + 1}">${n + 1}</button>`).join('')}</div><div class="row"><button data-act="quizLobby">Pause</button>${done ? (i + 1 < s.items.length ? `<button class="main" data-act="quizAt" data-i="${i + 1}">Suivante${ic('chev')}</button>` : '<button class="main" data-act="quizRecap">Voir le bilan</button>') : ''}</div></div>`;
  if (q.missing) return `<div class="quizp"><div class="card qcard"><div class="qres"><p>${Z.busy ? 'Cette partie est en cours de nouvelle analyse. La question revient dans un instant.' : 'Cette situation n\'est plus disponible. Ta réponse reste comptée.'}</p></div>${nav}</div><aside>${scoreCard(Z.stats, s)}</aside></div>`;
  const a = q.answer; const label = (id) => q.options.find((o) => o.id === id)?.label;
  const opt = (o, n) => {
    if (!a) return `<button class="qopt" data-act="quizAnswer" data-i="${i}" data-choice="${o.id}"><span class="l">${L[n]}</span><span>${esc(o.label)}</span></button>`;
    const r = a.best.includes(o.id) ? 1 : a.ok.includes(o.id) ? 0.5 : 0; const mine = q.choice === o.id; const [c, icon, t] = RESULT(r);
    return `<div class="qopt ${r === 1 ? 'good' : r ? 'half' : mine ? 'wrong' : ''}"><span class="l">${L[n]}</span><div>${esc(o.label)}${mine ? ' <span class="badge neu">ta réponse</span>' : ''}${a.did === o.id ? ' <span class="badge neu">en partie</span>' : ''}<p>${esc(a.effects[o.id])}</p></div><span class="st ${r || mine ? c : 'soft'}">${ic(icon)}${t}</span></div>`;
  };
  let result = '';
  if (a) {
    const others = [...a.best, ...a.ok].filter((x) => x !== q.choice); const many = a.best.length > 1; const [c, , t] = RESULT(q.result);
    const versus = a.did === null ? '' : q.didScore === q.result ? (q.result === 1 ? 'Tu avais déjà bien joué ce moment.' : 'Même choix discutable que pendant la partie.') : q.result > q.didScore ? 'Tu fais mieux qu\'en partie.' : 'En partie, tu avais mieux choisi.';
    result = `<div class="qres"><p class="verdict ${c}">${q.result === 0 ? 'Pas la meilleure décision' : q.result < 1 ? 'Acceptable, mais il y avait mieux' : t}</p><dl><dt>Pourquoi</dt><dd>${esc(a.why)}</dd>${others.length ? `<dt>${many || q.result === 1 ? 'Se défend aussi' : 'Plutôt'}</dt><dd>${esc(others.map((x, n) => (n ? label(x).replace(/^./, (y) => y.toLowerCase()) : label(x))).join(', ou '))}.${many ? ' Plusieurs choix sont valables ici, selon ce que tu voyais à l\'écran.' : ''}</dd>` : ''}<dt>Erreur classique</dt><dd>${esc(a.trap)}</dd><dt>Ce que tu avais fait</dt><dd>${esc(a.didText)} ${versus}</dd><dt>La suite réelle</dt><dd>${esc(a.next)}</dd></dl><p class="small soft">Les conséquences sous chaque choix sont des lectures possibles. Seule la suite réelle est certaine.</p><div><button data-act="open" data-id="${esc(q.game)}">Voir cette partie</button></div></div>`;
  }
  return `<div class="quizp"><div class="card qcard"><header><div class="row" style="gap:14px">${champ(q.champ)}<div><h2>${mmss(q.t)}. Que fais-tu ?</h2><p class="soft small">${esc(q.champ.name)}, ${ROLE[q.role] || ''}, partie du ${day(q.date)}</p></div></div><span class="soft num">Question ${i + 1} sur ${s.items.length}</span></header>
    <div class="qscene">${scene(q, a, ui.quizZoom)}<ul class="qinfo">${q.info.map((x) => `<li>${ic(INFO[x.k] || 'info')}<div><small>${esc(x.l)}</small><b>${esc(x.v)}</b>${x.more ? `<small>${esc(x.more)}</small>` : ''}</div></li>`).join('')}</ul></div>
    <p class="qstory">${ic('info')}<span>${esc(q.story)}</span></p>${a ? '' : `<div class="qopts">${q.options.map(opt).join('')}</div>`}${a ? `<div class="qopts">${q.options.map(opt).join('')}</div>${result}` : ''}${nav}</div>
    <aside>${scoreCard(Z.stats, s)}${goalCard(q)}${keysCard(a)}</aside></div>`;
}
/** Invitation au quiz, sur la page Entraînement. */
export const quizCall = (ui) => { const Z = ui.quiz; const s = Z?.session; const going = s && !s.ended; return `<div class="card cta">${ic('cap')}<div><h2>Quiz sur tes parties</h2><p>${going ? `Session en cours : ${s.items.filter((x) => x.result !== null).length} sur ${s.items.length}.` : Z ? `${nf(Z.left)} situations tirées de tes parties t'attendent.` : 'Des moments réels, arrêtés juste avant la suite.'}</p></div><button class="main" data-act="toQuiz">${going ? 'Reprendre' : 'Ouvrir le quiz'}</button></div>`; };
