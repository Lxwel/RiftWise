import { objectiveState, inhibRespawn, DRAKES } from './objectives.js';
import { sum } from '../util.js';

export const ROLE_ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
export const ROLE_NAME = { TOP: 'Haut', JUNGLE: 'Jungle', MIDDLE: 'Milieu', BOTTOM: 'Bas', UTILITY: 'Support' };

const LANE_FR = { TOP: 'en haut', MIDDLE: 'au milieu', BOTTOM: 'en bas', UTILITY: 'en bas' };
const PIT_FR = { dragon: 'à la fosse du Dragon', baron: 'à la fosse du Baron', herald: 'à la fosse du Baron', grub: 'à la fosse du Baron' };
/**
 * Dernière trace publique du jungler adverse, tirée des seules annonces vues par tous les joueurs.
 * L'API ne donne aucune position : la voie d'un kill est celle de l'autre joueur impliqué, et n'est indiquée qu'avant 14 min.
 */
export function junglerTrace(players, events, now) {
  const foes = players.filter((p) => !p.ally);
  const j = foes.find((p) => p.role === 'JUNGLE') || foes.find((p) => p.spells.some((s) => s?.key?.includes('Smite')));
  if (!j) return null;
  const e = events.filter((x) => x.t <= now && (['kill', 'tower', 'inhib'].includes(x.type) || PIT_FR[x.type]) && (x.killer === j.key || x.victim === j.key || x.assists?.includes(j.key))).at(-1);
  if (!e) return { champ: j.champ, dead: j.dead, respawn: j.respawn, at: null };
  const name = (k) => players.find((p) => p.key === k);
  let what; let where = PIT_FR[e.type] || null;
  if (e.type === 'kill') {
    const o = name(e.victim === j.key ? e.killer : e.victim);
    what = e.victim === j.key ? 'mort' : `kill sur ${o?.champ.name || 'un allié'}`;
    if (e.t < 840 && o?.role) where = LANE_FR[o.role] || null;
  } else what = { dragon: 'a pris le Dragon', baron: 'a pris le Baron', herald: 'a pris le Héraut', grub: 'a pris une Larve' }[e.type] || 'a détruit une structure';
  return { champ: j.champ, dead: j.dead, respawn: j.respawn, at: e.t, ago: now - e.t, what, where };
}

/** Le nom d'une structure indique le camp qui la POSSÉDAIT (T1/TOrder = bleu, T2/TChaos = rouge). */
export function structureOwner(name = '') {
  if (/_(T1|TOrder|T100)(_|$)/i.test(name)) return 'ORDER';
  if (/_(T2|TChaos|T200)(_|$)/i.test(name)) return 'CHAOS';
  return null;
}
const other = (t) => (t === 'ORDER' ? 'CHAOS' : t === 'CHAOS' ? 'ORDER' : null);

const playerKey = (p) => p.riotId || p.summonerName || p.championName;

/** Table nom → joueur. Les événements citent tantôt « Pseudo », tantôt « Pseudo#TAG », tantôt le champion d'un bot. */
function nameIndex(players) {
  const idx = new Map();
  for (const p of players) {
    for (const n of [p.championName, p.summonerName?.split('#')[0], p.riotIdGameName, p.summonerName, p.riotId]) if (n) idx.set(n, p);
  }
  return idx;
}

export function normalizeEvents(raw) {
  const idx = nameIndex(raw.allPlayers);
  const team = (n) => idx.get(n)?.team || (/^Minion_T100|^Turret_(T1|TOrder)/i.test(n || '') ? 'ORDER' : /^Minion_T200|^Turret_(T2|TChaos)/i.test(n || '') ? 'CHAOS' : null);
  const key = (n) => (idx.has(n) ? playerKey(idx.get(n)) : null);
  const out = [];
  for (const e of raw.events?.Events || []) {
    const base = { t: e.EventTime, id: e.EventID };
    const who = { team: team(e.KillerName), killer: key(e.KillerName), assists: (e.Assisters || []).map(key).filter(Boolean) };
    switch (e.EventName) {
      case 'ChampionKill': {
        const victim = idx.get(e.VictimName);
        out.push({ ...base, type: 'kill', ...who, team: victim ? other(victim.team) : who.team, victim: key(e.VictimName) }); break;
      }
      case 'DragonKill': out.push({ ...base, type: 'dragon', ...who, sub: e.DragonType, stolen: e.Stolen === 'True' || e.Stolen === true }); break;
      case 'BaronKill': out.push({ ...base, type: 'baron', ...who, stolen: e.Stolen === 'True' || e.Stolen === true }); break;
      case 'HeraldKill': out.push({ ...base, type: 'herald', ...who }); break;
      case 'HordeKill': out.push({ ...base, type: 'grub', ...who }); break;
      case 'TurretKilled': out.push({ ...base, type: 'tower', ...who, team: other(structureOwner(e.TurretKilled)) || who.team, name: e.TurretKilled }); break;
      case 'InhibKilled': out.push({ ...base, type: 'inhib', ...who, team: other(structureOwner(e.InhibKilled)) || who.team, name: e.InhibKilled }); break;
      case 'InhibRespawned': out.push({ ...base, type: 'inhibBack', name: e.InhibRespawned }); break;
      case 'GameEnd': out.push({ ...base, type: 'end', result: e.Result }); break;
      default:
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Transforme la réponse brute de l'API en modèle d'affichage.
 * Tout ce qui sort d'ici est déjà visible dans le jeu (tableau des scores, annonces).
 * L'API ne fournit NI PV, NI position, NI or réel, NI état des vagues adverses : ils ne sont pas inventés.
 */
export function buildLive(raw, dd) {
  const now = raw.gameData.gameTime;
  const mode = raw.gameData.gameMode;
  const events = normalizeEvents(raw);
  const active = raw.activePlayer || {};
  const idx = nameIndex(raw.allPlayers);
  const mePlayer = idx.get(active.riotId) || idx.get(active.riotIdGameName) || idx.get(active.summonerName) || null;
  const myTeam = mePlayer?.team || 'ORDER';

  const players = raw.allPlayers.map((p) => {
    const champ = dd.champRef(String(p.rawChampionName || '').replace(/^game_character_displayname_/i, '')) || dd.champRef(p.championName);
    const items = (p.items || []).map((i) => ({ id: i.itemID, name: i.displayName, n: i.count || 1, total: dd.items[i.itemID]?.total ?? i.price ?? 0, slot: i.slot }));
    const spells = ['summonerSpellOne', 'summonerSpellTwo'].map((k) => {
      const s = p.summonerSpells?.[k];
      return s ? dd.summoner(s.rawDisplayName) || { key: null, name: s.displayName, cooldown: 0 } : null;
    });
    const minutes = Math.max(1, now / 60);
    return {
      key: playerKey(p), champ: champ || { key: 0, id: null, name: p.championName }, team: p.team, ally: p.team === myTeam, me: p === mePlayer,
      role: ROLE_ORDER.includes(p.position) ? p.position : null, level: p.level, dead: p.isDead, respawn: p.isDead ? p.respawnTimer : 0,
      k: p.scores.kills, d: p.scores.deaths, a: p.scores.assists, cs: p.scores.creepScore, csMin: p.scores.creepScore / minutes, vision: p.scores.wardScore,
      items, spells, keystone: p.runes?.keystone?.id || null,
      itemGold: sum(items, (i) => i.total * i.n),
      summonerHaste: sum(items, (i) => dd.items[i.id]?.summonerHaste || 0),
    };
  });
  const order = (p) => (p.role ? ROLE_ORDER.indexOf(p.role) : 9);
  players.sort((a, b) => order(a) - order(b));
  const me = players.find((p) => p.me) || null;
  const opponent = me?.role ? players.find((p) => !p.ally && p.role === me.role) || null : null;

  const side = (ally) => {
    const list = players.filter((p) => p.ally === ally);
    const team = ally ? myTeam : other(myTeam);
    const mine = events.filter((e) => e.team === team);
    return {
      team, itemGold: sum(list, (p) => p.itemGold), kills: sum(list, (p) => p.k), alive: list.filter((p) => !p.dead).length, size: list.length,
      levels: sum(list, (p) => p.level), towers: mine.filter((e) => e.type === 'tower').length,
      grubs: mine.filter((e) => e.type === 'grub').length,
      drakes: mine.filter((e) => e.type === 'dragon').map((e) => ({ sub: e.sub, name: DRAKES[e.sub] || e.sub })),
    };
  };
  const inhibs = events.filter((e) => e.type === 'inhib')
    .filter((e) => !events.some((x) => x.type === 'inhibBack' && x.name === e.name && x.t > e.t))
    .map((e) => ({ team: e.team, ally: e.team === myTeam, left: e.t + inhibRespawn(mode) - now })).filter((i) => i.left > 0);

  return {
    time: now, mode, map: raw.gameData.mapNumber, myTeam, over: events.some((e) => e.type === 'end'),
    me, opponent, players, ours: side(true), theirs: side(false),
    hp: active.championStats?.maxHealth ? active.championStats.currentHealth / active.championStats.maxHealth : null, // les tiens seulement : visibles sur ta barre
    gold: Math.round(active.currentGold || 0), haste: Math.round(active.championStats?.abilityHaste || 0),
    jungler: raw.gameData.mapNumber === 11 ? junglerTrace(players, events, now) : null,
    objectives: raw.gameData.mapNumber === 11 ? objectiveState(events, now, mode) : [], inhibs, events,
  };
}
