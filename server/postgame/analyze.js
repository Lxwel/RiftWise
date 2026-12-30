import { objectiveState, DRAKES } from '../engine/objectives.js';
import { teamGold, laneOf } from './normalize.js';
import { respawnTime } from './time.js';
import { coachReport } from '../coach/report.js';
import { gamePlan } from '../engine/gameplan.js';
import { readClear } from '../engine/pathing.js';
import { clamp, kGold, round1, signed, sum } from '../util.js';

export { respawnTime };
export const ROLE_FR = { top: 'haut', jungle: 'jungle', middle: 'milieu', bottom: 'bas', utility: 'support' };
const OBJ = {
  dragon: { name: 'Dragon', weight: 900 }, baron: { name: 'Baron Nashor', weight: 2200 }, herald: { name: 'Héraut', weight: 700 },
  grub: { name: 'Larves', weight: 250 }, tower: { name: 'Tour', weight: 650 }, inhib: { name: 'Inhibiteur', weight: 900 }, plate: { name: 'Plaque de tour', weight: 150 },
};
const EPIC = ['dragon', 'baron', 'herald', 'grub'];
const fr = (v) => String(round1(v)).replace('.', ',');
const dist = (a, b) => (a?.x === undefined || b?.x === undefined ? null : Math.hypot(a.x - b.x, a.y - b.y));

export function analyze(M, dd, { level = { key: 'bas', label: 'Fer à Or', from: '' } } = {}) {
  const me = M.parts.find((p) => p.id === M.me);
  const base = {
    id: M.id, source: M.source, date: M.date, duration: M.duration, queue: M.queue, mode: M.mode, patch: M.patch, win: M.win,
    me: me && pub(me), parts: M.parts.map(pub), goldIsEstimate: M.goldIsEstimate, hasPositions: M.hasPositions,
  };
  if (!me) return { ...base, unsupported: 'Ton compte ne figure pas dans cette partie.' };
  if (M.map !== 11) return { ...base, unsupported: 'L\'analyse détaillée concerne la Faille de l\'invocateur (5 contre 5).' };
  if (M.frames.length < 4) return { ...base, unsupported: 'La chronologie de cette partie n\'est pas disponible.' };

  const allies = M.parts.filter((p) => p.team === me.team); const foes = M.parts.filter((p) => p.team !== me.team);
  const foeTeam = 300 - me.team;
  const opp = foes.find((p) => p.role && p.role === me.role) || null;
  const byId = Object.fromEntries(M.parts.map((p) => [p.id, p]));
  const name = (id) => byId[id]?.champ.name || 'un sbire ou une tour';

  const frameAt = (t) => { let f = M.frames[0]; for (const x of M.frames) { if (x.t > t) break; f = x; } return f; };
  const nextFrame = (t) => M.frames.find((x) => x.t > t) || M.frames.at(-1);
  const lerp = (t, id, k) => {
    const a = frameAt(t); const b = nextFrame(t); const va = a.p[id]?.[k]; const vb = b.p[id]?.[k];
    if (va === undefined || vb === undefined) return va ?? vb;
    return b.t === a.t ? va : va + (vb - va) * clamp((t - a.t) / (b.t - a.t), 0, 1);
  };
  const pos = (id, t) => (M.hasPositions ? { x: lerp(t, id, 'x'), y: lerp(t, id, 'y') } : null);
  const teamDiff = (t) => { const f = frameAt(t); const g = nextFrame(t); const d = (fr) => teamGold(fr, M.parts, me.team) - teamGold(fr, M.parts, foeTeam); const r = g.t === f.t ? 0 : clamp((t - f.t) / (g.t - f.t), 0, 1); return d(f) + (d(g) - d(f)) * r; };

  const kills = M.events.filter((e) => e.type === 'kill');
  const deathsOf = Object.fromEntries(M.parts.map((p) => [p.id, kills.filter((k) => k.victim === p.id).map((k) => ({ from: k.t, to: k.t + respawnTime(lerp(k.t, p.id, 'level'), k.t) }))]));
  const aliveAt = (id, t) => !deathsOf[id].some((d) => t >= d.from && t < d.to);
  const alive = (list, t) => list.filter((p) => aliveAt(p.id, t)).length;
  const mine = (e) => e.team === me.team;

  // ---------- Courbes ----------
  const step = M.frames.length > 90 ? Math.ceil(M.frames.length / 90) : 1;
  const sampled = M.frames.filter((_, i) => i % step === 0 || i === M.frames.length - 1);
  const series = {
    team: sampled.map((f) => [f.t, Math.round(teamGold(f, M.parts, me.team) - teamGold(f, M.parts, foeTeam))]),
    lane: opp ? sampled.map((f) => [f.t, Math.round((f.p[me.id]?.gold || 0) - (f.p[opp.id]?.gold || 0))]) : [],
  };

  // ---------- Fenêtres d'avantage numérique ----------
  const windows = [];
  for (const k of kills.filter(mine)) {
    const t = k.t + 1;
    const up = alive(allies, t); const down = alive(foes, t);
    if (up - down < 2) continue;
    const backs = foes.flatMap((f) => deathsOf[f.id]).filter((d) => t >= d.from && t < d.to).map((d) => d.to).sort((a, b) => a - b);
    const needed = up - 1 - down; // la fenêtre se ferme quand l'écart retombe à 1
    const until = backs[Math.max(0, needed - 1)] || t;
    if (until - t < 12) continue;
    const last = windows.at(-1);
    if (last && t - last.t < 60) { last.until = Math.max(last.until, until); last.up = up; last.down = Math.min(last.down, down); continue; }
    windows.push({ t, until, up, down });
  }
  for (const w of windows) {
    w.gains = M.events.filter((e) => mine(e) && OBJ[e.type] && e.t > w.t - 1 && e.t <= w.until + 25).map((e) => OBJ[e.type].name);
    w.gains = [...new Set(w.gains)];
    w.meAlive = aliveAt(me.id, w.t);
    const open = objectiveState(M.events, w.t, M.mode).filter((o) => o.state === 'up' || (o.state === 'soon' && o.in < 15)).map((o) => o.name);
    w.open = open;
    w.verdict = w.gains.length ? `Bien converti : ${w.gains.join(', ')}.`
      : open.length ? `Rien n'a été pris alors que ${open.join(' et ')} ${open.length > 1 ? 'étaient disponibles' : 'était disponible'}. C'était le moment de forcer.`
        : 'Aucun gain. Sans objectif disponible, il fallait pousser une vague vers une tour ou envahir la jungle.';
  }

  // ---------- Bascule de l'or ----------
  const swings = [];
  const win = 120;
  for (let t = 180; t <= M.duration - 30; t += 30) {
    const delta = teamDiff(Math.min(t + win, M.duration)) - teamDiff(t);
    if (Math.abs(delta) >= (M.goldIsEstimate ? 2200 : 1700)) swings.push({ t, delta });
  }
  const moments = [];
  for (const s of swings.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))) {
    if (moments.length >= 5 || moments.some((m) => Math.abs(m.t - s.t) < 180)) continue;
    const ev = M.events.filter((e) => e.t >= s.t && e.t <= s.t + win && (e.type === 'kill' || OBJ[e.type]));
    const count = (ours) => {
      const l = ev.filter((e) => mine(e) === ours); const n = (type) => l.filter((e) => e.type === type).length; const bits = [];
      if (n('kill')) bits.push(`${n('kill')} élimination${n('kill') > 1 ? 's' : ''}`);
      for (const [k, o] of Object.entries(OBJ)) if (n(k)) bits.push(n(k) > 1 && !o.name.endsWith('s') ? `${n(k)} ${o.name.toLowerCase().replace(/^(tour|plaque)/, '$1s')}` : o.name);
      return bits.join(', ');
    };
    moments.push({ t: s.t, until: s.t + win, delta: Math.round(s.delta), ours: count(true), theirs: count(false), before: Math.round(teamDiff(s.t)), after: Math.round(teamDiff(Math.min(s.t + win, M.duration))) });
  }
  moments.sort((a, b) => a.t - b.t);

  // ---------- Tempo ----------
  const phases = [['Phase de voies', 0, 840], ['Milieu de partie', 840, 1500], ['Fin de partie', 1500, Infinity]].filter(([, a]) => a < M.duration - 60).map(([label, a, b]) => {
    const to = Math.min(b, M.duration); const start = teamDiff(a); const end = teamDiff(to);
    const lost = windows.filter((w) => w.t >= a && w.t < to && !w.gains.length).length;
    const myDeaths = kills.filter((k) => k.victim === me.id && k.t >= a && k.t < to).length;
    const verdict = start > 1500 && end < start - 1500 ? `Votre avance a fondu. Avec ${signed(start)} au départ, il fallait jouer vite les objectifs et refuser les combats inutiles.`
      : start > 1500 ? 'Votre avance a tenu ou grandi : le rythme agressif était le bon.'
        : start < -1500 && end > start + 1500 ? 'Vous avez réduit l\'écart en jouant patiemment : à refaire.'
          : start < -1500 ? 'Derrière au départ : il fallait temporiser, défendre groupés et n\'accepter que les combats en surnombre.'
            : end > 1500 ? 'Phase équilibrée que vous avez fait basculer.' : end < -1500 ? 'Phase équilibrée au départ, perdue en route.' : 'Phase équilibrée du début à la fin.';
    return { label, from: a, to, start: Math.round(start), end: Math.round(end), deaths: myDeaths, missed: lost, verdict };
  });

  // ---------- Voies et ganks ----------
  const junglers = { us: allies.find((p) => p.role === 'jungle'), them: foes.find((p) => p.role === 'jungle') };
  const inv = (k, p) => p && (k.killer === p.id || k.assists.includes(p.id));
  const early = kills.filter((k) => k.t < 840);
  const zone = { top: 'top', topRiver: 'top', middle: 'middle', bottom: 'bottom', botRiver: 'bottom' };
  const laneOfKill = (k) => { const r = byId[k.victim]?.role; return r && r !== 'jungle' ? (r === 'utility' ? 'bottom' : r) : zone[laneOf(k)] || null; };
  const lanes = ['top', 'middle', 'bottom'].map((lane) => {
    const roles = lane === 'bottom' ? ['bottom', 'utility'] : [lane];
    const a = allies.filter((p) => roles.includes(p.role)); const f = foes.filter((p) => roles.includes(p.role));
    const at = Math.min(600, M.duration); const g = (l) => sum(l, (p) => lerp(at, p.id, 'gold') || 0);
    let overext = null;
    if (M.hasPositions && f.length) {
      const samples = M.frames.filter((x) => x.t >= 180 && x.t <= 840).flatMap((x) => f.map((p) => x.p[p.id])).filter((x) => x?.x !== undefined);
      const past = samples.filter((x) => (me.team === 100 ? 29600 - x.x - x.y : x.x + x.y) > 15600);
      overext = samples.length ? past.length / samples.length : null;
    }
    return { lane, diff10: Math.round(g(a) - g(f)), ourGanks: early.filter((k) => mine(k) && inv(k, junglers.us) && laneOfKill(k) === lane).length, theirGanks: early.filter((k) => !mine(k) && inv(k, junglers.them) && laneOfKill(k) === lane).length, overext, foes: f.map((p) => p.champ), kills: early.filter((k) => mine(k) && laneOfKill(k) === lane).length };
  });
  const rated = lanes.filter((l) => l.foes.length).map((l) => ({ ...l, value: (l.overext ?? 0.3) * 2 + clamp(l.diff10 / 1500, -1, 1) * 0.6 + l.kills * 0.15 })).sort((a, b) => b.value - a.value);
  const gank = rated.length ? {
    lanes, best: rated[0].lane,
    why: [rated[0].overext !== null && rated[0].overext > 0.3 ? `l'adversaire y jouait avancé ${Math.round(rated[0].overext * 100)} % du temps` : null, rated[0].diff10 > 300 ? `ta voie y avait ${signed(rated[0].diff10)} or à 10 min` : null, rated[0].kills ? `${rated[0].kills} élimination${rated[0].kills > 1 ? 's' : ''} avant 14 min` : null].filter(Boolean),
  } : null;
  const invades = junglers.them ? kills.filter((k) => k.victim === junglers.them.id && k.t < 1500).map((k) => {
    const after = k.t + respawnTime(lerp(k.t, junglers.them.id, 'level'), k.t) + 25; const j = junglers.us;
    const gained = j ? Math.round((lerp(Math.min(after + 30, M.duration), j.id, 'cs') || 0) - (lerp(k.t, j.id, 'cs') || 0)) : 0;
    return { t: k.t, seconds: Math.round(after - k.t), gained, used: gained >= 8 };
  }) : [];

  // ---------- Plan d'avant-partie contre ce qui s'est passé (jungle) ----------
  let planned = null;
  if (me.role === 'jungle' && gank) {
    const slots = (l) => Object.fromEntries(l.filter((p) => p.role).map((p) => [p.role.toUpperCase(), dd.champ(p.champ.key)]));
    const p = gamePlan({ role: 'JUNGLE', me: dd.champ(me.champ.key), ally: slots(allies), foe: slots(foes), mode: M.mode, level });
    const mineAt = M.frames.slice(0, 6).map((f) => ({ t: f.t, x: f.p[me.id]?.x, y: f.p[me.id]?.y, jcs: f.p[me.id]?.jcs }));
    const c = p?.clear && readClear(mineAt, me.team, kills.filter((k) => k.t <= 240 && inv(k, me)).map((k) => k.t));
    const early = kills.filter((k) => k.t <= 240 && k.victim === me.id)[0];
    const first = c && { camps: c.camps, start: { blue: 'au buff bleu', red: 'au buff rouge', gromp: 'au Gromp', wolves: 'aux Loups', raptors: 'aux Corbins', krugs: 'aux Krugs' }[c.start] || null, planned: p.clear.kind === 'full' ? 6 : 3,
      text: early ? `Ta mort à ${Math.floor(early.t / 60)}:${String(Math.floor(early.t % 60)).padStart(2, '0')} a cassé ton premier tour.` : c.first !== null ? 'Un kill ou un assist avant 4:00 : ton premier tour a payé.' : c.camps >= 6 ? 'Six camps à 4:00 : premier tour réussi.' : p.clear.kind === 'full' ? `Le plan était de prendre six camps. À 4:00, tu en avais ${c.camps}, sans kill en échange.` : c.camps >= 5 ? `Pas de gank réussi avant 4:00, mais ${c.camps} camps pris : tu n'as rien perdu.` : 'Le plan était de couper à trois camps pour ganker. Aucun kill ni assist avant 4:00 : reprends plus vite les camps restants.' };
    if (p?.first) {
      const L = { top: 'le haut', middle: 'le milieu', bottom: 'le bas' }; const lane = p.first.lane.toLowerCase(); const by = Object.fromEntries(lanes.map((l) => [l.lane, l])); const total = sum(lanes, (l) => l.ourGanks);
      const most = [...lanes].sort((a, b) => b.ourGanks - a.ourGanks)[0]; const on = by[lane]; const followed = total ? on.ourGanks > 0 && on.ourGanks === most.ourGanks : null;
      planned = { lane, first, why: p.first.why, followed, ganks: on.ourGanks, total,
        text: !total ? `Le plan était de jouer ${L[lane]}. Aucun gank n'a donné de kill avant 14 min : difficile de dire si la voie était la bonne.`
          : followed ? `Le plan était de jouer ${L[lane]}, et c'est là que tes ganks ont payé (${on.ourGanks} sur ${total}). ${on.diff10 >= 0 ? `Cette voie était à ${signed(on.diff10)} or à 10 min.` : `Cette voie restait pourtant à ${signed(on.diff10)} or à 10 min : l'aide n'a pas suffi.`}`
            : `Le plan était de jouer ${L[lane]}. Tes ganks réussis sont surtout allés vers ${L[most.lane]} (${most.ourGanks} sur ${total}). ${gank.best === most.lane ? 'Après coup, c\'était aussi la voie la plus jouable : bon choix de t\'adapter.' : gank.best === lane ? `Après coup, ${L[lane]} restait la meilleure voie à jouer.` : `Après coup, la voie la plus jouable était ${L[gank.best]}.`}` };
    }
  }

  // ---------- Cibles prioritaires ----------
  const totalDmg = sum(foes, (p) => p.dmg || 0); const totalGold = sum(foes, (p) => p.gold || 0) || 1;
  const targets = foes.map((p) => {
    const tank = p.items.filter((i) => dd.items[i]?.tags.some((t) => ['Armor', 'SpellBlock', 'Health'].includes(t)) && dd.items[i]?.legendary && !dd.items[i].tags.some((t) => ['Damage', 'SpellDamage', 'AttackSpeed', 'CriticalStrike'].includes(t))).length;
    const share = totalDmg ? p.dmg / totalDmg : (p.k + p.a * 0.5) / Math.max(1, sum(foes, (q) => q.k + q.a * 0.5));
    const threat = share * 0.65 + (p.gold / totalGold) * 0.35;
    const soft = 1 / (1 + tank * 0.35);
    return { champ: p.champ, role: p.role, share, kda: `${p.k}/${p.d}/${p.a}`, tank, score: threat * soft, killedByMe: kills.filter((k) => k.victim === p.id && inv(k, me)).length, killedMe: kills.filter((k) => k.victim === me.id && inv(k, p)).length, estimated: !totalDmg };
  }).sort((a, b) => b.score - a.score);
  targets.forEach((t, i) => {
    t.note = i === 0 ? `Cible prioritaire : ${Math.round(t.share * 100)} % ${t.estimated ? 'des participations aux éliminations' : 'des dégâts adverses'}. À neutraliser ou à éviter en premier.`
      : t.tank >= 3 ? 'Très résistant : à ignorer tant que les autres sont en vie.' : t.share > 0.22 ? 'Menace réelle, cible facile si tu y accèdes.' : 'Priorité basse.';
  });

  // ---------- Comparaisons ----------
  const min = M.duration / 60; const at = (t, id, k) => (M.duration >= t ? lerp(t, id, k) : undefined);
  const teamKills = Math.max(1, sum(allies, (p) => p.k)); const foeKills = Math.max(1, sum(foes, (p) => p.k));
  const teamDmg = sum(allies, (p) => p.dmg || 0);
  const epics = M.events.filter((e) => EPIC.includes(e.type) && mine(e));
  const row = (key, label, a, b, unit = '', higher = true) => ({ key, label, me: a, opp: b, unit, higher });
  const axes = [
    row('cs', 'Sbires par minute', round1(me.cs / min), opp && round1(opp.cs / min)),
    at(600, me.id, 'cs') !== undefined && row('cs10', 'Sbires à 10 min', Math.round(at(600, me.id, 'cs')), opp && Math.round(at(600, opp.id, 'cs'))),
    at(600, me.id, 'gold') !== undefined && row('gold10', M.goldIsEstimate ? 'Valeur d\'objets à 10 min' : 'Or à 10 min', Math.round(at(600, me.id, 'gold')), opp && Math.round(at(600, opp.id, 'gold'))),
    row('kp', 'Participation aux éliminations', Math.round(((me.k + me.a) / teamKills) * 100), opp && Math.round(((opp.k + opp.a) / foeKills) * 100), ' %'),
    teamDmg > 0 && row('dmg', 'Part des dégâts de l\'équipe', Math.round((me.dmg / teamDmg) * 100), opp && totalDmg ? Math.round((opp.dmg / totalDmg) * 100) : null, ' %'),
    row('deaths', 'Morts', me.d, opp && opp.d, '', false),
    row('vision', 'Score de vision par minute', round1((me.vision || 0) / min), opp && round1((opp.vision || 0) / min)),
    me.control !== undefined && row('control', 'Balises de contrôle', me.control, opp && opp.control),
  ].filter(Boolean);

  // ---------- Rapport du coach ----------
  const coach = coachReport(M, dd, { windows, targets, axes, invades }, teamDiff);
  const vMin = (me.vision || 0) / min; const vOpp = opp ? (opp.vision || 0) / min : null;
  const missed = windows.filter((w) => !w.gains.length && w.meAlive);

  const strengths = [];
  if (me.d <= 3 && min > 20) strengths.push(`Seulement ${me.d} mort${me.d > 1 ? 's' : ''}.`);
  if (opp && me.cs > opp.cs + 15) strengths.push(`${me.cs - opp.cs} sbires de plus que ${opp.champ.name}.`);
  if ((me.k + me.a) / teamKills >= 0.6) strengths.push(`Présent sur ${Math.round(((me.k + me.a) / teamKills) * 100)} % des éliminations.`);
  if (windows.length && missed.length === 0) strengths.push('Tous les avantages numériques ont été convertis.');
  if (epics.length >= 4) strengths.push(`${epics.length} monstres épiques pour ton équipe.`);
  if (vOpp && vMin > vOpp * 1.2) strengths.push('Plus de vision que ton adversaire direct.');

  return {
    ...base, opponent: opp && pub(opp), series, axes, moments, windows, phases, gank, planned, invades: me.role === 'jungle' ? invades : [], targets, coach, strengths,
    events: M.events.filter((e) => EPIC.includes(e.type) || e.type === 'tower' || e.type === 'inhib').map((e) => ({ t: e.t, type: e.type, name: OBJ[e.type].name, ours: mine(e) })),
  };
}

const pub = (p) => ({ id: p.id, team: p.team, champ: p.champ, role: p.role, k: p.k, d: p.d, a: p.a, cs: p.cs, gold: p.gold, level: p.level, dmg: p.dmg, vision: p.vision, items: p.items, keystone: p.keystone, win: p.win });

/** Tendances sur plusieurs parties : ce qui revient compte plus que ce qui arrive une fois. */
export function trends(list, dd) {
  const ok = list.filter((a) => !a.unsupported && a.me);
  const champs = {};
  for (const a of ok) { const c = (champs[a.me.champ.key] ??= { champ: a.me.champ, games: 0, wins: 0, k: 0, d: 0, a: 0, cs: 0, min: 0 }); c.games += 1; c.wins += a.win ? 1 : 0; c.k += a.me.k; c.d += a.me.d; c.a += a.me.a; c.cs += a.me.cs; c.min += a.duration / 60; }
  const tally = (pick) => {
    const m = {};
    for (const a of ok) for (const [k, ref] of pick(a)) { const e = (m[k] ??= { ...ref, games: 0, wins: 0 }); e.games += 1; e.wins += a.win ? 1 : 0; }
    return Object.values(m).sort((a, b) => b.games - a.games || b.wins - a.wins).slice(0, 12);
  };
  const kp = ok.map((a) => a.axes.find((x) => x.key === 'kp')?.me).filter((v) => v !== undefined);
  return {
    items: tally((a) => [...new Set(a.me.items)].filter((i) => dd?.items[i]?.legendary || (dd?.items[i]?.boots && dd.items[i].total > 500)).map((i) => [i, { id: i, name: dd.items[i].name }])),
    runes: tally((a) => (dd?.runes[a.me.keystone] ? [[a.me.keystone, { id: a.me.keystone, name: dd.runes[a.me.keystone].name, icon: dd.runes[a.me.keystone].icon }]] : [])),
    matchups: tally((a) => (a.opponent ? [[a.opponent.champ.key, { champ: a.opponent.champ }]] : [])),
    kp: kp.length ? Math.round(kp.reduce((x, y) => x + y, 0) / kp.length) : null,
    games: ok.length, wins: ok.filter((a) => a.win).length,
    champs: Object.values(champs).sort((a, b) => b.games - a.games),
    points: [...ok].sort((a, b) => a.date - b.date).map((a) => ({ id: a.id, date: a.date, champ: a.me.champ, win: a.win, cs: round1(a.me.cs / (a.duration / 60)), deaths: round1((a.me.d / (a.duration / 60)) * 10), vision: round1((a.me.vision || 0) / (a.duration / 60)) })),
  };
}
