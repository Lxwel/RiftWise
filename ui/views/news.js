import { esc, ic, pct, top } from '../lib.js';

const SECTIONS = [['new', 'star', 'Nouveautés'], ['better', 'bars', 'Améliorations'], ['fixed', 'wrench', 'Corrections']];
const changes = (n) => `<div class="card changes"><header><h2>Détails</h2><span class="badge">${esc(n.version)}</span></header>${SECTIONS.filter(([k]) => n[k]?.length).map(([k, i, l]) => `<h3>${ic(i, 'gold')}${l}</h3><ul>${n[k].map((x) => `<li>${ic('check')}<span>${esc(x)}</span></li>`).join('')}</ul>`).join('')}</div>`;

/**
 * Page des nouveautés. Trois cas : une version est disponible, tu viens de mettre à jour, ou tu relis les notes.
 * `list` : de la plus récente à la plus ancienne.
 */
export function news(s, ui) {
  const u = s.update || {}; const waiting = !s.viewer && ['telechargement', 'prete'].includes(u.state); const list = (waiting ? u.news : s.whatsnew) || ui.news || [];
  const n = list.find((x) => x.highlights?.length) || list[0] || (waiting ? { version: u.next, title: 'Une nouvelle version de Riftwise.', intro: 'Le détail n\'a pas pu être chargé. Tu le liras après la mise à jour.' } : null);
  if (!n) return `${top('Nouveautés', '')}<div class="card"><p class="soft">Chargement…</p></div>`;
  const size = u.size ? `Environ ${Math.round(u.size / 1e6)} Mo. ` : ''; const ready = u.state === 'prete';
  const act = waiting
    ? `${ready ? '' : `<div class="bar" role="progressbar" aria-valuenow="${u.percent}" aria-label="Téléchargement"><i style="width:${u.percent}%"></i></div>`}<div class="row"><button class="main" data-act="update" data-do="install" ${s.live || u.wanted ? 'disabled' : ''}>${u.wanted ? 'Installation dès la fin du téléchargement' : 'Mettre à jour maintenant'}</button><button data-act="newsLater">Plus tard</button></div><p class="small soft">${s.live ? 'Termine d\'abord ta partie. ' : ''}${ready ? 'Téléchargée et prête. Riftwise redémarre en quelques secondes.' : `${size}Téléchargement : ${u.percent} %.`} Si tu attends, elle s'installe à la fermeture de l'appli.</p>`
    : s.whatsnew ? '<button class="main" data-act="newsDone">C\'est parti</button>' : '';
  return `<div class="news">${top(waiting ? 'Mise à jour disponible' : s.whatsnew ? 'Riftwise est à jour' : 'Nouveautés', waiting ? `Tu as la version ${esc(u.version)}.` : s.whatsnew ? 'Voici ce qui change.' : `Tu as la version ${esc(u.version)}.`)}
    <section class="card news-hero"><div class="ver">Version ${esc(list[0]?.version || n.version)}${waiting ? '<span class="badge ok">nouvelle</span>' : ''}</div><h2>${esc(n.title)}</h2>${n.intro ? `<p>${esc(n.intro)}</p>` : ''}${act}</section>
    <div class="newsg"><div class="stack"><div class="feats">${(n.highlights || []).map((h) => `<article class="card">${h.img && !waiting ? `<img src="/img/news/${esc(h.img)}" alt="" loading="lazy">` : ''}<div class="in"><h3>${ic(h.icon || 'star')}${esc(h.title)}</h3><p>${esc(h.text)}</p>${h.to && !waiting ? `<button class="link" data-act="newsGo" data-to="${esc(h.to)}">Ouvrir ${ic('arrow')}</button>` : ''}</div></article>`).join('')}</div>
      ${list.length > 1 ? `<div class="card"><h2>${waiting || s.whatsnew ? 'Aussi dans cette mise à jour' : 'Autres versions'}</h2>${list.filter((o) => o !== n).map((o) => `<details ${waiting || s.whatsnew ? 'open' : ''}><summary>${esc(o.version)}. ${esc(o.title)}</summary><div style="padding:4px 0 8px">${SECTIONS.flatMap(([k]) => o[k] || []).map((x) => `<p class="small" style="margin-top:5px">${esc(x)}</p>`).join('')}</div></details>`).join('')}</div>` : ''}</div>${SECTIONS.some(([k]) => n[k]?.length) ? changes(n) : ''}</div></div>`;
}
