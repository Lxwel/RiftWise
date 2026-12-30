import { api, esc, ic, morph, stream, token, top, ROLES } from './lib.js';
import { live } from './views/live.js';
import { draft } from './views/draft.js';
import * as review from './views/review.js';
import * as other from './views/other.js';
import { home } from './views/home.js';
import { news } from './views/news.js';

const MENUS = [['accueil', 'Accueil', 'home'], ['draft', 'Champ Select', 'helm'], ['live', 'En jeu', 'swords'], ['matchs', 'Après-match', 'list'], ['progression', 'Progression', 'bars'], ['stats', 'Statistiques', 'pie'], ['entrainement', 'Entraînement', 'target'], ['reglages', 'Réglages', 'gear']];
const $ = (id) => document.getElementById(id);
let S = null;
document.body.classList.toggle('app', /Electron/.test(navigator.userAgent)); // bandeau de déplacement : seulement dans la fenêtre de l'appli
const ui = { page: location.hash.split('/')[1] || 'accueil', tab: 'resume', target: 1000, period: 10, queue: 'all', filters: { champ: '', role: '' }, stamp: 0, manual: { role: 'middle', slots: {}, result: null }, follow: true };

const VIEWS = { accueil: () => home(S, ui), draft: () => draft(S, ui), live: () => live(S), matchs: () => (ui.open ? review.detail(ui) : review.list(ui)), progression: () => other.progress(S, ui), stats: () => other.stats(S, ui), entrainement: () => other.trainingPage(S, ui), nouveautes: () => news(S, ui), reglages: () => other.settings(S) };

function toast(msg) { document.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 4500); }

function render(force) {
  if (!S) {
    morph($('main'), ui.refused || !token ? `${top('Relier cet appareil', 'Recopie le code affiché dans Riftwise sur ton PC de jeu, page « En jeu ».')}${token ? '<p class="err">Ce code n\'est pas valable. Il change à chaque réactivation.</p>' : ''}<form id="pair" class="row"><input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" aria-label="Code à 8 caractères" placeholder="Code à 8 caractères" required><button class="main" type="submit">Relier</button></form>` : '<p class="soft">Connexion…</p>');
    return;
  }
  const dot = { live: S.live, draft: S.draft };
  morph($('nav'), `<div class="brand"><img src="/img/logo.png" alt=""><b>RIFTWISE</b></div>${MENUS.filter(([k]) => !S.viewer || k !== 'reglages').map(([k, l, i]) => `<a href="#${token}/${k}" ${ui.page === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span>${dot[k] ? '<i title="En cours"></i>' : ''}</a>`).join('')}<div class="foot"><span><i class="${S.status.client ? '' : 'off'}"></i>Client League ${S.status.client ? 'connecté' : 'fermé'}</span><span><i class="${S.status.ready ? '' : 'off'}"></i>${S.status.patch ? `Données du patch ${esc(S.status.patch.split('.').slice(0, 2).join('.'))}` : 'Données en attente'}</span><button data-act="go" data-to="nouveautes" title="Voir les nouveautés">Riftwise ${esc(S.update?.version || '')}${ic('chev')}</button></div>`);
  if (!force && ui.page === 'reglages') { const v = $('maj'); if (v) morph(v, other.updateLine(S)); return; } // ne pas écraser une saisie en cours
  morph($('main'), `${S.demo ? '<p class="banner demo">Démo : toutes les parties et statistiques affichées sont fictives.</p>' : ''}${!S.viewer && S.update?.state === 'prete' && !S.live && ui.page !== 'nouveautes' ? `<div class="upd"><span>Riftwise ${esc(S.update.next)} est prêt.</span><button data-act="go" data-to="nouveautes">Ce qui change</button><button class="main" data-act="update" data-do="install">Mettre à jour</button></div>` : ''}${VIEWS[ui.page]()}`);
  if (ui.page === 'matchs' && ui.analysis && !ui.analysis.unsupported) review.bindCharts($('main'), ui.analysis);
}

async function load(kind, url) {
  const id = `${url}|${ui.stamp}`; if (ui[`${kind}Id`] === id && ui[kind]) return;
  ui[`${kind}Id`] = id; ui[`${kind}Error`] = null;
  try { const t = await api(url); if (ui[`${kind}Id`] === id) ui[kind] = t; } catch (e) { if (ui[`${kind}Id`] === id) { ui[kind] = null; ui[`${kind}Error`] = e.message; } }
}
const loadProgress = () => load('progress', `/api/progress?period=${ui.page === 'accueil' ? 10 : ui.period}&queue=${ui.page === 'accueil' ? 'all' : ui.queue}${ui.page === 'progression' && ui.pchamp ? `&champ=${ui.pchamp}` : ''}`);
async function loadQuiz(at) { ui.quizError = null; try { ui.quiz = await api(`/api/quiz${at === undefined ? '' : `?at=${Number(at)}`}`); } catch (e) { ui.quizError = e.message; } render(); }
const up = () => window.scrollTo({ top: 0 });
const loadStats = () => load('stats', `/api/stats?period=${ui.period}&queue=${ui.queue}&champ=${ui.filters.champ}&role=${ui.filters.role}`);
async function enter() {
  if (!S.status.ready) return;
  if (ui.page === 'matchs' && !ui.open) { try { ui.matches = await api('/api/matches'); } catch (e) { toast(e.message); } }
  if (ui.page === 'accueil') { try { ui.home = await api('/api/home'); } catch (e) { toast(e.message); } render(); }
  if (['progression', 'accueil', 'entrainement'].includes(ui.page)) { await loadProgress(); if (ui.progress?.champs) ui.pchamps = ui.progress.champs; }
  if (ui.page === 'stats') await loadStats();
  if (['progression', 'entrainement'].includes(ui.page) && !ui.quiz) await loadQuiz();
  if (ui.page === 'nouveautes' && !ui.news) ui.news = await fetch('/nouveautes.json').then((r) => r.json()).catch(() => []);
  if (ui.page === 'draft' && !ui.champions?.length) { try { ui.champions = await api('/api/champions'); } catch { /* réessaie à la prochaine visite */ } }
  render();
}
function go(page) { if (!VIEWS[page]) return; ui.page = page; ui.open = null; ui.analysis = null; ui.analysisError = null; history.replaceState(null, '', `#${token}/${page}`); render(true); window.scrollTo(0, 0); enter(); }

let ultKey = '';
async function loadUlts(enemies) {
  const k = enemies.filter((e) => e.champ).map((e) => e.champ.key).join(',');
  if (k === ultKey) return; ultKey = k; ui.ults = k ? await api(`/api/ultimates?ids=${k}`).catch(() => []) : []; render();
}
async function simulate(champ) {
  const by = Object.fromEntries((ui.champions || []).map((c) => [c.name.toLowerCase(), c.key])); const m = ui.manual;
  const side = (s) => ROLES.map((r) => ({ role: r, key: by[(m.slots[`${s}-${r}`] || '').trim().toLowerCase()] })).filter((x) => x.key && !(s === 'a' && x.role === m.role));
  m.result = await api('/api/draft/simulate', { role: m.role, allies: side('a'), enemies: side('e'), champ: champ || by[(m.slots[`a-${m.role}`] || '').trim().toLowerCase()] }); render(); loadUlts(m.result.enemies);
}

const ACT = {
  go: (d) => go(d.to), open: async (d) => { if (ui.page !== 'matchs') { ui.page = 'matchs'; history.replaceState(null, '', `#${token}/matchs`); } ui.open = d.id; ui.tab = 'resume'; ui.analysis = null; ui.analysisError = null; render(); window.scrollTo(0, 0); try { ui.analysis = await api(`/api/matches/${d.id}`); } catch (e) { ui.analysisError = e.message; } render(); },
  back: () => { ui.open = null; ui.analysis = null; ui.analysisError = null; render(); enter(); }, tab: (d) => { ui.tab = d.tab; render(); }, launch: async () => { await api('/api/launch', {}); toast('Ouverture de League of Legends.'); }, ptab: (d) => { ui.ptab = d.tab; if (d.tab === 'quiz' && !ui.quiz) loadQuiz(); render(); },
  toQuiz: () => { ui.ptab = 'quiz'; ui.quizLobby = !ui.quiz?.session || Boolean(ui.quiz.session.ended); go('progression'); }, quizReload: () => loadQuiz(), quizZoom: () => { ui.quizZoom = !ui.quizZoom; render(); },
  quizStart: async (d) => { ui.quiz = await api('/api/quiz', { action: 'start', mode: d.mode }); ui.quizLobby = false; ui.quizReview = false; render(); up(); },
  quizAnswer: async (d) => { if (ui.answering) return; ui.answering = true; try { ui.quiz = await api('/api/quiz', { action: 'answer', index: Number(d.i), choice: d.choice }); ui.quizReview = true; } finally { ui.answering = false; } render(); },
  quizAt: async (d) => { ui.quizLobby = false; ui.quizReview = true; await loadQuiz(d.i); up(); }, quizRecap: () => { ui.quizReview = false; render(); up(); }, quizLobby: () => { ui.quizLobby = true; ui.quizReview = false; render(); up(); }, quizResume: () => { ui.quizLobby = false; ui.quizReview = false; loadQuiz(); },
  newsLater: () => { ui.later = true; go('accueil'); }, newsDone: async () => { await api('/api/news', {}); go('accueil'); }, newsGo: async (d) => { if (S.whatsnew) await api('/api/news', {}); if (d.to === 'quiz') { ui.ptab = 'quiz'; go('progression'); } else go(d.to); }, stab: (d) => { ui.stab = d.tab; render(); },
  startEx: async (d) => { await api('/api/exercise', { action: 'start', key: d.key }); ui.stamp += 1; ui.ptab = 'entrainement'; await enter(); toast('Exercice lancé. Le rappel s\'affichera en jeu.'); },
  stopEx: async (d) => { await api('/api/exercise', { action: 'stop', id: Number(d.id) }); ui.stamp += 1; await enter(); },
  reload: () => { ui.matches = null; ui.stamp += 1; render(); enter(); },
  spell: (d) => api('/api/spell', { key: d.key, slot: Number(d.slot) }), cosmic: (d) => api('/api/cosmic', { key: d.key }),
  focus: (d) => (S.draft ? api('/api/draft/choice', { champ: Number(d.key) }) : simulate(Number(d.key))), simulate: () => simulate(),
  resetDraft: () => { ui.manual.slots = {}; ui.manual.result = null; ui.ults = []; ultKey = ''; $('main').querySelectorAll('[data-act=slot]').forEach((i) => { i.value = ''; }); render(); },
  runes: async (d) => { const p = (S.draft || ui.manual.result).plan; await api('/api/runes', { ...p.runes[Number(d.i)], label: p.champ.name }); toast(`Page de runes enregistrée pour ${p.champ.name}.`); },
  update: (d) => api('/api/update', { action: d.do }),
  ovreset: async () => { await api('/api/overlay', { action: 'reset' }); toast('Overlay replacé en haut à gauche.'); },
  mpage: (d) => { ui.mpage = Number(d.i); render(); },
  mrunes: async (d) => { const p = (S.draft || ui.manual.result).plan; await api('/api/runes', { ...p.mains.pages[Number(d.i)], label: p.champ.name }); toast(`Page de runes enregistrée pour ${p.champ.name}.`); },
  shop: async (d) => { const p = (S.draft || ui.manual.result).plan; const x = p.mains.pages[Number(d.i)]; const bl = [['Départ', x.start], ['Bottes', x.boots], ['Objets principaux, dans l\'ordre', x.core], ['Ensuite, selon la partie', x.next]].filter(([, l]) => l.length).map(([title, l]) => ({ title, items: l.map((i) => ({ id: i.id, n: i.n || 1 })) })); await api('/api/items', { champ: p.champ.key, blocks: bl }); toast('Objets ajoutés à la boutique du jeu, dans « Riftwise ».'); },
  crawl: () => api('/api/meta/start', { target: ui.target }), crawlStop: () => api('/api/meta/stop', {}), crawlClear: () => { if (confirm('Vider toute la base de statistiques ?')) return api('/api/meta/clear', {}); return undefined; },
};
document.addEventListener('click', async (e) => {
  const link = e.target.closest('nav a'); if (link) { e.preventDefault(); go(link.getAttribute('href').split('/')[1]); return; }
  const b = e.target.closest('button[data-act],tr[data-act]'); if (!b || b.disabled) return;
  try { await ACT[b.dataset.act]?.({ ...b.dataset }); } catch (err) { toast(err.message); }
});
document.addEventListener('keydown', (e) => { // A à D, ou 1 à 4 : répondre au quiz au clavier
  if (e.ctrlKey || e.altKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.nodeName)) return; const n = 'abcd'.indexOf(e.key.toLowerCase()); const i = n >= 0 && e.key.length === 1 ? n : '1234'.indexOf(e.key);
  if (i >= 0 && e.key.length === 1) document.querySelectorAll('button.qopt')[i]?.click();
});
document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if (d.act === 'role') { if (S.draft) await api('/api/draft/choice', { role: e.target.value, champ: null }); else { ui.manual.role = e.target.value; if (ui.manual.result) simulate(); else render(); } }
  if (d.act === 'slot') { ui.manual.slots[d.k] = e.target.value; render(); }
  if (d.act === 'metric') { ui.metric = e.target.value; render(); }
  if (d.act === 'pmetric') { ui.pmetric = e.target.value; render(); }
  if (d.act === 'period') { ui.period = Number(e.target.value); enter(); }
  if (d.act === 'pchamp') { ui.pchamp = e.target.value; enter(); }
  if (d.act === 'queue') { ui.queue = e.target.value; enter(); }
  if (d.act === 'fchamp') { ui.filters.champ = e.target.value; enter(); }
  if (d.act === 'frole') { ui.filters.role = e.target.value; enter(); }
  try {
    if (d.act === 'ov') await api('/api/settings', { overlay: { [d.k]: ['opacity', 'scale'].includes(d.k) ? Number(e.target.value) : e.target.checked } });
    if (d.act === 'focus-on') await api('/api/settings', { focus: { enabled: e.target.checked } });
    if (d.act === 'lan') await api('/api/settings', { lan: e.target.checked });
  } catch (err) { toast(err.message); }
  if (d.act === 'target') ui.target = Number(e.target.value);
});
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = new FormData(e.target);
  if (e.target.id === 'pair') { location.hash = String(f.get('code')).trim().toUpperCase(); location.reload(); return; }
  try {
    await api('/api/settings', {
      platform: f.get('platform'), crawlTier: f.get('crawlTier'), lockfile: f.get('lockfile'), ...(f.get('riotKey') && { riotKey: f.get('riotKey') }),
      prenom: f.get('prenom'), coach: { warnings: f.get('c-warnings') !== null, why: f.get('c-why') !== null, personal: f.get('c-personal') !== null, level: f.get('c-level') },
      hotkeys: { overlayToggle: f.get('overlayToggle'), overlayEdit: f.get('overlayEdit'), flash: [0, 1, 2, 3, 4].map((i) => f.get(`flash${i}`)), other: [0, 1, 2, 3, 4].map((i) => f.get(`other${i}`)) },
    }); toast('Réglages enregistrés.'); render(true);
  } catch (err) { toast(err.message); }
});

stream((s) => {
  const before = S; S = s;
  if (before && (!before.status.ready && s.status.ready || !before.status.client && s.status.client || !before.profile && s.profile)) { ui.stamp += 1; ui.home = null; setTimeout(enter, 300); } // données ou client tout juste disponibles
  // Suit la partie : ouvre la bonne page au début de la sélection et de la partie, sans jamais t'arracher à une analyse.
  if (before && ['accueil', 'draft', 'live', 'nouveautes'].includes(ui.page)) { if (!before.draft && s.draft) { go('draft'); return; } if (!before.live && s.live) { go('live'); return; } }
  if (s.sync && s.sync.done - (ui.seen || 0) >= 12 && ['accueil', 'progression', 'stats', 'entrainement'].includes(ui.page)) { ui.seen = s.sync.done; ui.stamp += 1; enter(); }
  if (!s.sync) ui.seen = 0;
  // Nouveautés : au démarrage après une mise à jour, ou depuis l'accueil quand une version arrive. Jamais pendant une partie.
  const quiet = !s.viewer && !s.live && !s.draft; const waiting = ['telechargement', 'prete'].includes(s.update?.state) && s.update.news;
  if (quiet && ui.page !== 'nouveautes' && ((s.whatsnew && (!before || ui.page === 'accueil')) || (waiting && !ui.later && ui.page === 'accueil'))) { go('nouveautes'); return; }
  if (s.draft) loadUlts(s.draft.enemies);
  render(!before); if (!before) enter();
}, { synced: () => { ui.stamp += 1; if (!ui.quiz?.session || ui.quiz.view?.missing || ui.quizLobby) loadQuiz(); if (['accueil', 'progression', 'stats', 'matchs', 'entrainement'].includes(ui.page) && !ui.open) enter(); }, recorded: () => { ui.stamp += 1; toast('Partie terminée. Son analyse est dans « Après-match ».'); if (['matchs', 'accueil'].includes(ui.page) && !ui.open) enter(); }, refused: () => { ui.refused = true; S = null; render(); }, offline: () => toast('Connexion perdue avec l\'application. Relance-la si le message persiste.') });
render();
