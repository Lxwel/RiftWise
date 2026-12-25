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

/** « Combat, camps ou invade ? » : trois choix dans un ordre fixe, avec les faits pour et contre. */
export function boardCard(b) {
  if (!b) return '';
  const row = (l) => `<tr><td>${esc(l.name)}</td><td class="num">${l.ours} contre ${l.theirs}${l.back !== null ? ` <span class="soft small">retour dans ${mmss(l.back)}</span>` : ''}</td><td class="r num ${l.gold > 0 ? 'up' : l.gold < 0 ? 'down' : ''}">${sg(l.gold)}</td><td class="r num">${l.level > 0 ? '+' : l.level < 0 ? '−' : ''}${Math.abs(l.level)}</td></tr>`;
  return `<section class="card board"><h2>Combat, camps ou invade ?</h2><div class="qa">${b.options.map((o) => `<article><b>${esc(o.label)}</b><p>Si ${esc(o.when)}.</p><ul>${o.pro.map((t) => `<li>${ic('check', 'up')}${esc(t)}</li>`).join('')}${o.con.map((t) => `<li>${ic('cross', 'down')}${esc(t)}</li>`).join('')}</ul></article>`).join('')}</div>
    ${b.lanes ? `<h3 style="margin-top:16px">Où combattre : l'état des voies</h3><div class="scroll"><table><thead><tr><th>Voie</th><th>En vie, sans toi</th><th class="r">Or d'objets</th><th class="r">Niveaux</th></tr></thead><tbody>${b.lanes.map(row).join('')}</tbody></table></div>` : ''}
    <p class="small soft" style="margin-top:10px">Des faits lus dans le tableau des scores. Riot n'autorise pas une appli à choisir à ta place pendant la partie : le verdict vient dans l'analyse d'après-match.</p></section>`;
}
export function boardOverlay(b) {
  return `<div class="ov-tips"><div class="ov-h">${ic('swords')}Combat, camps ou invade ?</div>${b.options.map((o) => `<div class="tip-l">${ic('chev')}<p><b>${esc(o.label)}</b>${o.pro[0] ? ` <span class="ov-pro">+ ${esc(o.pro[0])}</span>` : ''}${o.con[0] ? ` <span class="ov-con">− ${esc(o.con[0])}</span>` : ''}${!o.pro[0] && !o.con[0] ? ` si ${esc(o.when)}` : ''}</p></div>`).join('')}</div>`;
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
    ${lanes.length ? `<div class="lanes">${lanes.map(([l, label], i) => `<article class="${i === 0 ? 'best' : ''}"><small>${label}</small><h3>${LANE[l.lane]}${faces(l)}</h3>${why(l)}</article>`).join('')}</div>${p.close ? '<p class="soft small" style="margin-top:10px">Les deux premières voies se valent : choisis celle où ton allié joue le mieux.</p>' : ''}` : ''}
    ${p.change ? `<p class="change"><b>Quand changer d'avis.</b> ${esc(p.change)}</p>` : ''}
    ${t === null || t < 240 ? clearView(p.clear) : ''}
    <ol class="steps">${p.phases.map((s) => `<li class="${t !== null && t >= s.from && (s.to === null || t < s.to) ? 'now' : ''}"><span class="num">${span(s)}</span><div><b>${esc(s.title)}</b><p>${esc(s.do)}</p><p class="soft"><b>Pourquoi :</b> ${esc(s.why)}</p><p class="soft"><b>Sinon :</b> ${esc(s.or)}</p>${s.you ? `<p class="you"><b>Pour toi :</b> ${esc(s.you)}</p>` : ''}</div></li>`).join('')}</ol>
    <p class="small soft">${p.partial ? 'Plan provisoire : il se précise quand les dix champions sont connus. ' : ''}Établi avant la partie, à partir des champions et de ton rang. Il ne suit pas ce qui se passe en jeu : à toi de voir quand passer au « Sinon ».</p></section>`;
}

/** Version courte pour l'overlay : l'étape en cours seulement. */
export function planOverlay(p, t, withWhy, short) {
  const s = p?.phases.find((x) => t >= x.from && (x.to === null || t < x.to)); if (!s) return '';
  return `<div class="ov-tips"><div class="ov-h">${ic('flag')}Ton plan<span>${esc(p.role === 'JUNGLE' ? `${LANE[p.first.lane]}${p.then ? ` puis ${LANE[p.then.lane].toLowerCase()}` : ''}` : span(s))}</span></div><p><b>${esc(s.title)}.</b> ${esc(s.do)}</p>${p.clear && s.from === 0 ? p.clear.cards.slice(1, 3).map((x) => `<p class="why"><b>${esc(x.q)}</b> ${esc(x.a)}.</p>`).join('') + (p.clear.start && !p.clear.start.ok ? `<p class="why"><b>Attention :</b> ${esc(p.clear.start.text)}</p>` : '') : ''}${short ? '' : `${withWhy ? `<p class="why"><b>Pourquoi ?</b> ${esc(s.why)}</p>` : ''}<p class="why"><b>Sinon :</b> ${esc(s.or)}</p>`}${s.you ? `<p class="why you"><b>Pour toi :</b> ${esc(s.you)}</p>` : ''}</div>`;
}
export const LANE_NAME = LANE;
