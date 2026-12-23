import { champ, esc, ic, mmss } from './lib.js';

const LANE = { TOP: 'Haut', MIDDLE: 'Milieu', BOTTOM: 'Bas' };
const span = (p) => (p.to === null ? `après ${mmss(p.from)}` : `${mmss(p.from)} à ${mmss(p.to)}`);
const faces = (l) => `<span class="faces">${l.allies.map((c) => champ(c, 's nous')).join('')}<span class="soft small">contre</span>${l.foes.map((c) => champ(c, 's eux')).join('') || '<span class="soft small">?</span>'}</span>`;
const why = (l) => `<ul>${l.why.map((w) => `<li>${ic('check', 'up')}${esc(w)}</li>`).join('')}${l.against.map((w) => `<li>${ic('cross', 'down')}${esc(w)}</li>`).join('')}</ul>`;

/** Plan de partie complet : page Champ Select et page En jeu. `t` : heure de jeu, pour marquer l'étape en cours. */
export function planCard(p, t = null) {
  if (!p) return '';
  const lanes = p.role === 'JUNGLE' ? [[p.first, 'À jouer en premier'], [p.then, 'Deuxième choix'], [p.leave, 'À laisser se débrouiller']].filter(([l]) => l) : [];
  return `<section class="card plan"><header><div class="row">${champ(p.champ, 'l')}<div><h2>${esc(p.headline)}${p.second ? `<span class="soft">, ${esc(p.second)}</span>` : ''}</h2><p class="soft">${esc(p.style)}</p></div></div><span class="lvl">Conseils niveau ${esc(p.level.label)}<small>${esc(p.level.from)}</small></span></header>
    ${lanes.length ? `<div class="lanes">${lanes.map(([l, label], i) => `<article class="${i === 0 ? 'best' : ''}"><small>${label}</small><h3>${LANE[l.lane]}${faces(l)}</h3>${why(l)}</article>`).join('')}</div>${p.close ? '<p class="soft small" style="margin-top:10px">Les deux premières voies se valent : choisis celle où ton allié joue le mieux.</p>' : ''}` : ''}
    ${p.change ? `<p class="change"><b>Quand changer d'avis.</b> ${esc(p.change)}</p>` : ''}
    <ol class="steps">${p.phases.map((s) => `<li class="${t !== null && t >= s.from && (s.to === null || t < s.to) ? 'now' : ''}"><span class="num">${span(s)}</span><div><b>${esc(s.title)}</b><p>${esc(s.do)}</p><p class="soft"><b>Pourquoi :</b> ${esc(s.why)}</p><p class="soft"><b>Sinon :</b> ${esc(s.or)}</p></div></li>`).join('')}</ol>
    <p class="small soft">${p.partial ? 'Plan provisoire : il se précise quand les dix champions sont connus. ' : ''}Établi avant la partie, à partir des champions et de ton rang. Il ne suit pas ce qui se passe en jeu : à toi de voir quand passer au « Sinon ».</p></section>`;
}

/** Version courte pour l'overlay : l'étape en cours seulement. */
export function planOverlay(p, t, withWhy, short) {
  const s = p?.phases.find((x) => t >= x.from && (x.to === null || t < x.to)); if (!s) return '';
  return `<div class="ov-tips"><div class="ov-h">${ic('flag')}Ton plan<span>${esc(p.role === 'JUNGLE' ? `${LANE[p.first.lane]}${p.then ? ` puis ${LANE[p.then.lane].toLowerCase()}` : ''}` : span(s))}</span></div><p><b>${esc(s.title)}.</b> ${esc(s.do)}</p>${short ? '' : `${withWhy ? `<p class="why"><b>Pourquoi ?</b> ${esc(s.why)}</p>` : ''}<p class="why"><b>Sinon :</b> ${esc(s.or)}</p>`}</div>`;
}
export const LANE_NAME = LANE;
