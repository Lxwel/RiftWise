import { round1, sum } from '../util.js';
import { dist } from './context.js';

/**
 * Style de jeu. Chaque trait compare ta façon de jouer à celle de tes adversaires directs, dans les mêmes parties,
 * au même poste et à un niveau proche. Pas de moyenne « de ton rang » inventée. Sous dix parties, aucun trait n'est affiché.
 */
export const NEED = 10;

/** Mesures de style d'une partie, gardées en base. */
export function styleMetrics(c, fights, axes, goldIsEstimate) {
  const { me, opp, kills, M } = c; const act = (id, a, b) => kills.filter((k) => k.t >= a && k.t < b && (k.killer === id || k.victim === id || k.assists.includes(id))).length;
  const deaths = (a, b, id = me.id) => kills.filter((k) => k.victim === id && k.t >= a && k.t < b).length; const late = Math.max(0, (M.duration - 1500) / 60);
  const close = (id) => {
    if (!c.has.positions) return null; const team = c.byId[id].team; const F = M.frames.filter((f) => f.t >= 840 && c.aliveAt(id, f.t) && f.p[id]?.x !== undefined); if (F.length < 5) return null;
    return Math.round((F.filter((f) => M.parts.some((p) => p.team === team && p.id !== id && c.aliveAt(p.id, f.t) && dist(f.p[p.id], f.p[id]) < 3000)).length / F.length) * 100);
  };
  const kp = axes.find((x) => x.key === 'kp'); const mine = fights.filter((f) => f.mineIn);
  return { sAct: act(me.id, 0, 840), sActOpp: opp ? act(opp.id, 0, 840) : null, sGold14: opp && !goldIsEstimate && M.duration >= 900 ? Math.round((c.at(840, me.id, 'gold') || 0) - (c.at(840, opp.id, 'gold') || 0)) : null,
    sDeadLate: late >= 3 ? deaths(1500, 1e9) : null, sDeadLateOpp: late >= 3 && opp ? deaths(1500, 1e9, opp.id) : null, sFightsOpp: fights.filter((f) => f.oppIn).length, sBadOpp: fights.filter((f) => f.oppBad).length, sLateMin: late >= 3 ? round1(late) : null, sFights: mine.length, sBad: mine.filter((f) => f.outnumbered || f.first).length, sKpOpp: kp?.opp ?? null,
    sNear: close(me.id), sNearOpp: opp ? close(opp.id) : null, sCsOpp: opp ? round1(opp.cs / (M.duration / 60)) : null };
}

const pct = (v) => `${Math.round(v)}\u00a0%`; const f1 = (v) => String(round1(v)).replace('.', ',');

/** @param games analyses, de la plus récente à la plus ancienne ; @param role limite au poste s'il compte assez de parties */
export function playStyle(games, role = null) {
  const usable = games.filter((g) => g.metrics?.sAct !== undefined).slice(0, 50); const same = role ? usable.filter((g) => g.me?.role === role) : []; const l = same.length >= NEED ? same : usable;
  if (l.length < NEED) return { games: l.length, need: NEED, traits: [] };
  const pick = (...k) => l.filter((g) => k.every((x) => g.metrics[x] !== null && g.metrics[x] !== undefined)); const avg = (s, k) => sum(s, (g) => g.metrics[k]) / s.length; const traits = [];
  /** `v` : position entre -1 et 1. En dessous de 0,34, le trait est « équilibré » et n'influence aucun conseil. */
  const add = (key, label, sides, v, text, n) => { const x = Math.max(-1, Math.min(1, v)); traits.push({ key, label, sides, value: Math.round(x * 100) / 100, side: Math.abs(x) < 0.34 ? 0 : Math.sign(x), text, games: n }); };

  let s = pick('sAct', 'sActOpp');
  if (s.length >= NEED) { const a = avg(s, 'sAct'); const b = avg(s, 'sActOpp'); add('initiative', 'Début de partie', ['Patient', 'Agressif'], b ? (a / b - 1) / 0.45 : 0, `${f1(a)} kills, assists et morts avant 14:00, contre ${f1(b)} pour tes adversaires directs.`, s.length); }
  s = pick('sGold14');
  if (s.length >= NEED) { const a = avg(s, 'sGold14'); add('early', 'Avance à 14:00', ['En retard', 'En avance'], a / 700, `${a >= 0 ? '+' : '−'}${Math.abs(Math.round(a / 10) * 10)} or en moyenne face à ton adversaire direct.`, s.length); }
  s = pick('sDeadLate', 'sDeadLateOpp', 'sLateMin');
  if (s.length >= NEED) {
    const late = (sum(s, (g) => g.metrics.sDeadLate) / sum(s, (g) => g.metrics.sLateMin)) * 10; const them = (sum(s, (g) => g.metrics.sDeadLateOpp) / sum(s, (g) => g.metrics.sLateMin)) * 10;
    const w = (x) => (x.length >= 5 ? (x.filter((g) => g.win).length / x.length) * 100 : null); const long = w(l.filter((g) => g.duration >= 1500)); const short = w(l.filter((g) => g.duration < 1500));
    add('late', 'Après 25:00', ['Tu meurs plus', 'Tu tiens mieux'], them || late ? (them - late) / Math.max(1, (them + late) / 2) / 0.5 : 0, `${f1(late)} morts pour 10 min après 25:00, contre ${f1(them)} pour tes adversaires directs.${long !== null && short !== null ? ` Tu gagnes ${pct(long)} des parties longues et ${pct(short)} des courtes.` : ''}`, s.length);
  }
  s = pick('sFights', 'sFightsOpp', 'kp', 'sKpOpp'); const total = sum(s, (g) => g.metrics.sFights); const totalOpp = sum(s, (g) => g.metrics.sFightsOpp);
  if (s.length >= NEED && total >= 15 && totalOpp >= 15) { const bad = sum(s, (g) => g.metrics.sBad) / total; const badOpp = sum(s, (g) => g.metrics.sBadOpp) / totalOpp; const d = avg(s, 'kp') - avg(s, 'sKpOpp'); add('fights', 'Choix des combats', ['Tu y vas trop vite', 'Tu choisis bien'], (badOpp - bad) / 0.18, `${pct(bad * 100)} de tes ${total} combats groupés sont perdus en infériorité ou commencent par ta mort, contre ${pct(badOpp * 100)} pour tes adversaires directs. ${Math.abs(d) < 1 ? 'Participation aux kills identique.' : `Participation aux kills : ${d > 0 ? '+' : '−'}${Math.round(Math.abs(d))} point${Math.abs(d) >= 1.5 ? 's' : ''}.`}`, s.length); }
  s = pick('sNear', 'sNearOpp');
  if (s.length >= NEED) { const a = avg(s, 'sNear'); const b = avg(s, 'sNearOpp'); add('group', 'Distance avec ton équipe', ['Souvent seul', 'Près des autres'], (a - b) / 18, `Après 14:00, un allié est près de toi ${pct(a)} du temps, contre ${pct(b)} pour tes adversaires directs.`, s.length); }
  s = pick('cs', 'sCsOpp').filter((g) => g.me.role !== 'utility');
  if (s.length >= NEED) { const a = avg(s, 'cs'); const b = avg(s, 'sCsOpp'); add('farm', 'Farm', ['Tu laisses de l\'or', 'Tu farmes bien'], (a - b) / 1.2, `${f1(a)} sbires par minute, contre ${f1(b)} pour tes adversaires directs.`, s.length); }
  const strong = [...traits].filter((t) => t.side).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return { games: l.length, need: NEED, role: l === same ? role : null, traits, title: title(strong), adapt: advice(strong, role) };
}

const WORD = { initiative: { 1: 'agressif tôt', '-1': 'patient en début de partie' }, early: { 1: 'souvent devant à 14:00', '-1': 'souvent derrière à 14:00' }, late: { 1: 'solide en fin de partie', '-1': 'moins solide après 25:00' }, fights: { 1: 'sélectif dans tes combats', '-1': 'trop attiré par les combats' }, group: { 1: 'proche de ton équipe', '-1': 'souvent loin de tes alliés' }, farm: { 1: 'régulier au farm', '-1': 'en retrait au farm' } };
const title = (l) => (l.length ? `Tu es ${l.slice(0, 3).map((t) => WORD[t.key][t.side]).join(', ').replace(/, ([^,]*)$/, ' et $1')}.` : 'Ton jeu est équilibré : aucun trait ne se détache nettement de tes adversaires directs.');

/** Conseils propres à ton profil. `at` : étape du plan concernée (secondes). */
const ADVICE = {
  initiative: { 1: { at: 300, text: 'Tu joues agressif tôt : garde ce rythme, mais après chaque action, prends une tour ou un camp avant la suivante.' }, '-1': { at: 300, text: 'Tu attends plus que tes adversaires : fixe-toi une action avant 8:00, même petite.' } },
  early: { 1: { at: 1000, text: 'Tu sors souvent devant : c\'est à ce moment qu\'il faut forcer une tour, avant que ton avance fonde.' }, '-1': { at: 300, text: 'Tu sors souvent derrière : cherche l\'égalité à 14:00, pas l\'exploit.' } },
  late: { 1: { at: 1600, text: 'Tu tiens bien les parties longues : inutile de forcer un combat douteux.' }, '-1': { at: 1600, text: 'Tu meurs plus après 25:00 : ne dépasse plus la rivière sans un allié à l\'écran.' } },
  fights: { '-1': { at: 1000, text: 'Tu engages souvent trop vite : compte les alliés à l\'écran avant d\'entrer. À égalité, tu attends une seconde de plus.' } },
  group: { '-1': { at: 1000, text: 'Tu joues souvent loin des autres : rejoins un allié avant chaque objectif, même un seul.' } },
  farm: { '-1': { at: 1000, text: 'Tu laisses de l\'or : une vague ou deux camps entre chaque déplacement.' } },
};
const advice = (l) => l.map((t) => ADVICE[t.key]?.[t.side] && { key: t.key, ...ADVICE[t.key][t.side] }).filter(Boolean).slice(0, 3);

/** Ajoute au plan de partie une ligne « Pour toi » par étape au plus. Le plan reste établi avant la partie. */
export function personalize(plan, style) {
  if (!plan || !style?.adapt?.length) return plan;
  const phases = plan.phases.map((p) => ({ ...p }));
  for (const a of style.adapt) { const p = phases.find((x) => a.at >= x.from && (x.to === null || a.at < x.to)); if (p && !p.you) p.you = a.text; }
  return { ...plan, phases };
}
