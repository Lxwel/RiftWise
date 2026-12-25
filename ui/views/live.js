import { champ, item, esc, ic, mmss, nf, sg, plural, ROLE, spell, top } from '../lib.js';
import { overlayHtml, SAMPLE } from '../overlayView.js';
import { boardCard, planCard, threatCard, LANE_NAME } from '../planView.js';
import { device } from './other.js';

/** Frise de la rivière : les objectifs à venir, fosse du Baron en haut, fosse du Dragon en bas, « maintenant » à gauche. */
function river(m) {
  const W = 1000; const H = 148; const span = 420; const X0 = 90; const X1 = W - 40; const mid = H / 2;
  const x = (s) => X0 + Math.min(1, s / span) * (X1 - X0);
  const items = m.objectives.filter((o) => o.state !== 'gone');
  const marks = items.map((o) => {
    const up = o.state === 'up'; const far = !up && o.in > span; const px = up ? X0 : x(o.in); const top = o.pit === 'top'; const y = top ? mid - 34 : mid + 34;
    if (far) return null;
    const left = px > W * 0.72; const label = `${o.name}${o.key === 'grubs' && o.taken ? ` (${3 - o.taken} restantes)` : ''}`;
    return `<g><line x1="${px}" x2="${px}" y1="${mid}" y2="${y}" stroke="var(--encre)" stroke-width="1.5"/><path d="M${px} ${y - 9}l9 9-9 9-9-9z" fill="${up ? 'var(--or)' : 'var(--encre)'}"/><text x="${px + (left ? -16 : 16)}" y="${y + (top ? -4 : 2)}" font-size="19" font-weight="700" text-anchor="${left ? 'end' : 'start'}">${esc(label)}</text><text class="t" x="${px + (left ? -16 : 16)}" y="${y + (top ? 14 : 20)}" text-anchor="${left ? 'end' : 'start'}">${up ? `disponible${o.despawn ? ` jusqu'à ${mmss(o.despawn)}` : ''}` : `dans ${mmss(o.in)}, à ${mmss(o.at)}`}</text></g>`;
  }).filter(Boolean).join('');
  const far = items.filter((o) => o.state === 'soon' && o.in > span).map((o) => `${o.name} à ${mmss(o.at)}`);
  const ticks = [60, 120, 180, 240, 300, 360].map((s) => `<text class="t" x="${x(s)}" y="${mid + 5}" text-anchor="middle" style="fill:var(--encre)">${mmss(m.time + s)}</text>`).join('');
  return `<svg class="river" viewBox="0 0 ${W} ${H}" role="img" aria-label="Objectifs à venir : ${esc(items.map((o) => `${o.name} ${o.state === 'up' ? 'disponible' : `dans ${mmss(o.in)}`}`).join(', '))}">
    <path d="M0 ${mid - 13}C160 ${mid - 20} 320 ${mid - 7} 500 ${mid - 13}S840 ${mid - 20} ${W} ${mid - 12}V${mid + 13}C840 ${mid + 7} 660 ${mid + 20} 500 ${mid + 13}S160 ${mid + 7} 0 ${mid + 14}Z" fill="#17405a"/>
    <text x="8" y="${mid + 5}" font-size="14" font-weight="600">Maintenant</text>${ticks}${marks}</svg><table class="river-list"><tbody>${[...items].sort((a, b) => (a.state === 'up' ? -1 : a.in) - (b.state === 'up' ? -1 : b.in)).map((o) => `<tr><td>${esc(o.name)}</td><td class="r num ${o.state === 'up' || o.in < 60 ? 'gold' : ''}">${o.state === 'up' ? 'disponible' : `dans ${mmss(o.in)}`}</td></tr>`).join('')}</tbody></table>${far.length ? `<p class="small soft river-far">Plus tard : ${esc(far.join(', '))}.</p>` : ''}`;
}

const choices = (list) => (list.length ? list.map((c) => `<article class="choice"><h3>${esc(c.title)}</h3><p class="soft">${esc(c.facts.join(', '))}</p><ul>${c.options.map((o) => `<li><b>${esc(o.label)}</b><em class="when">Si ${esc(o.when)}</em><em>${esc(o.how)}</em><span>${esc(o.pro)}</span><span class="con">${esc(o.con)}</span></li>`).join('')}</ul><p class="small soft" style="margin-top:8px"><b>Pourquoi ?</b> ${esc(c.why)}</p></article>`).join('') : '<p class="soft">Aucune décision importante en ce moment. Suis ton plan.</p>');

const lanes = (l) => (!l ? '' : `<div class="card"><header><h2>État des voies</h2></header><table><thead><tr><th>Voie</th><th class="r">Or d'objets</th><th class="r">Niveaux</th><th class="r">Kills, morts</th></tr></thead><tbody>${l.map((x) => `<tr><td>${LANE_NAME[x.lane]}</td><td class="r num ${x.gold > 0 ? 'up' : x.gold < 0 ? 'down' : ''}">${sg(x.gold)}</td><td class="r num">${x.level > 0 ? '+' : x.level < 0 ? '−' : ''}${Math.abs(x.level)}</td><td class="r num">${x.kills}, ${x.deaths}</td></tr>`).join('')}</tbody></table><p class="small soft" style="margin-top:10px">Lu dans le tableau des scores, ton équipe face à la leur.</p></div>`);

function duel(m) {
  const a = m.me; const b = m.opponent;
  if (!a || !b) return '<p class="soft">Le jeu n\'indique pas les postes dans ce mode : pas de comparaison directe.</p>';
  const row = (label, x, y, f = nf) => `<span class="num ${x > y ? 'lead' : ''}">${f(x)}</span><span>${label}</span><span class="num ${y > x ? 'lead' : ''}">${f(y)}</span>`;
  return `<div class="vs">${champ(a.champ, `nous ${a.dead ? 'dead' : ''}`)}<span>${esc(ROLE[a.role])}</span><span style="justify-self:end">${champ(b.champ, `eux ${b.dead ? 'dead' : ''}`)}</span>${row('niveau', a.level, b.level)}${row('sbires', a.cs, b.cs)}${row('sbires par minute', a.csMin, b.csMin, (v) => nf(v, 1))}${row('or d\'objets', a.itemGold, b.itemGold)}${row('vision', a.vision, b.vision)}</div>`;
}

const team = (m, ally) => `<div class="scroll"><table class="team"><thead><tr><th>${ally ? 'Ton équipe' : 'Adversaires'}</th><th class="r">Niv.</th><th>K/D/A</th><th class="r">Sbires</th><th class="r">Or d'objets</th><th>Objets</th></tr></thead><tbody>${m.players.filter((p) => p.ally === ally).map((p) => `<tr class="${p.me ? 'me' : ''}"><td><div class="row" style="flex-wrap:nowrap">${champ(p.champ, `s ${ally ? 'nous' : 'eux'} ${p.dead ? 'dead' : ''}`)}<span>${esc(p.champ.name)}${p.dead ? `<br><span class="small soft">retour ${mmss(p.respawn)}</span>` : ''}</span></div></td><td class="r num">${p.level}</td><td class="num">${p.k}/${p.d}/${p.a}</td><td class="r num">${p.cs}</td><td class="r num gold">${nf(p.itemGold)}</td><td><div class="items">${p.items.slice(0, 7).map((i) => item(i.id, i.name)).join('')}</div></td></tr>`).join('')}</tbody></table></div>`;

function spells(s) {
  const m = s.live;
  if (!m.spellsAllowed) return '<p class="soft">Chronos de sorts indisponibles ici. Riot n\'autorise pas clairement ce suivi : il reste réservé au mode Entraînement et aux parties personnalisées.</p>';
  return `<p class="soft small" style="margin-bottom:10px">Clique quand tu vois un sort utilisé, ou ${esc(s.settings.hotkeys.flash[0])} à 5 pour le Saut éclair. Un second clic annule.</p><div class="spells">${m.spells.map((f) => `<div class="foe">${champ(f.champ, 's eux')}<span class="small">${esc(f.champ.name)}<br><span class="soft">+${f.haste} accélération</span></span>${f.spells.map((x, i) => (x ? `<button class="sp ${x.left ? 'on' : ''}" data-act="spell" data-key="${esc(f.key)}" data-slot="${i}" ${x.trackable ? '' : 'disabled title="Sort à charges, non suivi"'}>${spell(x)}<span class="num">${!x.trackable ? 'charges' : x.left ? mmss(x.left) : `${x.cd} s`}</span></button>` : '<span></span>')).join('')}<button class="mini" data-act="cosmic" data-key="${esc(f.key)}" aria-pressed="${f.cosmic}" title="La rune Savoir cosmique adverse n'est pas visible par l'API : coche-la si tu l'as vue">${f.cosmic ? 'Savoir cosmique ✓' : 'Savoir cosmique ?'}</button></div>`).join('')}</div>`;
}

const jungler = (j) => (!j ? '' : `<div class="card"><header><h2>Jungler adverse</h2></header><div class="row" style="flex-wrap:nowrap">${champ(j.champ, `eux ${j.dead ? 'dead' : ''}`)}<div><b>${esc(j.champ.name)}</b><br>${j.dead ? `Mort, retour dans <span class="num">${mmss(j.respawn)}</span>` : j.at ? `${esc(j.what)}${j.where ? ` ${esc(j.where)}` : ''}, il y a <span class="num gold">${mmss(j.ago)}</span>` : '<span class="soft">Pas encore apparu dans une annonce.</span>'}</div></div><p class="small soft" style="margin-top:10px">Dernière apparition dans les annonces du jeu (kill, dragon, Baron, tour). Sa position en direct n'est pas fournie par Riot.</p></div>`);

const chk = (n, l, on) => `<label><input type="checkbox" data-act="ov" data-k="${n}" ${on ? 'checked' : ''}>${l}</label>`;
/** Hors partie : réglages de l'assistant, avec un aperçu fidèle de l'overlay. */
function setup(s) {
  const o = s.settings.overlay; const f = s.settings.focus;
  if (s.viewer) return `${top('En jeu', 'La partie s\'affichera ici dès qu\'elle commence sur le PC de jeu.')}<div class="card empty"><h2>Aucune partie en cours</h2><p class="soft">Laisse cette page ouverte : elle se met à jour toute seule.</p></div>`;
  return `${top('En jeu', 'Configure l\'assistant qui t\'accompagne pendant la partie.')}${s.status.ready ? '' : '<p class="err">Données du jeu en cours de téléchargement. Vérifie ta connexion si ce message reste affiché.</p>'}
    <div class="grid two"><div class="stage" role="img" aria-label="Aperçu de l'overlay"><div style="opacity:${o.enabled ? o.opacity : 0.15}">${overlayHtml({ ...SAMPLE, reminder: f.enabled ? 'Une minute avant l\'objectif : ton rappel s\'affiche ici.' : null, focusTitle: null, warnings: s.settings.coach.warnings ? SAMPLE.warnings : [] }, o, s.settings.coach)}</div></div>
    <div class="stack"><div class="card"><header><h2>Overlay en jeu</h2><input type="checkbox" class="sw" role="switch" data-act="ov" data-k="enabled" aria-label="Afficher l'overlay pendant la partie" ${o.enabled ? 'checked' : ''}></header><div class="opts">${chk('objectives', 'Objectifs, jungler et écart d\'or', o.objectives)}${chk('choices', 'Plan de partie et choix du moment', o.choices)}${chk('spells', 'Sorts d\'invocateur (Entraînement et personnalisées)', o.spells)}<label class="range">Opacité <input type="range" data-act="ov" data-k="opacity" min="0.4" max="1" step="0.05" value="${o.opacity}"><span class="num">${Math.round(o.opacity * 100)} %</span></label><label class="range">Taille <input type="range" data-act="ov" data-k="scale" min="0.6" max="1.4" step="0.05" value="${o.scale}"><span class="num">${Math.round(o.scale * 100)} %</span></label>${chk('compact', 'Version réduite : timers et or seulement', o.compact)}${chk('locked', 'Verrouillé : tous les clics vont au jeu', o.locked)}</div><p class="small soft" style="margin-top:12px">En jeu : attrape le bandeau du haut pour déplacer, tire le coin en bas à droite pour la taille, « − » pour réduire. <button class="link" style="color:var(--nous);font-size:12.5px" data-act="ovreset">Replacer l'overlay</button></p><p class="small soft" style="margin-top:6px">Règle League sur « Sans bordure » dans ses options vidéo, sinon l'overlay reste caché.</p></div>
    <div class="card"><header><h2 class="row">${ic('cap', 'gold')}Rappels de coaching</h2><input type="checkbox" class="sw" role="switch" data-act="focus-on" aria-label="Activer les rappels de coaching" ${f.enabled ? 'checked' : ''}></header><p class="soft">Des rappels réguliers en jeu pour travailler un axe précis. Ils suivent l'exercice lancé dans Progression.</p></div>
    ${device(s)}</div></div>`;
}

export function live(s) {
  const m = s.live;
  if (!m) return setup(s);
  const t = m.ours.itemGold + m.theirs.itemGold || 1; const diff = m.ours.itemGold - m.theirs.itemGold;
  const side = (x, c) => { const big = `<span class="big">${x.kills}</span>`; const txt = `<span>${plural(x.towers, 'tour')}<br>${plural(x.drakes.length, 'dragon')}</span>`; return `<div class="side ${c}">${c === 'eux' ? txt + big : big + txt}</div>`; };
  return `${top('En jeu', `${m.me ? esc(m.me.champ.name) : 'Partie'} en direct${m.mode === 'PRACTICETOOL' ? ', mode Entraînement' : m.custom ? ', partie personnalisée' : ''}`)}
    <div class="card"><div class="score">${side(m.ours, 'nous')}<div class="mid"><span class="t num">${mmss(m.time)}</span><br><span class="${diff >= 0 ? 'up' : 'down'} num" style="font-size:17px">${sg(diff)}</span> <span class="small soft">or d'objets</span></div>${side(m.theirs, 'eux')}</div><div class="balance" aria-hidden="true"><i class="n" style="width:${(m.ours.itemGold / t) * 100}%"></i><i class="e" style="flex:1"></i></div>
    ${m.map === 11 && m.objectives.length ? `<div style="margin-top:12px">${river(m)}${m.objectives.filter((o) => o.buff).map((o) => `<p>Bonus du Baron pour ${o.buff.team === m.myTeam ? 'ton équipe' : 'l\'adversaire'}, encore ${mmss(o.buff.left)}.</p>`).join('')}${m.inhibs.map((i) => `<p>Inhibiteur ${i.ally ? 'adverse' : 'allié'} détruit, retour dans ${mmss(i.left)}.</p>`).join('')}</div>` : ''}</div>
    ${m.reminder ? `<div class="banner" style="margin:14px 0 0">${ic('cap', 'gold')} <b>Ton axe de travail.</b> ${esc(m.reminder)}</div>` : ''}
    ${m.board ? `<div style="margin-top:14px">${boardCard(m.board)}</div>` : ''}
    ${m.plan ? `<div style="margin-top:14px">${planCard(m.plan, m.time)}</div>` : ''}
    ${m.threats?.threats.length ? `<div style="margin-top:14px">${threatCard(m.threats)}</div>` : ''}
    <div class="grid side" style="margin-top:14px"><div class="stack"><div class="card"><h2 style="margin-bottom:12px">À toi de choisir</h2>${(m.warnings || []).map((w) => `<p class="err" style="margin-bottom:10px">${esc(w.text)}</p>`).join('')}${choices(m.choices)}</div>${jungler(m.jungler)}</div><div class="stack"><div class="card"><h2 style="margin-bottom:12px">Ton duel</h2>${duel(m)}<p class="small soft" style="margin-top:12px">Or en poche : <span class="num gold">${nf(m.gold)}</span></p></div>${m.board?.lanes ? '' : lanes(m.lanes)}</div></div>
    <div class="card" style="margin-top:14px"><h2 style="margin-bottom:8px">Les deux équipes</h2>${team(m, true)}<div style="height:16px"></div>${team(m, false)}<p class="small soft" style="margin-top:10px">L'or d'objets est la valeur des objets visibles, pas l'or total gagné : le jeu ne le communique pas.</p></div>
    <div class="grid two" style="margin-top:14px"><div class="card"><h2 style="margin-bottom:10px">Sorts d'invocateur adverses</h2>${spells(s)}</div>${device(s)}</div>`;
}
