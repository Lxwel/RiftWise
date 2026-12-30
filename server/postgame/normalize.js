import { sum } from '../util.js';

/**
 * Modèle commun d'une partie terminée, quelle que soit la source.
 * Temps en secondes. Équipes : 100 (bleu) et 200 (rouge).
 */
/** Dégâts reçus avant une mort, par joueur (les tours et sbires portent le numéro 0). */
const received = (l) => { const out = {}; for (const d of l) if (d.participantId) out[d.participantId] = (out[d.participantId] || 0) + (d.physicalDamage || 0) + (d.magicDamage || 0) + (d.trueDamage || 0); return out; };
const DRAGON = { FIRE_DRAGON: 'Fire', EARTH_DRAGON: 'Earth', WATER_DRAGON: 'Water', AIR_DRAGON: 'Air', HEXTECH_DRAGON: 'Hextech', CHEMTECH_DRAGON: 'Chemtech', ELDER_DRAGON: 'Elder' };
const LANE = { TOP_LANE: 'top', MID_LANE: 'middle', BOT_LANE: 'bottom' };
export const QUEUES = { 0: 'Personnalisée', 400: 'Normale', 420: 'Classée solo', 430: 'Normale', 440: 'Classée flex', 450: 'ARAM', 480: 'Swiftplay', 490: 'Partie rapide', 700: 'Clash', 1700: 'Arena' };

/** Voie approximative d'une position : la carte fait environ 14 800 unités de côté, bleu en bas à gauche. */
export function laneOf({ x, y } = {}) {
  if (x === undefined) return null;
  if (Math.abs(x - y) < 2200) return 'middle';
  if (y > x) return x < 3200 || y > 11600 ? 'top' : 'topRiver';
  return y < 3200 || x > 11600 ? 'bottom' : 'botRiver';
}

/** Postes déduits du sort Châtiment, des positions en début de partie et des sbires : le client donne une valeur peu fiable. */
export function inferRoles(parts, frames) {
  for (const team of [100, 200]) {
    const list = parts.filter((p) => p.team === team);
    const free = new Set(list);
    const take = (role, p) => { if (p) { p.role = role; free.delete(p); } };
    const jungleCs = (p) => frames.at(Math.min(8, frames.length - 1))?.p[p.id]?.jcs || 0;
    const smiters = list.filter((p) => p.spells.some((s) => s?.includes('Smite')));
    take('jungle', (smiters.length ? smiters : list).sort((a, b) => jungleCs(b) - jungleCs(a))[0]);
    const early = frames.filter((f) => f.t >= 150 && f.t <= 600);
    const freq = (p, lane) => early.filter((f) => laneOf(f.p[p.id]) === lane).length;
    const cs = (p) => frames.at(Math.min(10, frames.length - 1))?.p[p.id]?.cs || p.cs;
    const bot = [...free].sort((a, b) => freq(b, 'bottom') - freq(a, 'bottom')).slice(0, 2).sort((a, b) => cs(b) - cs(a));
    take('bottom', bot[0]); take('utility', bot[1]);
    const rest = [...free].sort((a, b) => freq(b, 'top') - freq(a, 'top') || freq(a, 'middle') - freq(b, 'middle'));
    take('top', rest[0]); take('middle', rest[1]);
  }
}

/** `extra` : soins et boucliers donnés aux alliés, que seul Match-V5 fournit. */
export function fromLcu(game, timeline, me, dd, rec = null, extra = null) {
  const parts = game.participants.map((p) => {
    const s = p.stats;
    return {
      id: p.participantId, team: p.teamId, champ: dd.champRef(p.championId) || { key: p.championId, id: null, name: '?' }, win: Boolean(s.win), role: null,
      k: s.kills, d: s.deaths, a: s.assists, cs: s.totalMinionsKilled + s.neutralMinionsKilled, gold: s.goldEarned, level: s.champLevel,
      dmg: s.totalDamageDealtToChampions, phys: s.physicalDamageDealtToChampions, magic: s.magicDamageDealtToChampions, taken: s.totalDamageTaken, mitigated: s.damageSelfMitigated, cc: s.timeCCingOthers, ...extra?.[p.participantId],
      enemyJungle: s.neutralMinionsKilledEnemyJungle ?? s.totalEnemyJungleMinionsKilled ?? 0,
      vision: s.visionScore, wards: s.wardsPlaced, wardsKilled: s.wardsKilled, control: s.visionWardsBoughtInGame,
      items: [0, 1, 2, 3, 4, 5].map((i) => s[`item${i}`]).filter(Boolean), spells: [p.spell1Id, p.spell2Id].map((x) => dd.summoner(x)?.key), keystone: s.perk0,
    };
  });
  const identity = game.participantIdentities.find((i) => (me.puuid && i.player.puuid === me.puuid) || (me.summonerId && i.player.summonerId === me.summonerId));
  const frames = (timeline?.frames || []).map((f) => ({
    t: f.timestamp / 1000,
    p: Object.fromEntries(Object.values(f.participantFrames || {}).map((x) => [x.participantId, { gold: x.totalGold, cur: x.currentGold, xp: x.xp, level: x.level, cs: x.minionsKilled + x.jungleMinionsKilled, jcs: x.jungleMinionsKilled, x: x.position?.x, y: x.position?.y }])),
  }));
  const teamOf = (id) => parts.find((p) => p.id === id)?.team;
  const events = [];
  for (const e of (timeline?.frames || []).flatMap((f) => f.events || [])) {
    const b = { t: e.timestamp / 1000, killer: e.killerId || null, assists: e.assistingParticipantIds || [], x: e.position?.x, y: e.position?.y };
    if (e.type === 'CHAMPION_KILL') events.push({ ...b, type: 'kill', victim: e.victimId, ...(e.victimDamageReceived?.length && { by: received(e.victimDamageReceived) }), team: teamOf(e.victimId) === 100 ? 200 : 100 });
    else if (e.type === 'ELITE_MONSTER_KILL') {
      const type = { DRAGON: 'dragon', BARON_NASHOR: 'baron', RIFTHERALD: 'herald', HORDE: 'grub' }[e.monsterType];
      if (type) events.push({ ...b, type, team: teamOf(e.killerId) || e.killerTeamId || null, sub: DRAGON[e.monsterSubType] });
    } else if (e.type === 'BUILDING_KILL') events.push({ ...b, type: e.buildingType === 'INHIBITOR_BUILDING' ? 'inhib' : 'tower', team: e.teamId === 100 ? 200 : 100, lane: LANE[e.laneType] }); // teamId = camp qui PERD la structure
    else if (e.type === 'TURRET_PLATE_DESTROYED') events.push({ ...b, type: 'plate', team: e.teamId === 100 ? 200 : 100, lane: LANE[e.laneType] });
    else if (e.type === 'ITEM_PURCHASED') events.push({ t: b.t, type: 'buy', who: e.participantId, item: e.itemId });
    else if (e.type === 'WARD_PLACED') { if (e.wardType !== 'UNDEFINED') events.push({ t: b.t, type: 'ward', who: e.creatorId || e.participantId }); }
  }
  // Partie suivie en direct par l'appli : l'enregistrement complète ce que le client ne donne pas (or toutes les 10 s, achats).
  const mine = identity?.participantId; let wallet = null;
  if (rec && mine) {
    wallet = rec.snaps.map((s) => ({ t: s.t, gold: s.gold }));
    if (!events.some((e) => e.type === 'buy')) for (const b of rec.buys || []) { const c = rec.players.find((p) => p.key === b.key)?.champ.key; const p = parts.find((x) => x.champ.key === c && (x.team === 100) === (rec.players.find((y) => y.key === b.key).team === 'ORDER')); if (p) events.push({ t: b.t, type: 'buy', who: p.id, item: b.item }); }
  }
  events.sort((a, b) => a.t - b.t);
  if (frames.length > 3) inferRoles(parts, frames);
  return {
    id: String(game.gameId), source: 'client', date: game.gameCreation, duration: game.gameDuration, mode: game.gameMode, map: game.mapId,
    queue: QUEUES[game.queueId] || (game.gameType === 'CUSTOM_GAME' ? 'Personnalisée' : 'Autre mode'), patch: (game.gameVersion || '').split('.').slice(0, 2).join('.'),
    me: identity?.participantId || null, win: parts.find((p) => p.id === identity?.participantId)?.win ?? null, parts, frames, events, hasPositions: frames.some((f) => Object.values(f.p)[0]?.x !== undefined), goldIsEstimate: false, wallet,
  };
}

/** Partie enregistrée en direct : l'or est estimé par la valeur des objets, et les positions sont inconnues. */
export function fromRecording(rec, dd) {
  const id = Object.fromEntries(rec.players.map((p, i) => [p.key, i + 1]));
  const T = { ORDER: 100, CHAOS: 200 };
  const end = rec.events.find((e) => e.type === 'end');
  const myTeam = T[rec.myTeam];
  const win = end ? end.result === 'Win' : null;
  const parts = rec.players.map((p) => ({
    id: id[p.key], team: T[p.team], champ: p.champ, role: p.role?.toLowerCase() || null, win: win === null ? null : (T[p.team] === myTeam) === win,
    k: p.k, d: p.d, a: p.a, cs: p.cs, gold: p.itemGold, level: p.level, vision: Math.round(p.vision), items: p.items, spells: p.spells, keystone: p.keystone,
  }));
  const frames = rec.snaps.map((s) => ({ t: s.t, p: Object.fromEntries(Object.entries(s.p).filter(([k]) => id[k]).map(([k, v]) => [id[k], { gold: v[0], level: v[1], cs: v[2], ...(k === rec.me && { cur: s.gold }) }])) }));
  const events = rec.events.filter((e) => ['kill', 'dragon', 'baron', 'herald', 'grub', 'tower', 'inhib'].includes(e.type))
    .map((e) => ({ ...e, id: undefined, team: T[e.team] || null, killer: id[e.killer] || null, victim: id[e.victim], assists: (e.assists || []).map((a) => id[a]).filter(Boolean) }));
  for (const b of rec.buys || []) if (id[b.key]) events.push({ t: b.t, type: 'buy', who: id[b.key], item: b.item });
  events.sort((a, b) => a.t - b.t);
  return {
    id: rec.id, source: 'enregistrement', date: rec.startedAt, duration: rec.lastT, mode: rec.mode, map: rec.map, queue: rec.mode === 'PRACTICETOOL' ? 'Entraînement' : 'Partie enregistrée', patch: dd.version?.split('.').slice(0, 2).join('.') || '',
    me: id[rec.me] || null, win, parts, frames, events, hasPositions: false, goldIsEstimate: true, wallet: rec.snaps.map((s) => ({ t: s.t, gold: s.gold })),
  };
}

export const teamGold = (frame, parts, team) => sum(parts.filter((p) => p.team === team), (p) => frame.p[p.id]?.gold || 0);
