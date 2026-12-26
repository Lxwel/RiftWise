import { champ, esc, ic, mmss, nf, pct, plural, sg } from './lib.js';

const LANE = { TOP: 'Haut', MIDDLE: 'Milieu', BOTTOM: 'Bas' };
const span = (p) => (p.to === null ? `après ${mmss(p.from)}` : `${mmss(p.from)} à ${mmss(p.to)}`);
const faces = (l) => `<span class="faces">${l.allies.map((c) => champ(c, 's nous')).join('')}<span class="soft small">contre</span>${l.foes.map((c) => champ(c, 's eux')).join('') || '<span class="soft small">?</span>'}</span>`;
const why = (l) => `<ul>${l.why.map((w) => `<li>${ic('check', 'up')}${esc(w)}</li>`).join('')}${l.against.map((w) => `<li>${ic('cross', 'down')}${esc(w)}</li>`).join('')}</ul>`;

const SIDE = { ORDER: 'Côté bleu', CHAOS: 'Côté rouge' };
/** Premier tour de jungle : la route, puis les questions que se pose un jungler avant 3:30. */
function clearView(c) {
  if (!c) return ''; const sides = Object.entries(c.route); const s = c.stats;
  return `<div class="clear"><h3>Ton premier tour</h3>${sides.map(([team, camps]) => `<div class="route">${sides.length > 1 ? `<small>${SIDE[team]}</small>` : ''}${camps.map((n, i) => `<span class="${n === 'Buff bleu' ? 'b' : n === 'Buff rouge' ? 'r' : ''}"><i>${i + 1}</i>${esc(n)}</span>`).join('')}<small>puis ${esc(c.ends)}</small></div>`).join('')}
    <div class="qa">${c.cards.map((x) => `<article><small>${esc(x.q)}</small><b>${esc(x.a)}</b><p>${esc(x.text)}</p><p class="soft"><b>Sinon :</b> ${esc(x.or)}</p></article>`).join('')}</div>
    ${c.start ? `<p class="${c.start.ok ? 'soft' : 'err'}" style="margin-top:12px"><b>Tes objets de départ.</b> ${esc(c.start.text)}</p>` : ''}
    <p class="soft small" style="margin-top:8px">${s ? `Les meilleurs mains, sur ${nf(s.games)} parties de ${plural(s.players, 'joueur')} : ${s.camps} camps à 4:00 en général, six ou plus dans ${pct(s.full, 0)} des parties${s.blue === null ? '' : `, départ au buff bleu dans ${pct(s.blue, 0)}`}, kill ou assist avant 4:00 dans ${pct(s.early, 0)}, vus dans la jungle adverse dans ${pct(s.invade, 0)}.` : 'Repères écrits à la main. Les vrais chemins des meilleurs mains s\'ajoutent ici quand l\'appli a lu assez de leurs parties.'}</p></div>`;
}

const POWER = { 1: ['Creux', 'p1'], 2: ['Correct', 'p2'], 3: ['Pic', 'p3'] };
const bars = (p) => p.map((v) => `<td><span class="pw ${POWER[v][1]}">${POWER[v][0]}</span></td>`).join('');
/** Quand tu es fort, quand ils le sont. Texte fixe : ce n'est pas une alerte de pic. */
export function tempoView(t) {
  if (!t || (!t.me && !t.foes.length)) return ''; const R = { TOP: 'Haut', JUNGLE: 'Jungle', MIDDLE: 'Milieu', BOTTOM: 'Bas', UTILITY: 'Support' };
  return `<div class="clear"><h3>Qui est fort, et quand</h3>${t.team ? `<p style="margin-bottom:10px"><b>${esc(t.team.text)}</b></p>` : ''}<div class="scroll"><table class="tempo"><thead><tr><th></th><th>Avant 14:00</th><th>14:00 à 25:00</th><th>Après 25:00</th></tr></thead><tbody>${t.me ? `<tr class="mine"><td><div class="row" style="flex-wrap:nowrap">${champ(t.me.champ, 's nous')}<b>Toi</b></div></td>${bars(t.me.power)}</tr>` : ''}${t.foes.map((f) => `<tr><td><div class="row" style="flex-wrap:nowrap">${champ(f.champ, 's eux')}${esc(f.champ.name)} <span class="soft small">${R[f.role]}</span></div></td>${bars(f.power)}</tr>`).join('')}</tbody></table></div>
    ${t.me ? `<ul class="whenlist">${t.me.steps.map((s) => `<li><b>${esc(s.when.charAt(0).toUpperCase() + s.when.slice(1))}.</b> ${esc(s.do)}</li>`).join('')}</ul>${t.me.six ? `<p class="soft small">${esc(t.me.champ.name)} change beaucoup une fois son ultime appris.</p>` : ''}` : ''}
    ${t.mine ? `<p style="margin-top:8px"><b>Tes parties avec ce champion.</b> ${plural(t.mine.short.wins, 'victoire')} sur ${t.mine.short.games} avant 25:00, ${plural(t.mine.long.wins, 'victoire')} sur ${t.mine.long.games} après.</p>` : ''}<p class="soft small" style="margin-top:6px">Repères écrits à la main, pas des statistiques. Une grosse avance ou un gros retard compte plus que ce tableau.</p></div>`;
}
const odds = (o) => (o ? `<p class="odds ${o.key}">${esc(o.label)}</p>` : '');

const si = (t) => (/^ils? /.test(t) ? `s'${t}` : `si ${t}`);
/** Une carte par voie : l'état, les faits, et toujours les deux lectures. */
function laneCard(l) {
  const team = (x, c) => x.map((p) => `<span class="lp">${champ(p.champ, `s ${c}`)}<span class="num">${esc(p.kda)}</span></span>`).join('');
  return `<article class="lane ${l.state}"><div class="lt"><b>${esc(l.name)}</b><span>${esc(l.label)}</span></div><div class="lps">${team(l.allies, 'nous')}<span class="soft small">contre</span>${team(l.foes, 'eux')}</div>
    <ul>${l.pro.map((t) => `<li>${ic('check', 'up')}${esc(t)}</li>`).join('')}${l.con.map((t) => `<li>${ic('cross', 'down')}${esc(t)}</li>`).join('')}</ul><p><b>Y aller</b> ${esc(si(l.go))}.</p><p><b>Laisser</b> ${esc(si(l.leave))}.</p>${l.back !== null ? `<p class="soft small">${l.ours} contre ${l.theirs} en vie, prochain retour adverse dans ${mmss(l.back)}.</p>` : ''}</article>`;
}

/** « Combat, camps ou invade ? » : trois choix dans un ordre fixe, avec les faits pour et contre. */
export function boardCard(b) {
  if (!b) return '';
  return `<section class="card board"><h2>Combat, camps ou invade ?</h2><div class="qa">${b.options.map((o) => `<article><b>${esc(o.label)}</b><p>Si ${esc(o.when)}.</p><ul>${o.pro.map((t) => `<li>${ic('check', 'up')}${esc(t)}</li>`).join('')}${o.con.map((t) => `<li>${ic('cross', 'down')}${esc(t)}</li>`).join('')}</ul></article>`).join('')}</div>
    ${b.lanes ? `<h3 style="margin:18px 0 10px">Quelle voie aider ?</h3><div class="qa">${b.lanes.map(laneCard).join('')}</div>` : ''}
    <p class="small soft" style="margin-top:10px">Des faits lus dans le tableau des scores. Riot n'autorise pas une appli à choisir à ta place pendant la partie : le verdict vient dans l'analyse d'après-match.</p></section>`;
}
export function boardOverlay(b) {
  return `<div class="ov-tips"><div class="ov-h">${ic('swords')}Combat, camps ou invade ?</div>${b.options.map((o) => `<div class="tip-l">${ic('chev')}<p><b>${esc(o.label)}</b>${o.pro[0] ? ` <span class="ov-pro">+ ${esc(o.pro[0])}</span>` : ''}${o.con[0] ? ` <span class="ov-con">− ${esc(o.con[0])}</span>` : ''}${!o.pro[0] && !o.con[0] ? ` si ${esc(o.when)}` : ''}</p></div>`).join('')}${b.lanes ? `<div class="ov-lanes">${b.lanes.map((l) => `<div><b>${esc(l.name)}</b><span class="${l.state === 'ahead' ? 'ov-pro' : l.state === 'behind' ? 'ov-con' : ''}">${esc(l.label)}</span><span class="num">${sg(l.gold)}</span><small>${esc(l.pro.find((x) => / à \d+\//.test(x)) || l.con.find((x) => / à \d+\//.test(x)) || l.odds?.label || '')}</small></div>`).join('')}</div>` : ''}</div>`;
}

/** Menaces adverses : trois au plus, avec quoi faire à ton poste. */
export function threatCard(d) {
  if (!d?.threats.length) return '';
  return `<section class="card"><header><h2>Leurs menaces, et comment jouer contre</h2>${d.partial ? '<span class="small soft">équipe incomplète</span>' : ''}</header><div class="qa">${d.threats.map((t) => `<article class="threat"><div class="row" style="flex-wrap:nowrap">${champ(t.champ, 'eux')}<div><b>${esc(t.champ.name)}</b><small>${esc(t.label)}</small></div></div><p>${esc(t.why)}</p><p><b>À faire.</b> ${esc(t.do)}</p>${t.record ? `<p class="soft">Ton bilan en face à face : ${plural(t.record.wins, 'victoire')} sur ${plural(t.record.games, 'partie')}.</p>` : ''}</article>`).join('')}</div>${d.plan.length ? `<p style="margin-top:12px"><b>Leur équipe.</b> ${esc(d.plan.join(' '))}</p>` : ''}</section>`;
}

/** Plan de partie complet : page Champ Select et page En jeu. `t` : heure de jeu, pour marquer l'étape en cours. */
export function planCard(p, t = null) {
  if (!p) return '';
  const lanes = p.role === 'JUNGLE' ? [[p.first, 'À jouer en premier'], [p.then, 'Deuxième choix'], [p.leave, 'À laisser se débrouiller']].filter(([l]) => l) : [];
  return `<section class="card plan"><header><div class="row">${champ(p.champ, 'l')}<div><h2>${esc(p.headline)}${p.second ? `<span class="soft">, ${esc(p.second)}</span>` : ''}</h2><p class="soft">${esc(p.style)}</p></div></div><span class="lvl">Conseils niveau ${esc(p.level.label)}<small>${esc(p.level.from)}</small></span></header>
    ${lanes.length ? `<div class="lanes">${lanes.map(([l, label], i) => `<article class="${i === 0 ? 'best' : ''}"><small>${label}</small><h3>${LANE[l.lane]}${faces(l)}</h3>${odds(l.odds)}${why(l)}${l.odds?.window ? `<p class="small" style="margin-top:8px">${esc(l.odds.window)}</p>` : ''}</article>`).join('')}</div>${p.close ? '<p class="soft small" style="margin-top:10px">Les deux premières voies se valent : choisis celle où ton allié joue le mieux.</p>' : ''}` : ''}
    ${p.change ? `<p class="change"><b>Quand changer d'avis.</b> ${esc(p.change)}</p>` : ''}
    ${t === null || t < 240 ? clearView(p.clear) : ''}
    ${tempoView(p.tempo)}
    <ol class="steps">${p.phases.map((s) => `<li class="${t !== null && t >= s.from && (s.to === null || t < s.to) ? 'now' : ''}"><span class="num">${span(s)}</span><div><b>${esc(s.title)}</b><p>${esc(s.do)}</p><p class="soft"><b>Pourquoi :</b> ${esc(s.why)}</p><p class="soft"><b>Sinon :</b> ${esc(s.or)}</p>${s.you ? `<p class="you"><b>Pour toi :</b> ${esc(s.you)}</p>` : ''}</div></li>`).join('')}</ol>
    <p class="small soft">${p.partial ? 'Plan provisoire : il se précise quand les dix champions sont connus. ' : ''}Établi avant la partie, à partir des champions et de ton rang. Il ne suit pas ce qui se passe en jeu : à toi de voir quand passer au « Sinon ».</p></section>`;
}

/** Version courte pour l'overlay : l'étape en cours seulement. */
export function planOverlay(p, t, withWhy, short) {
  const s = p?.phases.find((x) => t >= x.from && (x.to === null || t < x.to)); if (!s) return '';
  return `<div class="ov-tips ov-plan"><div class="ov-h">${ic('flag')}Ton plan<span>${esc(p.role === 'JUNGLE' ? `${LANE[p.first.lane]}${p.then ? ` puis ${LANE[p.then.lane].toLowerCase()}` : ''}` : span(s))}</span></div><p><b>${esc(s.title)}.</b> ${esc(s.do)}</p>${p.clear && s.from === 0 ? p.clear.cards.slice(1, 3).map((x) => `<p class="why"><b>${esc(x.q)}</b> ${esc(x.a)}.</p>`).join('') + (p.clear.start && !p.clear.start.ok ? `<p class="why"><b>Attention :</b> ${esc(p.clear.start.text)}</p>` : '') : ''}${short ? '' : `${withWhy ? `<p class="why"><b>Pourquoi ?</b> ${esc(s.why)}</p>` : ''}<p class="why"><b>Sinon :</b> ${esc(s.or)}</p>`}${s.you ? `<p class="why you"><b>Pour toi :</b> ${esc(s.you)}</p>` : ''}</div>`;
}
export const LANE_NAME = LANE;
