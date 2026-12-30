import { champ, esc, ic, mmss, nf, pct, plural, day, ROLE } from '../lib.js';

/** Limites de la carte dans les coordonnées de Riot, qui correspondent aux bords de l'image. */
const EDGE = { x0: -120, x1: 14870, y0: -120, y1: 14980 };
/** Vraie carte de la Faille : l'image officielle de Data Dragon. `inner` reçoit la projection. `focus` : zoom sur un point, `w` = part de la carte visible. */
export function rift(S, inner, label, focus = null) {
  const X = (x) => ((x - EDGE.x0) / (EDGE.x1 - EDGE.x0)) * S; const Y = (y) => S - ((y - EDGE.y0) / (EDGE.y1 - EDGE.y0)) * S;
  const w = focus ? S * focus.w : S; const box = (v) => Math.max(0, Math.min(S - w, v - w / 2));
  return `<svg class="map rift" viewBox="${focus ? box(X(focus.x)).toFixed(1) : 0} ${focus ? box(Y(focus.y)).toFixed(1) : 0} ${w} ${w}" role="img" aria-label="${esc(label)}"><rect width="${S}" height="${S}" fill="#0b1c22"/><image class="sol" href="/dd/map/map11.png" width="${S}" height="${S}"/>${inner(X, Y)}</svg>`;
}
/** Portrait officiel dans un anneau. `loose` : anneau en pointillé, position estimée. */
export const face = (x, y, c, color, r = 13, loose = false, k = 1) => (c?.id ? `<g><title>${esc(c.name)}</title><circle cx="${x}" cy="${y}" r="${r + 1.6 * k}" fill="#04090e"/><svg x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" viewBox="0 0 10 10"><image href="/dd/champion/${esc(c.id)}.png" x="-.6" y="-.6" width="11.2" height="11.2" clip-path="circle(5px at 5px 5px)"/></svg><circle cx="${x}" cy="${y}" r="${r + 0.9 * k}" fill="none" stroke="${color}" stroke-width="${2 * k}" ${loose ? `stroke-dasharray="${3.4 * k} ${2 * k}"` : ''}/></g>` : '');

// ---------- Jungle, sur une partie ----------
const KIND = [['farm', 'Camps', 'var(--gagne)'], ['action', 'Kills et objectifs', 'var(--or)'], ['base', 'Retour à la base', '#5f7387'], ['dead', 'Mort', '#8a4a48'], ['empty', 'Rien gagné', 'var(--eux)']];
const RES = { réussi: 'ok', mort: 'bad', 'sans résultat': 'neu' };
export function jungle(a) {
  const j = a.coach.jungle; if (!j) return '<section class="card"><p>L\'analyse de jungle demande la chronologie complète du client League et une partie jouée en jungle.</p></section>';
  const p = j.path; const g = j.ganks; const opp = a.opponent;
  const box = (l, v, n) => `<div><span class="small soft">${l}</span><br><span class="num" style="font-size:22px">${v}</span>${n ? `<br><span class="small soft">${n}</span>` : ''}</div>`;
  const ctl = (l, x) => `<tr><td>${l}</td><td class="r num">${x.ours} / ${x.total}</td><td class="r num">${x.seen ? `${x.there} / ${x.seen}` : '–'}</td></tr>`;
  return `${j.notes.length ? `<section class="card"><h2>À retenir</h2><div class="qa" style="margin-top:12px">${j.notes.map((n) => `<article><p>${esc(n.text)}</p><p><b>À faire.</b> ${esc(n.do)}</p></article>`).join('')}</div></section>` : '<section class="card"><p>Rien de net à corriger dans ta jungle sur cette partie.</p></section>'}
    <section class="card"><h2>Ton parcours, minute par minute</h2><div class="minutes" role="img" aria-label="${KIND.map(([k, l]) => `${l} ${Math.round(p[k] * 100)} %`).join(', ')}">${KIND.map(([k, , c]) => (p[k] ? `<i style="width:${p[k] * 100}%;background:${c}"></i>` : '')).join('')}</div><div class="legend">${KIND.map(([k, l, c]) => `<span><i style="background:${c}"></i>${l} ${pct(p[k], 0)}</span>`).join('')}</div>
      <div class="row" style="gap:36px;margin-top:16px;align-items:flex-start">${box(`Camps à ${mmss(p.until)}`, p.camps, `${opp ? `${p.oppCamps} pour ${esc(opp.champ.name)}, ` : ''}${p.max} au maximum dans ta jungle`)}${p.turn ? box('Entre deux changements de côté', mmss(p.turn), 'en moyenne') : ''}${p.dry ? box('Plus long passage à vide', plural(p.dry.minutes, 'minute'), `vers ${mmss(Math.max(60, p.dry.from))}`) : ''}${p.stolen ? box('Camps pris chez l\'autre', `${p.stolen.me} contre ${p.stolen.opp}`, 'sur toute la partie') : ''}</div>
      <p class="small soft" style="margin-top:12px">« Rien gagné » : une minute sans camp, sans kill et sans objectif, souvent du déplacement ou de l'attente. Riot donne une position par minute, pas plus. Les camps laissés debout ne sont pas connus un par un : le maximum est théorique.</p></section>
    <section class="card"><h2>Passages en voie avant 14:00</h2>${g.total ? `<p>${g.hits} sur ${g.total} ${g.hits > 1 ? 'ont' : 'a'} donné un kill ou un assist.${g.missed ? ` Les autres t'ont coûté environ ${plural(g.missed, 'camp')}.` : ''}</p>${g.list.map((x) => `<div class="ctx" style="grid-template-columns:62px minmax(0,1fr) auto"><span class="num">${mmss(x.t)}</span><span>${esc(x.text)}</span><span class="badge ${RES[x.result]}">${x.result}</span></div>`).join('')}` : '<p class="soft">Aucun passage en voie repéré.</p>'}<p class="small soft" style="margin-top:10px">Un passage rapide entre deux relevés n'est pas vu. Un Saut éclair forcé non plus : un gank « sans résultat » a pu être utile.</p></section>
    <section class="grid two"><div class="card"><h2>Objectifs et invasions</h2><table><thead><tr><th></th><th class="r">Pris par ton équipe</th><th class="r">Tu y étais</th></tr></thead><tbody>${ctl('Dragons', j.control.dragon)}${ctl('Larves et Héraut', j.control.herald)}${ctl('Baron', j.control.baron)}</tbody></table><p class="small soft" style="margin-top:10px">${j.deep === null ? '' : `Tu passes ${pct(j.deep, 0)} de ton temps côté adverse entre 2:00 et 25:00. `}${plural(j.raids, 'kill sur leur jungler chez lui', 'kills sur leur jungler chez lui')}, ${plural(j.lostIn, 'mort dans leur jungle', 'morts dans leur jungle')}.</p></div>
    ${j.duel ? `<div class="card"><h2>Toi et ${esc(opp.champ.name)}</h2><table><thead><tr><th>À ${mmss(p.until)}</th><th class="r">Toi</th><th class="r">Adversaire</th></tr></thead><tbody>${j.duel.map((r) => `<tr><td>${esc(r.label)}</td><td class="r num ${r.me > r.opp ? 'up' : ''}">${nf(r.me)}${r.unit}</td><td class="r num ${r.opp > r.me ? 'down' : ''}">${nf(r.opp)}${r.unit}</td></tr>`).join('')}</tbody></table></div>` : ''}</section>`;
}

// ---------- Jungle, sur plusieurs parties ----------
export function jungleTrends(P) {
  const j = P.jungle; if (!j?.metrics) return `<div class="card empty"><h2>Pas assez de parties en jungle</h2><p class="soft">Il en faut trois avec une chronologie complète. ${j?.games ? `Tu en as ${j.games}.` : ''}</p></div>`;
  const v = (m, x) => (x === null ? '–' : `${nf(x, x % 1 && !m.unit ? 1 : 0)}${m.unit}`);
  const row = (m) => { const d = m.now === null || m.prev === null ? null : Math.round((m.now - m.prev) * 10) / 10; const small = d !== null && Math.abs(d) < Math.max(0.3, Math.abs(m.prev) * 0.06); const good = d && !small && m.better ? (d > 0) === (m.better === 'high') : null; return `<tr><td>${esc(m.label)}</td><td class="r num">${v(m, m.now)}</td><td class="r num soft">${v(m, m.prev)}</td><td class="r ${good === null ? 'soft' : good ? 'up' : 'down'}">${d === null ? '' : small ? 'stable' : `${d > 0 ? '+' : '−'}${nf(Math.abs(d), d % 1 ? 1 : 0)}`}</td></tr>`; };
  const NAME = { dragon: 'Dragons', herald: 'Larves et Héraut', baron: 'Baron' };
  return `<div class="grid side"><div class="card"><h2>Ta jungle sur ${plural(j.games, 'partie')}</h2><table style="margin-top:8px"><thead><tr><th></th><th class="r">Maintenant</th><th class="r">Avant</th><th class="r">Écart</th></tr></thead><tbody>${j.metrics.map(row).join('')}</tbody></table><p class="small soft" style="margin-top:10px">${j.prevGames >= 5 ? `Comparé à tes ${j.prevGames} parties de jungle précédentes.` : 'La comparaison s\'affiche dès cinq parties de jungle plus anciennes.'} Mesuré minute par minute.</p></div>
    <div class="stack"><div class="card"><h2>Objectifs</h2><table><thead><tr><th></th><th class="r">Pris</th><th class="r">Tu y étais</th></tr></thead><tbody>${j.control.map((c) => `<tr><td>${NAME[c.key]}</td><td class="r num">${c.total ? pct(c.ours / c.total, 0) : '–'}</td><td class="r num">${c.seen ? pct(c.there / c.seen, 0) : '–'}</td></tr>`).join('')}</tbody></table></div>
    ${j.champs.length ? `<div class="card scroll"><h2>Par champion</h2><table><thead><tr><th>Champion</th><th class="r">Parties</th><th class="r">Camps à 15 min</th><th class="r">À vide</th></tr></thead><tbody>${j.champs.map((c) => `<tr><td><div class="row" style="flex-wrap:nowrap">${champ(c.champ, 's')}${esc(c.champ.name)}</div></td><td class="r num">${c.wins} V, ${c.games - c.wins} D</td><td class="r num">${nf(c.camps, 1)}</td><td class="r num">${nf(c.empty)} %</td></tr>`).join('')}</tbody></table></div>` : ''}</div></div>`;
}

// ---------- Style de jeu ----------
const MARK = { ok: ['check', 'up', 'Bien fait'], mid: ['minus', 'gold', 'Moyen'], ko: ['cross', 'down', 'À corriger'] };
const mark = (v) => { const [i, c, t] = MARK[v] || ['minus', 'soft', 'Non jugé']; return `<span class="jobv ${c}">${v === 'mid' || !MARK[v] ? '<i aria-hidden="true"></i>' : ic(i)}${t}</span>`; };

/** Onglet « Ton rôle » d'une partie. */
export function roleView(a) {
  const r = a.coach.role; const dmg = r.targets.some((t) => t.dealt !== null);
  return `<section class="card"><header><h2>${esc(r.label)}${r.verdict ? ` : ${esc(r.verdict.toLowerCase())}` : ''}</h2>${r.verdict ? `<span class="badge ${r.score >= 0.7 ? 'ok' : r.score < 0.4 ? 'bad' : 'neu'}">${plural(r.judged, 'critère jugé', 'critères jugés')}</span>` : ''}</header>
    <p class="soft">${esc(r.what)}${r.note ? ` ${esc(r.note)}` : ''}</p>${r.verdict ? '' : '<p style="margin-top:8px">Pas assez de critères mesurables sur cette partie pour donner un avis.</p>'}
    <div class="jobs">${r.checks.map((x) => `<div><b>${esc(x.label)}</b><p>${esc(x.text)}${x.note ? ` <span class="soft">${esc(x.note)}</span>` : ''}</p>${mark(x.verdict)}</div>`).join('')}</div>
    ${r.fix ? `<p class="jobfix"><b>À travailler : ${esc(r.fix.label.toLowerCase())}.</b> ${esc(r.fix.text)}</p>` : ''}</section>
    <section class="card"><h2>Tes cibles</h2><p class="soft">Leurs deux menaces sont en tête, d'après leurs dégâts, leur or et leur résistance sur toute la partie. Morts comptées après 14:00 et dans les combats groupés.</p>
    <div class="scroll" style="margin-top:10px"><table><thead><tr><th>Adversaire</th><th class="r">${r.targets[0]?.estimated ? 'Part des éliminations' : 'Part de leurs dégâts'}</th><th class="r">Ses morts</th><th class="r">Avec toi</th>${dmg ? '<th class="r">Part de tes dégâts</th>' : ''}</tr></thead><tbody>${r.targets.map((t) => `<tr><td><div class="row" style="flex-wrap:nowrap">${champ(t.champ, 's eux')}<span>${esc(t.champ.name)}${t.top ? ' <span class="badge neu">menace</span>' : t.tank ? ' <span class="small soft">très résistant</span>' : ''}</span></div></td><td class="r num">${pct(t.share, 0)}</td><td class="r num">${t.died}</td><td class="r num">${t.with}</td>${dmg ? `<td class="r num">${t.dealt === null ? '–' : pct(t.dealt, 0)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
    ${r.missed.length ? `<p style="margin-top:12px"><b>À revoir en replay :</b> ${r.missed.slice(0, 5).map((f) => `<span class="num">${mmss(f.t)}</span> (${f.us} à ${f.them})`).join(', ')}. Tu aides à tuer quelqu'un, mais leurs menaces présentes survivent et le combat n'est pas gagné.</p>` : ''}
    <p class="small soft" style="margin-top:10px">${dmg ? '« Part de tes dégâts » ne compte que les dégâts subis juste avant une mort : ceux qui ont survécu n\'apparaissent dans aucune API.' : 'Avec une clé Riot valide au moment de l\'analyse, l\'appli ajoute la part de tes dégâts reçue par chaque ennemi tué.'} Ce que tu visais sans le tuer reste à voir en replay.</p></section>`;
}

/** Bilan par rôle dans Progression. */
function rolesCard(P) {
  if (!P.roles?.length) return '';
  const n = (v, w) => (v ? `${v} ${w}` : '');
  return `<div class="card" style="margin-bottom:14px"><h2>Fais-tu le travail de ton champion ?</h2><p class="soft">Un bilan par type de champion joué, sur tes 50 dernières parties analysées au plus.</p>${P.roles.map((r) => `<div class="jobrow"><div class="row"><h3>${esc(r.label)}</h3>${r.champs.map((c) => champ(c, 's')).join('')}<span class="small soft">${plural(r.games, 'partie')}</span></div>${r.games < r.need ? `<p class="small soft">Encore ${plural(r.need - r.games, 'partie')} pour un bilan fiable.</p>` : `
    <div class="jobbars">${r.checks.map((x) => `<div><span>${esc(x.label)}</span><i role="img" aria-label="${x.ok} bien, ${x.mid} moyen, ${x.ko} à corriger"><u class="g" style="flex:${x.ok}"></u><u class="m" style="flex:${x.mid}"></u><u class="b" style="flex:${x.ko}"></u></i><span class="small soft">${[n(x.ok, 'bien'), n(x.mid, 'moyen'), n(x.ko, 'à corriger')].filter(Boolean).join(', ')}</span></div>`).join('')}</div>
    ${r.aim ? `<p class="small" style="margin-top:8px">Tu participes à ${pct(r.aim.hit / r.aim.hitDied, 0)} des morts de leurs deux menaces et à ${pct(r.aim.rest / r.aim.restDied, 0)} des morts des autres, sur ${r.aim.hitDied + r.aim.restDied} morts.${r.aim.verdict === 'ko' ? ' <b>Tu passes trop souvent à côté des cibles qui comptent.</b>' : r.aim.verdict === 'ok' ? ' Tu ne négliges pas les cibles qui comptent.' : ''}</p>` : ''}
    ${r.weak ? `<p class="jobfix"><b>Ce qui revient : ${esc(r.weak.label.toLowerCase())}</b>, à corriger dans ${r.weak.ko} parties sur ${r.weak.of}. ${esc(r.weak.text)}</p>` : ''}`}</div>`).join('')}</div>`;
}

export function styleView(P, s) { return rolesCard(P) + traitsView(P, s); }
function traitsView(P, s) {
  const y = P.style; if (!y?.traits.length) return `<div class="card empty"><h2>Ton style se dessine</h2><p class="soft">Il faut ${y?.need || 10} parties analysées face à un adversaire direct. Tu en as ${y?.games || 0}.</p></div>`;
  const on = s.settings.coach?.personal;
  return `<div class="card"><h2>${esc(y.title)}</h2><p class="soft">D'après ${plural(y.games, 'partie')}. Chaque trait te compare à tes adversaires directs dans ces mêmes parties, au même poste.</p>
    <div class="traits">${y.traits.map((t) => `<div><b>${esc(t.label)}</b><div class="taxis"><span class="${t.side < 0 ? 'on' : ''}">${esc(t.sides[0])}</span><i><u style="left:${50 + t.value * 46}%"></u></i><span class="${t.side > 0 ? 'on' : ''}">${esc(t.sides[1])}</span></div><p class="small soft">${esc(t.text)}${t.side ? '' : ' Équilibré.'}</p></div>`).join('')}</div></div>
    <div class="card" style="margin-top:14px"><h2>Ce que ça change dans tes conseils</h2>${y.adapt.length ? `<ul style="padding-left:18px;margin-top:8px;display:grid;gap:6px">${y.adapt.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul><p class="small soft" style="margin-top:10px">${on ? 'Ces lignes s\'ajoutent à ton plan de partie, à l\'étape où elles comptent, sous « Pour toi ».' : 'L\'adaptation est désactivée dans les Réglages.'}</p>` : '<p class="soft" style="margin-top:8px">Rien à adapter : ton jeu est équilibré face à tes adversaires directs.</p>'}</div>`;
}

// ---------- Quiz ----------
