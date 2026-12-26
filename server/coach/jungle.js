import { depth, dist } from './context.js';
import { mmss, sum } from '../util.js';

/**
 * Jungle : parcours, ganks, objectifs, duel de junglers.
 *
 * Riot donne UNE position et un compteur de sbires de jungle par minute, plus l'heure exacte des kills et des objectifs.
 * Le parcours est donc jugé minute par minute, pas à la seconde. Aucune donnée ne dit si un camp précis était debout,
 * ni si un gank a forcé un Saut éclair : ces points sont annoncés comme inconnus, jamais estimés.
 */
const CAMP = 4; // un camp vaut 4 sbires au compteur
const END = 900; // la jungle se compare surtout avant 15 min
const LANE_FR = { top: 'en haut', middle: 'au milieu', bottom: 'en bas' };

/** Maximum théorique de camps dans SA jungle avant `t` : chaque camp repris environ 25 s après son retour. */
export const maxCamps = (t) => 4 * (1 + Math.max(0, Math.floor((t - 60) / 160))) + 2 * (1 + Math.max(0, Math.floor((t - 60) / 325)));

const onLane = (p) => { const d = p.y - p.x; if (Math.abs(d) < 1300) return 'middle'; if (d > 0 && (p.x < 2700 || p.y > 12100)) return 'top'; if (d < 0 && (p.y < 2700 || p.x > 12100)) return 'bottom'; return null; };
const LANE_OF = { top: 'top', middle: 'middle', bottom: 'bottom', utility: 'bottom' };
const inBase = (p) => (p.x + p.y < 5200) || (p.x + p.y > 24400);

export function analyzeJungle(c, objectives) {
  const { me, opp, M, kills } = c; if (me.role !== 'jungle' || !c.has.positions || M.frames.length < 8) return null;
  const jcs = (id, t) => c.at(Math.min(t, M.duration), id, 'jcs'); if (jcs(me.id, 300) === undefined) return null;
  const inv = (k, id) => k.killer === id || k.assists.includes(id);
  const epics = objectives.list;

  // ---------- A. Parcours, minute par minute ----------
  const read = (id) => {
    const team = c.byId[id].team; const out = []; let side = null; let since = null; const turns = [];
    const F = M.frames.filter((f) => f.t >= 55 && f.t <= Math.min(1500, M.duration));
    for (let i = 1; i < F.length; i++) {
      const [a, b] = [F[i - 1], F[i]]; if (b.t - a.t < 40 || !a.p[id] || !b.p[id]) continue; const p = b.p[id];
      const gain = p.jcs - a.p[id].jcs; const dead = sum(c.deathsOf[id], (d) => Math.max(0, Math.min(d.to, b.t) - Math.max(d.from, a.t)));
      const kp = kills.some((k) => k.t > a.t && k.t <= b.t && inv(k, id)); const obj = M.events.some((e) => ['dragon', 'baron', 'herald', 'grub'].includes(e.type) && e.t > a.t && e.t <= b.t && (e.killer === id || e.assists.includes(id)));
      const shop = id === me.id && c.shops.some((s) => s.t > a.t && s.t <= b.t);
      const kind = kp ? 'kill' : obj ? 'objective' : gain >= CAMP ? 'farm' : dead >= 25 ? 'dead' : shop || inBase(p) ? 'base' : onLane(p) ? 'lane' : 'empty';
      out.push({ t: b.t, kind, gain, deep: depth(p, team) });
      const s = p.y - p.x > 1500 ? 'top' : p.x - p.y > 1500 ? 'bottom' : null;
      if (s && !inBase(p)) { if (side && s !== side) { turns.push(b.t - since); since = b.t; } if (!side) since = b.t; side = s; }
    }
    return { out, turns };
  };
  const mine = read(me.id); const m = mine.out; if (m.length < 6) return null;
  const n = (k) => m.filter((x) => x.kind === k).length; const share = (...k) => sum(k, n) / m.length;
  // Plus longue suite de minutes sans rien gagner.
  let dry = null; let run = [];
  for (const x of [...m, { kind: 'farm' }]) { if (['empty', 'lane'].includes(x.kind)) { run.push(x); continue; } if (run.length >= 2 && (!dry || run.length > dry.minutes)) dry = { minutes: run.length, from: run[0].t - 60 }; run = []; }
  const cut = Math.min(END, M.duration); const camps = (id) => Math.round((jcs(id, cut) || 0) / CAMP);
  // Camps pris dans la jungle adverse : fournis par le client, sinon inconnus.
  const stolen = opp && [me, opp].some((p) => p.enemyJungle > 0) ? { me: Math.round(me.enemyJungle / CAMP), opp: Math.round(opp.enemyJungle / CAMP) } : null;
  const path = { minutes: m.length, farm: share('farm'), action: share('kill', 'objective'), empty: share('empty', 'lane'), base: share('base'), dead: share('dead'), dry, camps: camps(me.id), oppCamps: opp && camps(opp.id), max: maxCamps(cut), until: cut, turn: mine.turns.length >= 2 ? Math.round(sum(mine.turns, (x) => x) / mine.turns.length) : null, stolen };

  // ---------- B. Ganks ----------
  const visits = []; const foes = c.foes.filter((p) => p.role !== 'jungle'); const add = (v) => { const last = visits.at(-1); if (last && last.lane === v.lane && v.t - last.t <= 75) { last.end = v.t; if (v.hit) last.hit = true; return; } visits.push({ ...v, end: v.t }); };
  const raw = [];
  for (const f of M.frames.filter((x) => x.t >= 110 && x.t <= Math.min(840, M.duration))) {
    const p = f.p[me.id]; const l = p?.x === undefined ? null : onLane(p); if (!l || inBase(p) || !c.aliveAt(me.id, f.t)) continue;
    if (foes.some((x) => LANE_OF[x.role] === l && c.aliveAt(x.id, f.t) && dist(f.p[x.id], p) < 2600)) raw.push({ t: f.t, lane: l, hit: false });
  }
  for (const k of kills.filter((x) => x.t <= 840 && c.mine(x) && inv(x, me.id) && c.byId[x.victim]?.role !== 'jungle')) raw.push({ t: k.t, lane: LANE_OF[c.byId[k.victim]?.role] || (k.x !== undefined && onLane(k)) || 'middle', hit: true });
  raw.sort((a, b) => a.t - b.t).forEach(add);
  // Écart d'or de la voie à un instant donné, sans compter les junglers.
  const laneGold = (lane, t) => { const g = (l) => sum(l.filter((p) => LANE_OF[p.role] === lane), (p) => c.at(t, p.id, 'gold') || 0); return M.goldIsEstimate ? null : Math.round(g(c.allies) - g(c.foes)); };
  const pace = (jcs(me.id, 840) || 0) / 13; // sbires de jungle par minute, sur la même période
  for (const v of visits) {
    const death = c.deathsOf[me.id].some((d) => d.from >= v.t - 45 && d.from <= v.end + 45);
    v.result = v.hit ? 'réussi' : death ? 'mort' : 'sans résultat';
    const got = (jcs(me.id, v.end + 60) || 0) - (jcs(me.id, Math.max(60, v.t - 60)) || 0); v.missed = Math.max(0, Math.round((pace * ((v.end - v.t + 120) / 60) - got) / CAMP));
    v.gold = laneGold(v.lane, Math.max(0, v.t - 15));
    v.text = `${LANE_FR[v.lane].replace(/^./, (x) => x.toUpperCase())} : ${{ réussi: 'un kill ou un assist', mort: 'tu y meurs', 'sans résultat': 'aucun kill autour' }[v.result]}${v.missed ? `, environ ${v.missed} camp${v.missed > 1 ? 's' : ''} de moins que ton rythme` : ', sans retard sur tes camps'}.${v.gold !== null && Math.abs(v.gold) >= 800 ? ` La voie avait ${Math.abs(Math.round(v.gold / 100) * 100)} or ${v.gold > 0 ? 'd\'avance' : 'de retard'}.` : ''}`;
  }
  const hits = visits.filter((v) => v.hit).length; const ganks = { list: visits.map(({ t, lane, result, missed, text }) => ({ t, lane, result, missed, text })), total: visits.length, hits, deaths: visits.filter((v) => v.result === 'mort').length, missed: sum(visits.filter((v) => !v.hit), (v) => v.missed), rate: visits.length ? hits / visits.length : null };

  // Temps passé à sauver une voie déjà perdue, pendant qu'une autre pouvait porter la partie.
  let sink = null;
  if (!M.goldIsEstimate && M.duration >= 900) for (const lane of ['top', 'middle', 'bottom']) {
    const l = visits.filter((v) => v.lane === lane && v.gold <= -800); if (l.length < 2 || (sink && l.length <= sink.visits)) continue;
    const other = ['top', 'middle', 'bottom'].filter((x) => x !== lane).map((x) => ({ lane: x, gold: laneGold(x, l[0].t), visits: visits.filter((v) => v.lane === x && v.t >= l[0].t).length })).sort((a, b) => b.gold - a.gold)[0];
    sink = { lane, visits: l.length, hits: l.filter((v) => v.hit).length, gold: l[0].gold, end: laneGold(lane, 840), other };
  }

  // ---------- C. Objectifs et invasions ----------
  const count = (types) => { const l = epics.filter((o) => types.includes(o.type)); return { ours: sum(l.filter((o) => o.ours), (o) => (o.type === 'grub' ? 1 : o.n)), total: sum(l, (o) => (o.type === 'grub' ? 1 : o.n)), there: l.filter((o) => o.present).length, seen: l.length }; };
  const control = { dragon: count(['dragon']), herald: count(['herald', 'grub']), baron: count(['baron']) };
  const deep = (id, list) => { const l = list.filter((x) => x.t >= 120 && x.t <= 1500 && x.kind !== 'dead'); return l.length ? l.filter((x) => x.deep > 0.54).length / l.length : null; };
  const raids = kills.filter((k) => opp && k.victim === opp.id && inv(k, me.id) && k.x !== undefined && depth(k, me.team) > 0.52 && !onLane(k)).length;
  const lostIn = kills.filter((k) => k.victim === me.id && k.x !== undefined && depth(k, me.team) > 0.54 && !onLane(k) && k.t < 1500).length;

  // ---------- D. Face au jungler adverse ----------
  let duel = null;
  if (opp) {
    const o = read(opp.id).out; const kp = (id) => kills.filter((k) => k.t <= cut && inv(k, id)).length; const ob = (id) => M.events.filter((e) => ['dragon', 'baron', 'herald', 'grub'].includes(e.type) && (e.killer === id || e.assists.includes(id))).length;
    const v = (id, k) => Math.round(c.at(cut, id, k) || 0); const row = (key, label, a, b, unit = '') => ({ key, label, me: a, opp: b, unit });
    duel = [row('camps', 'Camps pris', path.camps, path.oppCamps), row('level', 'Niveau', Math.floor(c.at(cut, me.id, 'level')), Math.floor(c.at(cut, opp.id, 'level'))), row('gold', 'Or', v(me.id, 'gold'), v(opp.id, 'gold')), row('kp', 'Kills et assists', kp(me.id), kp(opp.id)), row('obj', 'Objectifs, partie entière', ob(me.id), ob(opp.id)),
      row('press', 'Temps passé côté adverse', Math.round((deep(me.id, m) || 0) * 100), Math.round((deep(opp.id, o) || 0) * 100), ' %')];
  }

  // Trois remarques au plus, seulement quand l'écart est net.
  const notes = []; const say = (w, text, doIt) => notes.push({ w, text, do: doIt });
  if (path.empty >= 0.25) say(path.empty * 3, `${Math.round(path.empty * 100)} % de tes minutes ne rapportent ni camp, ni kill, ni objectif${dry ? `, dont ${dry.minutes} de suite vers ${mmss(Math.max(60, dry.from))}` : ''}.`, 'Choisis ton prochain camp avant de quitter le précédent. Une voie sans ouverture : tu repars aussitôt.');
  if (opp && path.oppCamps - path.camps >= 4) say(0.6 + (path.oppCamps - path.camps) / 8, `${path.oppCamps - path.camps} camps de moins que ${opp.champ.name} à ${mmss(cut)}.`, 'Un tour complet entre deux ganks : c\'est l\'or le plus sûr de ton poste.');
  if (ganks.total >= 4 && ganks.rate < 0.34) say(1.1, `${ganks.hits} gank${ganks.hits > 1 ? 's' : ''} réussi${ganks.hits > 1 ? 's' : ''} sur ${ganks.total} passages en voie, pour environ ${ganks.missed} camps abandonnés.`, 'N\'entre que si la vague est de ton côté ou si l\'adversaire n\'a plus de quoi fuir.');
  if (ganks.total <= 1 && path.camps < (path.oppCamps || 0)) say(0.9, `Presque aucun passage en voie avant 14:00, et moins de camps que ${opp.champ.name}.`, 'Sans gank, tu dois au moins gagner au farm. Sinon, passe par la voie prévue au plan entre deux tours.');
  if (sink && sink.end <= -800 && sink.other.gold >= -200 && sink.other.visits < sink.visits) say(1.3, `${sink.visits} passages ${LANE_FR[sink.lane]}, une voie déjà à ${Math.abs(Math.round(sink.gold / 100) * 100)} or de retard, pour ${sink.hits} kill${sink.hits > 1 ? 's' : ''}. ${LANE_FR[sink.other.lane].replace(/^./, (x) => x.toUpperCase())}, l'écart était de ${sink.other.gold >= 0 ? '+' : '−'}${Math.abs(Math.round(sink.other.gold / 100) * 100)} et tu y es passé ${sink.other.visits ? `${sink.other.visits} fois` : 'zéro fois'}.`, 'Une voie à deux morts de retard : une seule tentative, puis tu joues celle qui peut encore gagner.');
  const missedObj = epics.filter((o) => !o.ours && !o.present && o.key === 'absent').length; if (missedObj >= 2) say(1.2, `${missedObj} objectifs perdus alors que tu étais en vie et loin.`, 'À une minute de l\'apparition, tes camps se prennent du côté de l\'objectif.');
  if (lostIn >= 2) say(1, `${lostIn} morts dans la jungle adverse avant 25:00.`, 'Entre seulement quand leur jungler vient d\'être vu ailleurs, prends un camp et ressors.');
  return { path, ganks, sink, control, raids, lostIn, deep: deep(me.id, m), duel, notes: notes.sort((a, b) => b.w - a.w).slice(0, 3).map(({ text, do: d }) => ({ text, do: d })) };
}

/** Mesures gardées en base, pour suivre l'évolution de partie en partie. */
export const jungleMetrics = (j) => (j ? {
  jEmpty: Math.round(j.path.empty * 100), jFarm: Math.round(j.path.farm * 100), jCamps: j.path.camps, jCampDiff: j.path.oppCamps === null ? null : j.path.camps - j.path.oppCamps, jGanks: j.ganks.total, jHits: j.ganks.hits, jMissed: j.ganks.missed, jTurn: j.path.turn,
  jObj: j.control.dragon.total + j.control.herald.total + j.control.baron.total ? Math.round(((j.control.dragon.there + j.control.herald.there + j.control.baron.there) / (j.control.dragon.seen + j.control.herald.seen + j.control.baron.seen)) * 100) : null, jPress: j.deep === null ? null : Math.round(j.deep * 100),
} : {});

/** Vue sur plusieurs parties de jungle, avec la période précédente si elle compte assez de parties. */
export function jungleTrend(games, period) {
  const all = games.filter((g) => g.me?.role === 'jungle' && g.metrics?.jCamps !== undefined); if (all.length < 3) return { games: all.length, need: 3 };
  const now = all.slice(0, period); const prev = all.slice(period, period * 2);
  const mean = (l, k) => { const v = l.map((g) => g.metrics[k]).filter((x) => x !== null && x !== undefined); return v.length ? Math.round((sum(v, (x) => x) / v.length) * 10) / 10 : null; };
  const rate = (l) => { const t = sum(l, (g) => g.metrics.jGanks || 0); return t >= 8 ? Math.round((sum(l, (g) => g.metrics.jHits || 0) / t) * 100) : null; };
  const M = [['jFarm', 'Minutes avec au moins un camp', ' %', 'high'], ['jEmpty', 'Minutes sans rien gagner', ' %', 'low'], ['jCamps', 'Camps à 15 min', '', 'high'], ['jCampDiff', 'Écart de camps avec leur jungler', '', 'high'], ['rate', 'Passages en voie qui donnent un kill', ' %', 'high'], ['jMissed', 'Camps abandonnés sur des ganks ratés', '', 'low'], ['jObj', 'Présence aux objectifs', ' %', 'high'], ['jPress', 'Temps passé côté adverse', ' %', null]];
  const val = (l, k) => (k === 'rate' ? rate(l) : mean(l, k));
  const by = Object.values(Object.groupBy(now, (g) => g.me.champ.key)).filter((l) => l.length >= 2).map((l) => ({ champ: l[0].me.champ, games: l.length, wins: l.filter((g) => g.win).length, camps: mean(l, 'jCamps'), empty: mean(l, 'jEmpty'), rate: rate(l) })).sort((a, b) => b.games - a.games).slice(0, 6);
  const control = ['dragon', 'herald', 'baron'].map((k) => { const l = now.map((g) => g.coach?.jungle?.control?.[k]).filter(Boolean); return { key: k, ours: sum(l, (x) => x.ours), total: sum(l, (x) => x.total), there: sum(l, (x) => x.there), seen: sum(l, (x) => x.seen) }; });
  return { games: now.length, prevGames: prev.length, metrics: M.map(([key, label, unit, better]) => ({ key, label, unit, better, now: val(now, key), prev: prev.length >= 5 ? val(prev, key) : null })), champs: by, control };
}
