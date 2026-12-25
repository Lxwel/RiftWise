import { boardOverlay, planOverlay } from './planView.js';
import { champ, esc, ic, mmss, sg, spell } from './lib.js';

/** Têtes d'objectifs dessinées pour Riftwise. */
const HEAD = {
  dragon: '<path fill="#2f9fa8" d="M6 34c2-14 12-24 27-25l13 3-7 4 8 6-9 1c2 6 1 12-3 17l-3-8-4 9-3-8-5 7-2-8-6 6c-2 2-5 1-6-4z"/><path fill="#7fe0df" d="M14 21c5-6 12-9 20-8-6 1-10 4-13 9z"/><path fill="#0a1a22" d="M30 24l9 0-5 4z"/><circle cx="27" cy="20" r="2.200" fill="#ffd97a"/>',
  herald: '<path fill="#6c48b8" d="M25 42l-9-9-2-12 6-5h10l6 5-2 12z"/><path fill="#8f6be0" d="M16 17C8 17 5 12 5 5c3 5 7 6 13 7zM34 17c8 0 11-5 11-12-3 5-7 6-13 7z"/><path fill="#160c2c" d="M17 24l6 3-1 4-5-3zM33 24l-6 3 1 4 5-3zM22 35h6l-3 4z"/><circle cx="25" cy="19" r="2.600" fill="#d9c4ff"/>',
  baron: '<path fill="#7d4fd6" d="M25 44l-7-6-6-14 6-8h14l6 8-6 14z"/><path fill="#a884f2" d="M17 17C9 16 6 10 8 3c2 5 6 7 12 9zM33 17c8-1 11-7 9-14-2 5-6 7-12 9zM12 26C5 26 3 21 3 16c3 3 6 4 10 4zM38 26c7 0 9-5 9-10-3 3-6 4-10 4z"/><path fill="#150a2b" d="M15 24l8 3-2 5-5-3zM35 24l-8 3 2 5 5-3zM20 36l2 3 3-2 3 2 2-3-5-1z"/><circle cx="19" cy="28" r="1.500" fill="#6fe3ff"/><circle cx="31" cy="28" r="1.500" fill="#6fe3ff"/>',
  grubs: '<path fill="#7147b5" d="M10 32c0-10 6-18 15-18s15 8 15 18c0 6-6 9-15 9s-15-3-15-9z"/><path fill="#9d78dd" d="M14 26c2-6 6-9 11-9s9 3 11 9c-6-3-16-3-22 0z"/><path fill="#150a2b" d="M17 31h16l-3 5H20z"/><path stroke="#9d78dd" stroke-width="2" fill="none" d="M18 15L13 7M32 15l5-8"/>',
  elder: '<path fill="#c98a2e" d="M6 34c2-14 12-24 27-25l13 3-7 4 8 6-9 1c2 6 1 12-3 17l-3-8-4 9-3-8-5 7-2-8-6 6c-2 2-5 1-6-4z"/><path fill="#ffd98a" d="M14 21c5-6 12-9 20-8-6 1-10 4-13 9z"/><path fill="#20130a" d="M30 24l9 0-5 4z"/><circle cx="27" cy="20" r="2.200" fill="#fff"/>',
};
const SHORT = { baron: 'Baron', grubs: 'Larves', elder: 'Ancestral' };
const head = (k) => `<svg class="hd-ic" viewBox="0 0 50 48" aria-hidden="true">${HEAD[k] || ''}</svg>`;

const spark = (v) => {
  if (!v || v.length < 3) return ''; const lo = Math.min(...v, 0); const hi = Math.max(...v, 0); const r = hi - lo || 1; const x = (i) => (i / (v.length - 1)) * 70 + 2; const y = (n) => 30 - ((n - lo) / r) * 26; const up = v.at(-1) >= 0;
  return `<svg class="spark" viewBox="0 0 74 34" aria-hidden="true"><path d="${v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('')}" fill="none" stroke="${up ? '#5fdc72' : '#f0605c'}" stroke-width="2" stroke-linejoin="round"/></svg>`;
};

/** Contenu de l'overlay : le même code sert en jeu et pour l'aperçu de la page « En jeu ». */
export function overlayHtml(m, o, coach = { why: true }) {
  const objs = m.objectives.filter((x) => x.state !== 'gone').sort((a, b) => (a.state === 'up' ? -1 : a.in) - (b.state === 'up' ? -1 : b.in)).slice(0, 3);
  const diff = m.ours.itemGold - m.theirs.itemGold; const c = m.choices?.[0]; const j = m.jungler; const hot = j?.at && !j.dead && j.ago <= 60;
  const next = objs.find((x) => x.state === 'soon');
  return `<div class="ov"><div class="ov-in">
    <div class="ov-top"><img src="/img/logo.png" alt=""><b>RIFTWISE</b><span class="clock">${mmss(m.time)}</span><button data-ov="compact" title="${o.compact ? 'Agrandir' : 'Réduire'}" aria-label="${o.compact ? 'Agrandir' : 'Réduire'} l'overlay">${ic(o.compact ? 'plus' : 'minus')}</button><button data-ov="lock" class="${o.locked ? 'on' : ''}" title="Verrouiller : tous les clics vont au jeu. Ctrl+Shift+E pour déverrouiller" aria-label="Verrouiller l'overlay">${ic('pin')}</button><button data-ov="settings" title="Ouvrir Riftwise" aria-label="Ouvrir les réglages">${ic('gear')}</button></div>
    ${o.compact ? `<div class="ov-mini">${objs.map((x) => `<span>${esc(SHORT[x.key] || x.name)} <b class="${x.state === 'up' ? 'ok' : ''}">${x.state === 'up' ? 'dispo' : mmss(x.in)}</b></span>`).join('')}<span><b class="${diff >= 0 ? 'ok' : 'ko'}">${sg(diff)}</b></span></div>` : `<div class="ov-body">
    ${o.objectives && objs.length ? `<div class="ov-h">${ic('flag')}Objectifs</div><div class="ov-objs">${objs.map((x) => `<div>${head(x.key)}<b>${esc(SHORT[x.key] || x.name)}</b><span class="pill ${x.state === 'up' ? 'ok' : x.in < 60 ? 'hot' : ''}">${x.state === 'up' ? 'Disponible' : mmss(x.in)}</span></div>`).join('')}</div>` : ''}
    ${(m.warnings || []).map((w) => `<div class="ov-warn">${ic('warn')}<span>${esc(w.text)}</span></div>`).join('')}
    ${o.objectives && (j?.at || j?.dead) ? `<div class="ov-jgl ${hot ? 'hot' : ''}">${j.champ.id ? `<img src="/dd/champion/${esc(j.champ.id)}.png" alt="">` : ''}<div><b>${esc(j.champ.name)}</b> <span>Jungle adverse</span><p>${j.dead ? `Mort, retour dans <em>${mmss(j.respawn)}</em>` : `${esc(j.what.charAt(0).toUpperCase() + j.what.slice(1))}${j.where ? ` ${esc(j.where)}` : ''}, il y a <em>${mmss(j.ago)}</em>`}</p></div></div>` : ''}
    ${o.objectives ? `<div class="ov-two"><div class="gold-box ${diff < 0 ? 'neg' : ''}"><small>Écart d'or d'objets</small><strong>${sg(diff)}</strong>${spark(m.spark)}</div><div><small>Axe de travail</small><p>${m.reminder ? esc(m.reminder) : m.focusTitle ? esc(m.focusTitle) : next ? `Prochain rendez-vous : ${esc(SHORT[next.key] || next.name)} à ${mmss(next.at ?? m.time + next.in)}` : 'Aucun axe choisi'}</p></div></div>` : ''}
    ${o.choices && m.plan ? planOverlay(m.plan, m.time, coach.why, Boolean(m.board) || (Boolean(c) && c.weight >= 60)) : ''}
    ${o.choices && c && (!m.plan || c.weight >= 60) ? `<div class="ov-tips"><div class="ov-h">${ic('bulb')}À toi de choisir<span>${esc(c.title)}</span></div>${c.options.slice(0, 2).map((x) => `<div class="tip-l">${ic('chev')}<p><b>${esc(x.label)}</b> si ${esc(x.when || x.how)}</p></div>`).join('')}${coach.why && c.why && !m.plan ? `<p class="why"><b>Pourquoi ?</b> ${esc(c.why)}</p>` : ''}</div>` : ''}
    ${o.choices && m.board && !(c && c.weight >= 60) ? boardOverlay(m.board) : ''}
    ${o.spells && m.spells ? `<div class="ov-sp">${m.spells.map((f) => `<div class="foe">${champ(f.champ, 'eux')}${f.spells.map((x, i) => (x?.trackable ? `<button class="sp ${x.left ? 'on' : ''}" data-key="${esc(f.key)}" data-slot="${i}">${spell(x)}<span class="num">${x.left ? mmss(x.left) : 'prêt ?'}</span></button>` : '<span></span>')).join('')}</div>`).join('')}</div>` : ''}
    </div>`}${o.locked ? '' : '<i class="corner" title="Tirer pour changer la taille"></i>'}</div></div>`;
}

/** Données d'exemple pour l'aperçu hors partie. */
export const SAMPLE = {
  time: 997, myTeam: 'A', ours: { itemGold: 21200 }, theirs: { itemGold: 20000 }, reminder: null, spells: null, spark: [-300, -150, 200, 100, 420, 700, 560, 900, 1200],
  objectives: [{ key: 'dragon', name: 'Dragon', state: 'soon', in: 95 }, { key: 'herald', name: 'Héraut', state: 'up', in: 0 }, { key: 'baron', name: 'Baron Nashor', state: 'soon', in: 203 }],
  jungler: { champ: { name: 'Nocturne', id: 'Nocturne' }, at: 1, what: 'kill sur Jinx', where: 'en bas', ago: 40 }, warnings: [{ text: '1,6k or en poche, Dragon dans 1:35' }], choices: [],
  plan: { role: 'JUNGLE', first: { lane: 'BOTTOM' }, then: { lane: 'TOP' }, phases: [{ from: 0, to: null, title: 'Joue le bas', do: 'Va en bas dès que l\'adversaire a dépassé le milieu de la voie. Après un kill : Dragon avec ceux qui sont déjà là.', why: 'Leona a de quoi bloquer la cible : le gank est plus facile à réussir.', or: 'Si la vague est collée à la tour adverse, passe ton tour : camps, ou gank en haut.' }] },
};
