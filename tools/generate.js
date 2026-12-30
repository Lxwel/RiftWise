/**
 * Générateur de parties FICTIVES et cohérentes, pour la démo et les tests.
 * Une même partie simulée peut être lue seconde par seconde (API du jeu), puis relue après coup (chronologie du client).
 */
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

export const POOL = {
  TOP: [['Garen', 86, 'p'], ['Darius', 122, 'p'], ['Malphite', 54, 't'], ['Ornn', 516, 't'], ['Camille', 164, 'p'], ['Aatrox', 266, 'p']],
  JUNGLE: [['LeeSin', 64, 'p'], ['Amumu', 32, 't'], ['Vi', 254, 'p'], ['Diana', 131, 'm'], ['JarvanIV', 59, 'p'], ['Warwick', 19, 'p']],
  MIDDLE: [['Ahri', 103, 'm'], ['Syndra', 134, 'm'], ['Zed', 238, 'p'], ['Orianna', 61, 'm'], ['Yasuo', 157, 'p'], ['Viktor', 112, 'm']],
  BOTTOM: [['Jinx', 222, 'a'], ['Caitlyn', 51, 'a'], ['Ezreal', 81, 'a'], ['Kaisa', 145, 'a'], ['Jhin', 202, 'a'], ['Ashe', 22, 'a']],
  UTILITY: [['Thresh', 412, 's'], ['Leona', 89, 's'], ['Lulu', 117, 's'], ['Nautilus', 111, 's'], ['Soraka', 16, 's'], ['Morgana', 25, 's']],
};
/** Forces cachées : la collecte de statistiques doit les retrouver. Purement fictif. */
export const HIDDEN = { Ornn: 0.12, Vi: 0.1, Ahri: 0.14, Jinx: 0.1, Leona: 0.1, Yasuo: -0.12, Zed: -0.08, Garen: -0.05 };
const ROLES = Object.keys(POOL);
const ITEMS = {
  p: [[3158, 900], [6610, 3300], [3071, 3000], [3053, 3200], [6333, 3300]],
  t: [[3047, 1200], [3068, 2700], [3075, 2450], [6665, 3200], [3143, 2700]],
  m: [[3020, 1100], [6655, 2900], [3157, 3250], [3089, 3500], [3135, 3000]],
  a: [[3006, 1100], [3031, 3500], [3046, 2650], [3036, 3300], [3072, 3400]],
  s: [[3158, 900], [3190, 2200], [3109, 2300], [3107, 2300], [3222, 2300]],
};
const SPELLS = { TOP: [[4, 'SummonerFlash'], [12, 'SummonerTeleport']], JUNGLE: [[4, 'SummonerFlash'], [11, 'SummonerSmite']], MIDDLE: [[4, 'SummonerFlash'], [14, 'SummonerDot']], BOTTOM: [[4, 'SummonerFlash'], [21, 'SummonerBarrier']], UTILITY: [[4, 'SummonerFlash'], [3, 'SummonerExhaust']] };
const RUNES = { p: [8010, 8000, 8400, [8010, 9111, 9104, 8299, 8444, 8451]], t: [8437, 8400, 8000, [8437, 8446, 8429, 8451, 9111, 9104]], m: [8112, 8100, 8200, [8112, 8143, 8140, 8106, 8226, 8210]], a: [8008, 8000, 8300, [8008, 9111, 9104, 8014, 8345, 8304]], s: [8439, 8400, 8300, [8439, 8463, 8473, 8242, 8347, 8345]] };
const BASE = { TOP: 385, JUNGLE: 365, MIDDLE: 400, BOTTOM: 405, UTILITY: 265 };
const CSM = { TOP: 7, JUNGLE: 5.8, MIDDLE: 7.6, BOTTOM: 7.9, UTILITY: 1.1 };
const LANE_POS = { TOP: [2600, 12300], MIDDLE: [7400, 7400], BOTTOM: [12300, 2600] };
const PIT = { dragon: [9866, 4414], baron: [5007, 10471] };
const RESP = [10, 10, 12, 12, 14, 16, 20, 25, 28, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5];

export function generateGame(seed, { meRole = 'MIDDLE', meChamp = null, minutes = null, patch = '16.24', bias = 0 } = {}) {
  const R = rng(seed); const pick = (l) => l[Math.floor(R() * l.length)];
  const D = Math.round((minutes || 24 + R() * 12) * 60);
  const used = new Set();
  const parts = [100, 200].flatMap((team, ti) => ROLES.map((role, i) => {
    let c = ti === 0 && role === meRole && meChamp ? POOL[role].find((x) => x[0] === meChamp) : null;
    while (!c || used.has(c[0])) c = pick(POOL[role]);
    used.add(c[0]);
    return { id: ti * 5 + i + 1, team, role, champ: c[0], key: c[1], kind: c[2], form: (R() - 0.5) * 0.35 + (HIDDEN[c[0]] || 0) * 0.5, k: 0, d: 0, a: 0, bonus: 0, deadUntil: -1 };
  }));
  const strength = (t) => parts.filter((p) => p.team === t).reduce((s, p) => s + p.form + (HIDDEN[p.champ] || 0), 0);
  const pBlue = 1 / (1 + Math.exp(-(strength(100) - strength(200) + bias) * 1.6));
  const blueWins = R() < pBlue; const winner = blueWins ? 100 : 200;
  const of = (t) => parts.filter((p) => p.team === t);
  const level = (p, t) => Math.max(1, Math.min(18, Math.floor(1 + Math.sqrt(t / 60) * (p.role === 'UTILITY' ? 2.35 : p.role === 'JUNGLE' ? 2.65 : 2.9) + p.form)));
  const respawn = (p, t) => RESP[level(p, t) - 1] * (1 + Math.max(0, t / 60 - 15) * 0.0085);
  const events = []; const goldLog = parts.map(() => []);
  const give = (p, t, g) => goldLog[p.id - 1].push([t, g]);
  const kill = (t, team, x, y, big = false) => {
    const A = of(team).filter((p) => p.deadUntil < t); const B = of(team === 100 ? 200 : 100).filter((p) => p.deadUntil < t);
    if (A.length < 2 || !B.length) return;
    const weight = (p) => ({ TOP: 1, JUNGLE: 1.2, MIDDLE: 1.5, BOTTOM: 1.5, UTILITY: 0.4 })[p.role] * (1 + p.form);
    const choose = (l, f) => { let r = R() * l.reduce((s, p) => s + f(p), 0); for (const p of l) { r -= f(p); if (r <= 0) return p; } return l.at(-1); };
    const k = choose(A, weight); const v = choose(B, (p) => 1.2 - p.form);
    const assists = A.filter((p) => p !== k && R() < (big ? 0.7 : p.role === 'JUNGLE' ? 0.5 : p.role === 'UTILITY' ? 0.45 : 0.15));
    k.k++; v.d++; assists.forEach((p) => { p.a++; give(p, t, 150 / Math.max(1, assists.length)); }); give(k, t, 300);
    v.deadUntil = t + respawn(v, t);
    const pos = !big && LANE_POS[v.role === 'UTILITY' ? 'BOTTOM' : v.role] || [x, y];
    events.push({ t, type: 'kill', team, killer: k.id, victim: v.id, assists: assists.map((p) => p.id), x: Math.round(pos[0] + (R() - 0.5) * 1800), y: Math.round(pos[1] + (R() - 0.5) * 1800), dead: v.deadUntil });
  };
  const lean = (t) => (R() < 0.5 + (blueWins ? 1 : -1) * (0.06 + 0.16 * (t / D)) ? 100 : 200);
  const schedule = [];
  for (let t = 150; t < D - 60; t += 60 + R() * 110) schedule.push({ t, f: (time) => kill(time, lean(time), 7400, 7400) });
  const epic = (type, t, pit, sub) => {
    const team = lean(t);
    if (R() < 0.75) for (let i = 0, n = 1 + Math.floor(R() * 4); i < n; i++) schedule.push({ t: t - 34 + i * 8, f: (time) => kill(time, i === 0 || R() < 0.75 ? team : team === 100 ? 200 : 100, ...PIT[pit], true) });
    schedule.push({ t, f: (time) => {
      const l = of(team).filter((p) => p.deadUntil < time); const k = l.find((p) => p.role === 'JUNGLE') || l[0] || of(team)[1];
      if (type === 'grub') for (let i = 0; i < 3; i++) events.push({ t: time + i * 4, type, team, killer: k.id, assists: l.filter((p) => p !== k).slice(0, 2).map((p) => p.id), x: PIT.baron[0], y: PIT.baron[1] });
      else events.push({ t: time, type, sub, team, killer: k.id, assists: l.filter((p) => p !== k && R() < 0.7).map((p) => p.id), x: PIT[pit][0], y: PIT[pit][1] });
      of(team).forEach((p) => give(p, time, type === 'baron' ? 300 : type === 'dragon' ? 40 : 60));
    } });
    return team;
  };
  const drakes = ['Fire', 'Earth', 'Water', 'Air', 'Hextech', 'Chemtech']; const count = { 100: 0, 200: 0 };
  let td = 300 + 25 + R() * 70;
  while (td < D - 40) {
    const soul = Math.max(count[100], count[200]) >= 4;
    const team = epic('dragon', td, 'dragon', soul ? 'Elder' : pick(drakes)); if (!soul) count[team]++;
    td += (Math.max(count[100], count[200]) >= 4 ? 360 : 300) + 20 + R() * 100;
  }
  if (D > 620) epic('grub', 500 + R() * 90, 'baron'); if (D > 1000) epic('herald', 920 + R() * 100, 'baron');
  for (let tb = 1200 + 60 + R() * 200; tb < D - 60; tb += 360 + 60 + R() * 140) epic('baron', tb, 'baron');
  const towers = { 100: [], 200: [] }; for (const l of ['L', 'C', 'R']) for (const n of [3, 2, 1]) { towers[100].push([l, n]); towers[200].push([l, n]); }
  for (let t = 760 + R() * 120; t < D - 30; t += 95 + R() * 130) schedule.push({ t, f: (time) => {
    const team = lean(time); const list = towers[team === 100 ? 200 : 100]; const i = list.findIndex(([l, n]) => !list.some(([l2, n2]) => l2 === l && n2 > n)); if (i < 0) return;
    const options = list.filter(([l, n]) => !list.some(([l2, n2]) => l2 === l && n2 > n)); const target = pick(options); list.splice(list.indexOf(target), 1);
    const k = pick(of(team)); give(k, time, 350); of(team).forEach((p) => give(p, time, 60));
    events.push({ t: time, type: 'tower', team, killer: k.id, assists: [], lane: target[0], tier: target[1] });
  } });
  schedule.sort((a, b) => a.t - b.t).forEach((s) => s.f(s.t));
  events.sort((a, b) => a.t - b.t);

  const gold = (p, t) => {
    const lead = p.team === winner ? 1 + 0.07 * (t / D) : 1 - 0.05 * (t / D);
    return 500 + Math.max(0, t - 65) / 60 * BASE[p.role] * (1 + p.form * 0.35) * lead + goldLog[p.id - 1].filter(([x]) => x <= t).reduce((s, [, g]) => s + g, 0);
  };
  const cs = (p, t) => Math.max(p.role === 'JUNGLE' ? 4 * Math.min(6, Math.max(0, Math.floor((t - 55) / (p.form < -0.05 ? 38 : 24)))) : 0, Math.floor(Math.max(0, t - 80) / 60 * CSM[p.role] * (1 + p.form * 0.5) * (p.role !== 'UTILITY' && t > 900 ? 0.92 : 1)));
  const inventory = (p, t) => {
    let g = gold(p, t - (t % 150)) - 150; const out = [[1055, 450]]; g -= 450;
    for (const it of ITEMS[p.kind]) { if (g >= it[1]) { out.push(it); g -= it[1]; } else break; }
    if (g >= 350 && out.length < 6) { const n = Math.min(3, Math.floor(g / 350)); for (let i = 0; i < n && out.length < 6; i++) { out.push([1036, 350]); g -= 350; } }
    return { items: out.slice(0, 6), left: Math.max(0, Math.round(gold(p, t) - out.slice(0, 6).reduce((s, i) => s + i[1], 0))) };
  };
  const posAt = (p, t) => {
    const r = rng(seed * 31 + p.id * 977 + Math.floor(t / 60)); const j = (n) => (r() - 0.5) * n;
    const near = events.find((e) => (e.type === 'kill' && (e.victim === p.id || e.killer === p.id || e.assists.includes(p.id)) && Math.abs(e.t - t) < 25) || (['dragon', 'baron', 'herald', 'grub'].includes(e.type) && (e.killer === p.id || e.assists.includes(p.id)) && Math.abs(e.t - t) < 35));
    if (near) return [near.x + j(1500), near.y + j(1500)];
    if (t < 60) return p.team === 100 ? [800 + j(400), 800 + j(400)] : [14000 + j(400), 14000 + j(400)];
    if (p.role === 'JUNGLE' && t < 200) { const blue = rng(seed * 7 + p.id)() < 0.5; const [x0, y0] = (blue ? [[3800, 7900], [3800, 6500], [8000, 3900]] : [[7800, 4000], [7000, 5400], [2300, 8300]])[Math.min(2, Math.floor(t / 60) - 1)]; const o = [x0 + j(500), y0 + j(500)]; return p.team === 100 ? o : [14820 - o[0], 14820 - o[1]]; }
    if (p.role === 'JUNGLE') { const s = p.team === 100 ? 1 : -1; const top = r() < 0.5; const c = top ? [3900, 8200] : [7700, 4000]; return s === 1 ? [c[0] + j(2600), c[1] + j(2600)] : [14800 - c[0] + j(2600), 14800 - c[1] + j(2600)]; }
    const L = LANE_POS[p.role === 'UTILITY' ? 'BOTTOM' : p.role]; const push = (p.team === 100 ? -700 : 700) + p.form * (p.team === 100 ? 2600 : -2600) + j(2400);
    if (t > 1100 && r() < 0.45) return [7400 + j(5200), 7400 + j(5200)];
    return p.role === 'MIDDLE' ? [L[0] + push * 0.7, L[1] + push * 0.7] : p.role === 'TOP' ? [L[0] + push * 0.5, L[1] + push * 0.5] : [L[0] + push * 0.5, L[1] + push * 0.5];
  };
  const at = (t) => parts.map((p) => {
    const ks = events.filter((e) => e.type === 'kill' && e.t <= t); const last = ks.filter((e) => e.victim === p.id).at(-1);
    const [x, y] = posAt(p, t);
    return { p, gold: gold(p, t), cs: cs(p, t), level: level(p, t), k: ks.filter((e) => e.killer === p.id).length, d: ks.filter((e) => e.victim === p.id).length, a: ks.filter((e) => e.assists.includes(p.id)).length, dead: Boolean(last && last.dead > t), respawn: last && last.dead > t ? last.dead - t : 0, ...inventory(p, t), x: Math.round(Math.max(200, Math.min(14600, x))), y: Math.round(Math.max(200, Math.min(14600, y))) };
  });
  return { seed, duration: D, winner, parts, events, at, me: parts.find((p) => p.team === 100 && p.role === meRole), spells: SPELLS, runes: RUNES, patch, vision: (p, t) => Math.round((t / 60) * (p.role === 'UTILITY' ? 2 : 0.7) * (1 + p.form)) };
}

const TYPE = { dragon: 'DRAGON', baron: 'BARON_NASHOR', herald: 'RIFTHERALD', grub: 'HORDE' };
const SUB = { Fire: 'FIRE_DRAGON', Earth: 'EARTH_DRAGON', Water: 'WATER_DRAGON', Air: 'AIR_DRAGON', Hextech: 'HEXTECH_DRAGON', Chemtech: 'CHEMTECH_DRAGON', Elder: 'ELDER_DRAGON' };

const statsOf = (G, s) => {
  const f = { p: [1.35, 0.1], t: [0.8, 0.6], m: [1.5, 0.9], a: [1.7, 0.1], s: [0.55, 0.7] }[s.p.kind]; const dmg = Math.round(s.gold * f[0] * (1 + s.p.form)); const magic = Math.round(dmg * f[1]);
  return { dmg, magic, phys: dmg - magic };
};

/** Forme « client League » (LCU) : /lol-match-history/v1/games/{id} */
export function toLcuGame(G, id, date) {
  const end = G.at(G.duration);
  return {
    gameId: id, gameCreation: date, gameDuration: G.duration, queueId: 420, mapId: 11, gameMode: 'CLASSIC', gameType: 'MATCHED_GAME', gameVersion: `${G.patch}.1.1`,
    participants: end.map((s) => {
      const d = statsOf(G, s); const it = s.items.map((i) => i[0]);
      return { participantId: s.p.id, teamId: s.p.team, championId: s.p.key, spell1Id: G.spells[s.p.role][0][0], spell2Id: G.spells[s.p.role][1][0], timeline: { lane: 'NONE', role: 'DUO' },
        stats: { win: s.p.team === G.winner, kills: s.k, deaths: s.d, assists: s.a, totalMinionsKilled: s.p.role === 'JUNGLE' ? 25 : s.cs, neutralMinionsKilled: s.p.role === 'JUNGLE' ? Math.max(0, s.cs - 25) : 0, neutralMinionsKilledEnemyJungle: s.p.role === 'JUNGLE' ? 8 + (s.p.id * 7 + G.seed) % 20 : 0, goldEarned: Math.round(s.gold), champLevel: s.level, totalDamageDealtToChampions: d.dmg, physicalDamageDealtToChampions: d.phys, magicDamageDealtToChampions: d.magic, totalDamageTaken: Math.round(s.gold * ({ t: 2.5, p: 1.9 }[s.p.kind] || 1.3)), damageSelfMitigated: Math.round(s.gold * ({ t: 3.2, p: 1.6 }[s.p.kind] || 0.7)), timeCCingOthers: Math.round(({ t: 34, s: 30, m: 16, p: 12, a: 6 })[s.p.kind] * (1 + s.p.form) * G.duration / 1800), visionScore: G.vision(s.p, G.duration), wardsPlaced: Math.round(G.duration / 150), wardsKilled: 2, visionWardsBoughtInGame: s.p.role === 'UTILITY' ? 6 : 1, ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`item${i}`, it[i] || 0])), item6: 3340, perk0: G.runes[s.p.kind][0] } };
    }),
    participantIdentities: G.parts.map((p) => ({ participantId: p.id, player: { puuid: p === G.me ? 'demo-moi' : `demo-${p.id}`, summonerId: p.id, gameName: `Joueur ${p.id}`, tagLine: 'DEMO' } })),
  };
}

/** Achats et balises fictifs, déduits de l'inventaire simulé. */
function extras(G) {
  const out = []; const bag = G.parts.map(() => []); const R = rng(G.seed * 7 + 3);
  for (let t = 5; t < G.duration; t += 30) for (const s of G.at(t)) {
    const now = s.items.map((i) => i[0]); const old = [...bag[s.p.id - 1]];
    for (const id of now) { const i = old.indexOf(id); if (i >= 0) old.splice(i, 1); else out.push({ type: 'ITEM_PURCHASED', timestamp: Math.round((t + R() * 8) * 1000), participantId: s.p.id, itemId: id }); }
    bag[s.p.id - 1] = now;
    if (t > 90 && !s.dead && R() < (s.p.role === 'UTILITY' ? 0.5 : 0.17)) out.push({ type: 'WARD_PLACED', timestamp: Math.round((t + R() * 25) * 1000), creatorId: s.p.id, wardType: R() < 0.2 ? 'CONTROL_WARD' : 'YELLOW_TRINKET' });
  }
  return out;
}

/** Dégâts fictifs reçus par la victime, dans la forme de Match-V5. */
const received = (G, e, i) => { const R = rng(G.seed * 13 + i); return [e.killer, ...e.assists].map((id, n) => ({ basic: false, type: 'OTHER', name: 'x', spellName: '', spellSlot: 0, participantId: id, magicDamage: 0, trueDamage: 0, physicalDamage: Math.round((n ? 300 : 900) * (0.6 + R())) })).concat({ type: 'TOWER', participantId: 0, physicalDamage: 150, magicDamage: 0, trueDamage: 0 }); };

export function toLcuTimeline(G, rich = true, detail = false) {
  const more = rich ? extras(G) : [];
  const frames = [];
  for (let t = 0; t <= G.duration + 59; t += 60) {
    const time = Math.min(t, G.duration); const st = G.at(time);
    frames.push({
      timestamp: time * 1000,
      participantFrames: Object.fromEntries(st.map((s) => [s.p.id, { participantId: s.p.id, position: { x: s.x, y: s.y }, currentGold: s.left, totalGold: Math.round(s.gold), level: s.level, xp: s.level * 700, minionsKilled: s.p.role === 'JUNGLE' ? Math.floor(s.cs * 0.12) : s.cs, jungleMinionsKilled: s.p.role === 'JUNGLE' ? Math.ceil(s.cs * 0.88) : 0 }])),
      events: G.events.filter((e) => e.t > t - 60 && e.t <= t).map((e) => {
        const b = { timestamp: Math.round(e.t * 1000), killerId: e.killer, assistingParticipantIds: e.assists, position: { x: e.x || 0, y: e.y || 0 } };
        if (e.type === 'kill') return { ...b, type: 'CHAMPION_KILL', victimId: e.victim, ...(detail && { victimDamageReceived: received(G, e, Math.round(e.t)) }) };
        if (e.type === 'tower') return { ...b, type: 'BUILDING_KILL', buildingType: 'TOWER_BUILDING', teamId: e.team === 100 ? 200 : 100, laneType: { L: 'TOP_LANE', C: 'MID_LANE', R: 'BOT_LANE' }[e.lane] };
        return { ...b, type: 'ELITE_MONSTER_KILL', monsterType: TYPE[e.type], monsterSubType: SUB[e.sub] || '' };
      }).concat(more.filter((e) => e.timestamp > (t - 60) * 1000 && e.timestamp <= t * 1000)),
    });
    if (time === G.duration) break;
  }
  return { frames };
}

/** Forme « Match-V5 » (API publique), utilisée par la collecte de statistiques. */
export function toMatchV5(G, id) {
  return {
    metadata: { matchId: id }, info: {
      queueId: 420, gameDuration: G.duration, gameVersion: `${G.patch}.1.1`, teams: [100, 200].map((t) => ({ teamId: t, bans: [] })),
      participants: G.at(G.duration).map((s) => {
        const [, st, sub, perks] = G.runes[s.p.kind];
        return { championId: s.p.key, teamId: s.p.team, teamPosition: s.p.role, win: s.p.team === G.winner, ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`item${i}`, s.items[i]?.[0] || 0])), summoner1Id: G.spells[s.p.role][0][0], summoner2Id: G.spells[s.p.role][1][0],
          perks: { statPerks: { offense: 5005, flex: 5008, defense: 5011 }, styles: [{ style: st, selections: perks.slice(0, 4).map((perk) => ({ perk })) }, { style: sub, selections: perks.slice(4).map((perk) => ({ perk })) }] } };
      }),
    },
  };
}

/** Forme « Live Client Data » à l'instant t. */
export function toLive(G, t, mode = 'PRACTICETOOL') {
  const st = G.at(t); const nick = (p) => (p === G.me ? 'Moi' : `Bot ${p.champ}`); const T = { 100: 'ORDER', 200: 'CHAOS' };
  const me = st.find((s) => s.p === G.me);
  const rune = (id) => ({ id, displayName: '', rawDescription: '', rawDisplayName: '' });
  const Events = [{ EventID: 0, EventName: 'GameStart', EventTime: 0 }, { EventID: 1, EventName: 'MinionsSpawning', EventTime: 30 }];
  for (const e of G.events.filter((x) => x.t <= t)) {
    const n = (id) => nick(G.parts[id - 1]); const b = { EventID: Events.length, EventTime: e.t, KillerName: n(e.killer), Assisters: e.assists.map(n) };
    if (e.type === 'kill') Events.push({ ...b, EventName: 'ChampionKill', VictimName: n(e.victim) });
    else if (e.type === 'tower') Events.push({ ...b, EventName: 'TurretKilled', TurretKilled: `Turret_T${e.team === 100 ? 2 : 1}_${e.lane}_0${e.tier}_A` });
    else Events.push({ ...b, EventName: { dragon: 'DragonKill', baron: 'BaronKill', herald: 'HeraldKill', grub: 'HordeKill' }[e.type], ...(e.type === 'dragon' && { DragonType: e.sub }), Stolen: 'False' });
  }
  if (t >= G.duration) Events.push({ EventID: Events.length, EventName: 'GameEnd', EventTime: G.duration, Result: G.winner === 100 ? 'Win' : 'Lose' });
  return {
    activePlayer: { riotId: 'Moi#DEMO', riotIdGameName: 'Moi', summonerName: 'Moi#DEMO', level: me.level, currentGold: me.left, championStats: { abilityHaste: 20, currentHealth: 1400, maxHealth: 2100 }, abilities: {}, fullRunes: {} },
    allPlayers: st.map((s) => ({
      championName: s.p.champ, rawChampionName: `game_character_displayname_${s.p.champ}`, isBot: s.p !== G.me, isDead: s.dead, respawnTimer: s.respawn, level: s.level, position: s.p.role, team: T[s.p.team],
      riotId: `${nick(s.p)}#DEMO`, riotIdGameName: nick(s.p), riotIdTagLine: 'DEMO', summonerName: `${nick(s.p)}#DEMO`, skinID: 0,
      scores: { kills: s.k, deaths: s.d, assists: s.a, creepScore: s.cs, wardScore: G.vision(s.p, t) },
      items: s.items.map(([id, price], slot) => ({ itemID: id, price, slot, count: 1, displayName: '', canUse: false, consumable: false })),
      runes: { keystone: rune(G.runes[s.p.kind][0]), primaryRuneTree: rune(G.runes[s.p.kind][1]), secondaryRuneTree: rune(G.runes[s.p.kind][2]) },
      summonerSpells: Object.fromEntries(['summonerSpellOne', 'summonerSpellTwo'].map((k, i) => [k, { displayName: '', rawDescription: `GeneratedTip_SummonerSpell_${G.spells[s.p.role][i][1]}_Description`, rawDisplayName: `GeneratedTip_SummonerSpell_${G.spells[s.p.role][i][1]}_DisplayName` }])),
    })),
    events: { Events }, gameData: { gameMode: mode, gameTime: t, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' },
  };
}
