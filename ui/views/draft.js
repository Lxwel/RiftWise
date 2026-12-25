import { planCard, threatCard } from '../planView.js';
import { champ, item, esc, ic, pct, nf, ROLE, ROLES, rune, spell, top } from '../lib.js';

const slots = (list, cls, title) => `<div class="card"><h2 style="margin-bottom:10px">${title}</h2>${[...list].sort((a, b) => (ROLES.indexOf(a.role) + 6) % 6 - (ROLES.indexOf(b.role) + 6) % 6).map((p) => `<div class="pickrow ${p.me ? 'mine' : ''}"><span>${p.role ? ROLE[p.role] : '?'}</span>${champ(p.champ, cls)}<span>${p.champ ? esc(p.champ.name) : '<span class="soft">En attente</span>'}${p.me ? ' <span class="soft">(toi)</span>' : ''}${p.champ && !p.locked ? ' <span class="small soft">pas encore validé</span>' : ''}</span></div>`).join('')}</div>`;

const comp = (c) => (c ? `<div class="grid comp"><div class="card g"><h3>${ic('shield', 'up')} Ta composition</h3><p class="small" style="font-size:13.5px">${esc(c.style)}${c.partial ? ' <span class="soft">Lecture provisoire, équipe incomplète.</span>' : ''}</p></div><div class="card g"><h3 class="up">Forces</h3><ul>${c.good.map((x) => `<li>${ic('check', 'up')}${esc(x)}</li>`).join('') || '<li class="soft">Rien de marqué</li>'}</ul></div><div class="card b"><h3 class="down">Faiblesses</h3><ul>${c.bad.map((x) => `<li>${ic('cross', 'down')}${esc(x)}</li>`).join('') || '<li class="soft">Rien de marqué</li>'}</ul></div></div>` : '');

function picks(d) {
  return `<div class="card" style="margin-top:14px"><h2>Champions à considérer</h2><p class="soft small" style="margin-top:4px">${d.withStats ? `Classés selon le winrate au poste, les contres, les synergies, la composition et ta maîtrise. Winrates calculés sur ${nf(d.sample)} parties, ajustés pour les petits échantillons.` : 'Pas encore de winrates : ce classement s\'appuie sur la composition et ta maîtrise. Lance une collecte dans Statistiques, onglet Méta, pour les obtenir.'}</p>
    ${d.picks.map((p, i) => `<button class="pick" data-act="focus" data-key="${p.champ.key}" aria-pressed="${d.plan?.champ.key === p.champ.key}"><span class="num soft">${i + 1}</span>${champ(p.champ)}<span><span class="nm">${esc(p.champ.name)}</span><span class="why">${p.reasons.map((r) => `<b>${esc(r.text)}</b>${r.n ? ` (${nf(r.n)} parties)` : ''}`).join(', ') || 'aucun point particulier'}</span></span><span class="num" style="font-size:17px;text-align:right">${d.withStats && p.winrate ? `${pct(p.winrate)}<span class="small soft" style="display:block;font-weight:400">${nf(p.games)} parties</span>` : ''}</span></button>`).join('') || '<p>Aucun champion ne correspond.</p>'}</div>`;
}

function runes(p, connected) {
  if (!p.runes.length) return '<p class="soft">Runes indisponibles : ouvre le client League ou collecte des statistiques.</p>';
  return p.runes.map((r, i) => `<div class="need"><div class="runes">${r.names.map((x, j) => rune(x, j === 0 ? 'k' : '')).join('')}</div><div class="row" style="margin-top:8px"><button data-act="runes" data-i="${i}" ${connected ? '' : 'disabled title="Client League fermé, ou à faire sur le PC de jeu"'}>Enregistrer cette page dans le client</button><span class="small soft">${r.source === 'stats' ? `${pct(r.win)} de victoires, ${nf(r.games)} parties` : 'Page recommandée par Riot'}</span></div></div>`).join('');
}

function plan(d, connected) {
  const p = d.plan; if (!p) return ''; const alt = Boolean(p.mains);
  const it = (i) => `<div class="it">${item(i.id, i.name, 'l')}<span>${esc(i.name)}<small>${i.games ? `${pct(i.win)}, acheté dans ${pct(i.rate, 0)} des parties` : `${nf(i.total)} or`}</small></span></div>`;
  return `<div class="card" style="margin-top:14px">${alt ? '<h2>Contre leur équipe, et autres runes</h2>' : ''}${alt ? '' : `<div class="row">${champ(p.champ, 'l')}<div><h2 style="font-size:22px">${esc(p.champ.name)}, ${ROLE[p.role].toLowerCase()}</h2><p class="soft">${p.stats ? `${nf(p.games)} parties dans ta base` : 'Pas assez de parties pour un build statistique'}</p></div></div>`}
    <div class="grid side" style="margin-top:16px;gap:28px"><div>
      ${p.stats ? `<h3>Objets de base</h3><div class="iline">${[...p.boots.slice(0, 1), ...p.core].map(it).join('')}</div>${p.others.length ? `<h3 style="margin-top:18px">Autres objets qui gagnent</h3><div class="iline">${p.others.map(it).join('')}</div>` : ''}<div style="height:18px"></div>` : ''}
      <h3>Selon leur composition</h3>${p.situational.length ? p.situational.map((n) => `<div class="need"><b>${esc(n.label)}</b>${n.covered ? ' <span class="soft">déjà dans tes objets de base</span>' : ''}<br><span class="small soft">${esc(n.why)}</span><div class="iline">${n.items.map(it).join('')}</div></div>`).join('') : '<p class="soft">Rien de particulier. Cette partie se complète à mesure que leurs champions apparaissent.</p>'}
    </div><div><h3>Runes</h3>${runes(p, connected)}${p.spells.length ? `<h3 style="margin-top:18px">Sorts d'invocateur</h3>${p.spells.map((s) => `<div class="row need"><span class="runes">${s.ids.map((x) => spell(x)).join('')}</span><span class="small soft">${s.ids.map((x) => esc(x.name)).join(' et ')}, ${pct(s.win)} de victoires</span></div>`).join('')}` : ''}</div></div></div>`;
}

const WAIT = {
  cle: 'Ajoute ta clé Riot dans Réglages : l\'appli ira chercher les runes et les objets des meilleurs mains de ce champion.',
  rare: 'Trop peu de parties récentes de mains de ce champion en haut du classement pour en tirer un build.',
};
function mains(d, s, ui) {
  const p = d.plan; if (!p) return ''; const m = p.mains; const can = s.status.client && !s.viewer;
  if (!m) { const j = s.mains; const now = j?.running ? (j.champ ? (j.champ.key === p.champ.key ? 'Lecture de leurs parties en cours, une à trois minutes.' : `En cours : ${j.champ.name}.`) : `Recherche des mains : ${nf(j.scanned)} joueurs du haut du classement vérifiés sur ${nf(j.ladder)}. La première fois, compte une demi-heure environ.`) : j?.message || 'En attente.'; return `<div class="card" style="margin-top:14px"><h2>Build des meilleurs mains</h2><p class="soft" style="margin-top:6px">${esc(WAIT[p.mainsState] || now)}</p></div>`; }
  const i = Math.min(ui.mpage || 0, m.pages.length - 1); const x = m.pages[i]; const min = (t) => (t ? `vers ${Math.round(t / 60)} min` : '');
  const it = (o, extra) => `<div class="it">${item(o.id, o.name, 'l')}<span>${esc(o.name)}<small>${[`${pct(o.rate, 0)} des parties`, extra].filter(Boolean).join(', ')}</small></span></div>`;
  return `<div class="card" style="margin-top:14px"><header><div class="row">${champ(p.champ, 'l')}<div><h2 style="font-size:20px">Build des meilleurs mains</h2><p class="soft small">${nf(m.games)} parties classées de ${m.players} mains du haut du classement, patch ${esc(m.patches.join(' et '))}${m.otherRole ? '. Peu de parties à ton poste : tous les postes sont comptés' : ''}</p></div></div></header>
    ${m.pages.length > 1 ? `<div class="tabs" role="tablist" style="margin-top:12px">${m.pages.map((g, k) => `<button role="tab" data-act="mpage" data-i="${k}" aria-selected="${k === i}">${esc(g.title)} <span class="soft small">${nf(g.games)}</span></button>`).join('')}</div>` : ''}
    <div class="grid side" style="gap:28px"><div>
      ${x.start.length ? `<h3>Départ</h3><div class="iline">${x.start.map((o) => `<div class="it">${item(o.id, o.name, 'l')}<span>${esc(o.name)}${o.n > 1 ? ` ×${o.n}` : ''}</span></div>`).join('')}</div>` : ''}
      <h3 style="margin-top:16px">Objets principaux${x.core.some((o) => o.at) ? ', dans l\'ordre' : ''}</h3><div class="iline">${[...x.boots.slice(0, 1).map((o) => it(o, 'bottes')), ...x.core.map((o) => it(o, min(o.at)))].join('')}</div>
      ${x.next.length ? `<h3 style="margin-top:16px">Ensuite, selon la partie</h3><div class="iline">${x.next.map((o) => it(o, o.why.length ? `<span class="gold">utile ici : ${esc(o.why.join(', '))}</span>` : '')).join('')}</div>` : ''}
      <div class="row" style="margin-top:16px"><button class="main" data-act="shop" data-i="${i}" ${can ? '' : 'disabled'}>Mettre ces objets dans la boutique du jeu</button></div>
    </div><div><h3>Runes</h3><div class="need"><div class="runes">${x.names.map((r, j) => rune(r, j === 0 ? 'k' : '')).join('')}</div><p class="small soft" style="margin-top:6px">${pct(x.win, 0)} de victoires, ${nf(x.games)} parties, ${x.players} ${x.players > 1 ? 'joueurs' : 'joueur'}</p><button style="margin-top:8px" data-act="mrunes" data-i="${i}" ${can ? '' : 'disabled'}>Enregistrer cette page dans le client</button></div>
      ${x.skills ? `<h3 style="margin-top:14px">Ordre des compétences</h3><p style="margin-top:4px"><span class="num" style="font-size:17px">${x.skills.join(', puis ')}</span> <span class="soft small">à monter en priorité</span></p>` : ''}
      ${x.spells.length ? `<h3 style="margin-top:14px">Sorts d'invocateur</h3><div class="row" style="margin-top:6px"><span class="runes">${x.spells.map((z) => spell(z)).join('')}</span><span class="small soft">${x.spells.map((z) => esc(z.name)).join(' et ')}</span></div>` : ''}</div></div></div>`;
}

const ults = (ui) => (ui.ults?.length ? `<div class="card" style="margin-top:14px"><h2>Délais de leurs ultimes</h2><p class="soft small" style="margin:4px 0 8px">Valeurs de base par rang, à mémoriser avant la partie. Rien n'est suivi en jeu : Riot interdit les chronos d'ultimes adverses.</p><div class="scroll"><table><thead><tr><th>Champion</th><th>Ultime</th><th class="r">Rang 1</th><th class="r">Rang 2</th><th class="r">Rang 3</th></tr></thead><tbody>${ui.ults.map((u) => `<tr><td><div class="row">${champ(u.champion, 's eux')}${esc(u.champion.name)}</div></td><td>${esc(u.name)}</td>${[0, 1, 2].map((i) => `<td class="r num">${u.cooldowns[i] !== undefined ? `${nf(u.cooldowns[i])} s` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : '');
const roleSelect = (role) => `<label class="row">Ton poste <select data-act="role">${ROLES.map((r) => `<option value="${r}" ${r === role ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select></label>`;

export function draft(s, ui) {
  const d = s.draft; const can = s.status.client && !s.viewer;
  const teams = (x) => `<div class="grid two">${slots(x.allies, 'nous', 'Ton équipe')}${slots(x.enemies, 'eux', 'Adversaires')}</div>${comp(x.comp)}`;
  if (d?.locked) {
    const r = ROLE[d.plan?.role || d.role].toLowerCase();
    return `${top(`${esc(d.me.champ.name)}, ${r}`, 'Ton champion est validé. Prépare tes runes et repère ce qui compte contre leur équipe.')}${mains(d, s, ui)}${d.game ? `<div style="height:14px"></div>${planCard(d.game)}` : ''}${d.threats?.threats.length ? `<div style="height:14px"></div>${threatCard(d.threats)}` : ''}${plan(d, can)}<div style="height:14px"></div>${teams(d)}${ults(ui)}`;
  }
  if (d) return `${top(d.myTurn === 'pick' ? 'À toi de choisir' : d.myTurn === 'ban' ? 'À toi de bannir' : 'Sélection en cours', 'Les postes adverses sont déduits des champions choisis.', roleSelect(d.role))}
      ${d.bans.length ? `<div class="row" style="margin-bottom:14px"><span class="soft small">Bannis</span>${d.bans.map((b) => champ(b, 's dead')).join('')}</div>` : ''}
      ${teams(d)}${picks(d)}${d.game ? `<div style="height:14px"></div>${planCard(d.game)}` : ''}${d.threats?.threats.length ? `<div style="height:14px"></div>${threatCard(d.threats)}` : ''}${mains(d, s, ui)}${plan(d, can)}${ults(ui)}`;
  const m = ui.manual; const by = Object.fromEntries((ui.champions || []).map((c) => [c.name.toLowerCase(), c]));
  const field = (side, r) => { const mine = side === 'a' && r === m.role; const k = `${side}-${r}`; const v = m.slots[k] || ''; return `<label class="pickrow ${mine ? 'mine' : ''}"><span>${ROLE[r]}</span>${champ(by[v.trim().toLowerCase()], side === 'a' ? 'nous' : 'eux')}<input list="champs" data-act="slot" data-k="${k}" value="${esc(v)}" placeholder="${mine ? 'Toi : laisse vide pour des idées' : 'Champion'}" autocomplete="off"></label>`; };
  const col = (side, title) => `<div><h2 style="margin:0 0 10px 8px">${title}</h2>${ROLES.map((r) => field(side, r)).join('')}</div>`;
  return `${top('Préparer une sélection', 'Renseigne ton équipe et les adversaires pour une analyse, des synergies et des conseils de draft.', roleSelect(m.role))}
    <datalist id="champs">${(ui.champions || []).map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
    <div class="card"><div class="grid two" style="gap:34px">${col('a', 'Ton équipe')}${col('e', 'Adversaires')}</div><div class="row" style="margin-top:12px;justify-content:flex-end"><span class="small soft" style="margin-right:auto">Cette page se remplit toute seule en sélection.</span><button data-act="resetDraft">Vider</button><button class="main" data-act="simulate">Étudier cette composition</button></div></div>
    ${m.result ? `${comp(m.result.comp)}${picks(m.result)}${m.result.game ? `<div style="height:14px"></div>${planCard(m.result.game)}` : ''}${m.result.threats?.threats.length ? `<div style="height:14px"></div>${threatCard(m.result.threats)}` : ''}${mains(m.result, s, ui)}${plan(m.result, can)}${ults(ui)}` : ''}`;
}
