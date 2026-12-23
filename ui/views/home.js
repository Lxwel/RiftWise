import { champ, day, esc, ic, ISSUE_ICON, item, kpiCards, lineChart, mmss, more, nf, outcome, pct, plural, sg, top } from '../lib.js';
import { syncBar } from './other.js';

const TIER = { IRON: ['Fer', '#8b8078'], BRONZE: ['Bronze', '#b3734a'], SILVER: ['Argent', '#a9bac6'], GOLD: ['Or', '#e3b452'], PLATINUM: ['Platine', '#3fb7b0'], EMERALD: ['Émeraude', '#25c476'], DIAMOND: ['Diamant', '#6b9cf5'], MASTER: ['Maître', '#b56be8'], GRANDMASTER: ['Grand maître', '#e8554f'], CHALLENGER: ['Challenger', '#f2d27a'] };
/** Écusson maison, teinté selon le rang. */
const crest = (tier) => { const c = TIER[tier]?.[1] || '#5f6f7c'; return `<svg class="crest" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"><path d="M50 8 84 27v40L50 92 16 67V27z" fill="${c}" fill-opacity=".12"/><path d="M50 22 72 34v26L50 76 28 60V34z" fill="${c}" fill-opacity=".22"/></g><path d="M50 30 63 47 50 68 37 47z" fill="${c}"/><path d="M50 30 63 47H37z" fill="#fff" fill-opacity=".35"/><path d="M8 40 16 34v26zM92 40 84 34v26z" fill="${c}"/></svg>`; };
export const rankName = (q) => (q ? `${TIER[q.tier]?.[0] || q.tier}${['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(q.tier) ? '' : ` ${q.division}`}` : 'Non classé');

function rankCard(p) {
  const q = p?.solo; const lp = p?.lp;
  return `<div class="card kpi">${crest(q?.tier)}<div><span class="l">Classé solo</span><b>${p ? rankName(q) : 'En attente'}</b><small>${q ? `${q.lp} LP` : p ? 'Aucun rang cette saison' : 'Ouvre le client League'}</small>${lp?.change !== null && lp?.change !== undefined ? `<small><span class="${lp.change >= 0 ? 'up' : 'down'} num">${lp.change >= 0 ? '▲ +' : '▼ −'}${Math.abs(lp.change)} LP</span> (${plural(lp.over, 'dernière')})</small>` : ''}</div></div>`;
}

const last = (m) => `<button class="last" data-act="open" data-id="${esc(m.id)}">${champ(m.champ)}<span>${outcome(m.win)}<small>${esc(m.queue)}</small></span><span class="num">${m.k} / ${m.d} / ${m.a}<small style="font-weight:400">${nf(m.cs)} CS</small></span><span class="items">${m.items.slice(0, 6).map((i) => item(i)).join('')}</span><span>${mmss(m.duration)}<br>${day(m.date)}</span></button>`;

function progress(s, ui, st) {
  const pts = (s.profile?.lp?.points || []).slice(-11); const canLp = pts.length > 1; const metric = ui.metric || (canLp ? 'lp' : 'cs');
  const options = [['lp', 'LP'], ['cs', 'Sbires / min'], ['vision', 'Vision / min']].map(([k, l]) => `<option value="${k}" ${metric === k ? 'selected' : ''}>${l}</option>`).join('');
  let body;
  if (metric === 'lp') {
    // Toutes les valeurs dans la même division : on affiche les LP lus en jeu. Sinon, l'écart depuis le premier relevé.
    const same = new Set(pts.map((p) => `${p.tier}${p.division}`)).size === 1;
    body = canLp ? `${lineChart('lp', [{ name: 'LP', color: 'var(--or)', values: pts.map((p) => (same ? p.lp : p.abs - pts[0].abs)) }], pts.map((p) => day(p.at)), { fmt: (v) => `${same ? nf(v) : v ? sg(v) : 0} LP`, fill: true, zero: false, last: `${s.profile.solo.lp} LP` })}${same ? '' : '<p class="small soft">LP gagnés ou perdus depuis le premier point, changements de division compris.</p>'}` : '<p class="soft" style="padding:24px 0">Le suivi de tes LP commence maintenant. Riot ne donne pas l\'historique : la courbe se construit à chaque classée jouée avec l\'appli ouverte.</p>';
  } else body = st.series.length > 1 ? lineChart(metric, [{ name: metric === 'cs' ? 'Sbires par minute' : 'Vision par minute', color: 'var(--or)', values: st.series.map((p) => p[metric]) }], st.series.map((p) => day(p.date)), { fill: true }) : '<p class="soft">Il faut au moins deux parties.</p>';
  return `<div class="card"><header><h2>Progression</h2><select data-act="metric" aria-label="Mesure affichée">${options}</select></header>${body}</div>`;
}

export function home(s, ui) {
  const h = ui.home; const st = h?.stats; const t = ui.progress; const name = s.profile?.name;
  const live = s.status.inGame; const drafting = Boolean(s.draft);
  const cta = live ? ['Ta partie est en cours', 'Le tableau de bord suit la partie en direct.', '<button class="main" data-act="go" data-to="live">Voir la partie</button>']
    : drafting ? ['Tu es en sélection', 'Les suggestions sont prêtes.', '<button class="main" data-act="go" data-to="draft">Voir les suggestions</button>']
      : ['Prochaine session', s.status.client ? 'League est ouvert. Lance une partie pour activer le coaching en jeu.' : 'Lance une partie pour activer le coaching en jeu.', s.viewer || s.status.client ? '' : '<button class="main" data-act="launch">Lancer League of Legends</button>'];
  const bar = (i) => { const hot = i.rate >= 0.6 ? 'hot' : 'mid'; return `<div class="axis">${ic(ISSUE_ICON[i.key], hot)}<span>${esc(i.title)}</span><span class="num">${i.games} / ${i.of}</span><div class="meter"><i class="${hot}" style="width:${i.rate * 100}%"></i></div></div>`; };
  return `${top(name ? `Bienvenue, <span class="gold">${esc(name)}</span>` : 'Bienvenue', 'Analyse tes parties, corrige tes erreurs et progresse sur la Faille.')}
    ${s.status.ready ? '' : `<p class="err">${s.status.dataError ? 'Impossible de télécharger les données du jeu. Vérifie ta connexion, nouvel essai dans 15 secondes.' : 'Téléchargement des données du patch…'}</p>`}
    ${h && !h.clientConnected ? '<p class="banner">Client League fermé : ouvre-le et connecte-toi pour charger ton compte et ton historique. S\'il est déjà ouvert, indique son dossier dans Réglages.</p>' : ''}
    ${syncBar(s)}<div class="grid kpis">${rankCard(s.profile)}${st?.games ? kpiCards(st) : '<div class="card kpi" style="grid-column:span 4"><p class="soft">Tes chiffres apparaîtront ici dès que ton historique sera chargé.</p></div>'}</div>
    <div class="grid split"><div class="stack">
      <div class="card"><header><h2>Dernières parties</h2>${more('Voir l\'historique', 'matchs')}</header>${h?.recent.length ? h.recent.map(last).join('') : `<p class="soft">${h ? 'Aucune partie trouvée.' : 'Chargement…'}</p>`}</div>
      ${st?.pool.length ? `<div class="card"><header><h2>Ton champion pool <span class="soft small" style="font-weight:400">(${plural(st.games, 'dernière partie', 'dernières parties')})</span></h2>${more('Voir les statistiques', 'stats')}</header>${st.pool.map((c) => `<div class="pool">${champ(c.champ)}<span><b>${esc(c.champ?.name)}</b><small>${plural(c.games, 'partie')}</small></span><span><b>${pct(c.wins / c.games, 0)}</b><small><span class="up">${c.wins} V</span> <span class="down">${c.games - c.wins} D</span></small></span><span><small>KDA</small><b>${nf(c.kda, 1)}</b></span><span><b>${nf(c.cs, 1)}</b><small>CS/min</small></span><span><b>${nf(c.vision, 1)}</b><small>Vision/min</small></span></div>`).join('')}</div>` : ''}
    </div><div class="stack">
      ${st?.games ? progress(s, ui, st) : ''}
      <div class="card"><header><h2>Tes priorités</h2>${more('Voir le détail', 'progression')}</header>${t?.habits?.length ? `${t.habits.slice(0, 4).map(bar).join('')}${t.exercises[0] ? `<p class="small" style="margin-top:10px"><span class="gold">Exercice en cours.</span> ${esc(t.exercises[0].goal)} : ${plural(t.exercises[0].wins, 'réussite')} sur ${plural(t.exercises[0].played, 'partie')}.</p>` : ''}` : `<p class="soft">${t ? 'Aucune partie de 15 minutes ou plus analysée pour l\'instant.' : 'Analyse de tes parties…'}</p>`}</div>
      <div class="card cta">${ic('cal')}<div><h2>${cta[0]}</h2><p>${cta[1]}</p></div>${cta[2]}</div>
    </div></div>`;
}
