import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { generateGame, toLive, toLcuGame, toLcuTimeline, toMatchV5, POOL } from './generate.js';

const DAY = 86400000;
/**
 * Imite les trois API de Riot (jeu, client, publique) avec des parties fictives.
 * Déroulé : 60 s de sélection, puis une partie en accéléré, puis l'écran de fin ; et ça recommence.
 */
export function createSimulator({ speed = 6, mode = 'PRACTICETOOL', startAt = 200, draftSeconds = 60, now = Date.now } = {}) {
  let round = 0; let began = 0; let phase = 'ChampSelect'; let since = now(); const as = process.env.FAILLE_SIM_ROLE ? { meRole: process.env.FAILLE_SIM_ROLE, meChamp: process.env.FAILLE_SIM_CHAMP || null } : null;
  let G = generateGame(4242, { meChamp: 'Ahri', minutes: 30, ...as });
  const patch = process.env.FAILLE_SIM_PATCH || '16.24';
  const past = Array.from({ length: Number(process.env.FAILLE_SIM_PAST) || 24 }, (_, i) => ({ id: 7000000100 - i, date: now() - DAY * 0.4 * (i + 1), G: generateGame(900 + i * 17, { meChamp: ['Ahri', 'Syndra', 'Orianna'][i % 3], patch, bias: i % 3 === 0 ? -0.5 : 0.2, ...(process.env.FAILLE_SIM_ROLE && { meRole: process.env.FAILLE_SIM_ROLE, meChamp: null }) }) }));
  const runes = []; const itemSets = { accountId: 1, timestamp: 1, itemSets: [{ uid: 'perso', title: 'Mes objets', associatedChampions: [103], blocks: [] }] };
  const tick = () => {
    const dt = (now() - since) / 1000;
    if (phase === 'ChampSelect' && dt > draftSeconds) { phase = 'InProgress'; since = now(); began = since; }
    else if (phase === 'InProgress' && startAt + dt * speed > G.duration + 20) { past.unshift({ id: 7000000101 + round, date: began || now(), G }); phase = 'EndOfGame'; since = now(); }
    else if (phase === 'EndOfGame' && dt > 45) { round += 1; G = generateGame(4242 + round * 13, { meChamp: ['Syndra', 'Orianna', 'Ahri'][round % 3], ...as }); phase = 'ChampSelect'; since = now(); }
    return (now() - since) / 1000;
  };
  const session = (dt) => {
    const step = Math.min(10, Math.floor(dt / (draftSeconds / 12))); const order = [1, 6, 7, 2, 4, 8, 9, 5, 3, 10]; // ordre de sélection ; « moi » = 3 (milieu)
    const shown = new Set(order.slice(0, step));
    const pl = (p) => ({ cellId: p.id - 1, championId: shown.has(p.id) ? p.key : 0, championPickIntent: 0, assignedPosition: p.team === 100 ? p.role.toLowerCase() : '', team: p.team / 100 });
    return {
      localPlayerCellId: G.me.id - 1, isCustomGame: false, queueId: 420, myTeam: G.parts.slice(0, 5).map(pl), theirTeam: G.parts.slice(5).map(pl), bans: { myTeamBans: [], theirTeamBans: [], numBans: 10 },
      actions: [[238, 157, 122, 51, 16].map((championId, i) => ({ id: i, type: 'ban', completed: true, championId, actorCellId: i })), ...order.map((id, i) => [{ id: 10 + i, type: 'pick', actorCellId: id - 1, completed: i < step, isInProgress: i === step, championId: i < step ? G.parts[id - 1].key : 0 }])],
    };
  };
  const cache = new Map();
  const route = (method, p, body, q) => {
    const dt = tick();
    if (p === '/liveclientdata/allgamedata') return phase === 'InProgress' ? toLive(G, Math.min(startAt + dt * speed, G.duration), mode) : undefined;
    if (p === '/lol-gameflow/v1/gameflow-phase') return phase;
    if (p === '/lol-gameflow/v1/session') return { phase, gameData: { gameId: 7000000101 + round, isCustomGame: false } };
    if (p === '/lol-champ-select/v1/session') return phase === 'ChampSelect' ? session(dt) : undefined;
    if (p === '/lol-summoner/v1/current-summoner') return { puuid: 'demo-moi', summonerId: 3, gameName: 'Moi' };
    if (p === '/lol-ranked/v1/current-ranked-stats') { const n = past.length; return { queues: [{ queueType: 'RANKED_SOLO_5x5', tier: 'EMERALD', division: 'IV', leaguePoints: 39 + (n - 20) * 18, wins: 50 + n, losses: 48 }] }; }
    if (p === '/lol-champion-mastery/v1/local-player/champion-mastery') return [{ championId: 103, championPoints: 184000 }, { championId: 134, championPoints: 61000 }, { championId: 61, championPoints: 22000 }];
    if (p === '/lol-perks/v1/recommended-champion-positions') return Object.fromEntries(Object.entries(POOL).flatMap(([r, l]) => l.map((c) => [c[1], { recommendedPositions: [r] }])));
    if (p.startsWith('/lol-perks/v1/recommended-pages/')) return [{ primaryPerkStyleId: 8100, secondaryPerkStyleId: 8200, perks: [8112, 8143, 8140, 8106, 8226, 8210, 5008, 5008, 5001].map((id) => ({ id })) }];
    if (p === '/lol-perks/v1/pages') { if (method === 'POST') { runes.push({ ...body, id: runes.length + 1, isDeletable: true }); return runes.at(-1); } return runes; }
    if (/^\/lol-perks\/v1\/pages\/\d+$/.test(p) && method === 'DELETE') { runes.splice(runes.findIndex((r) => r.id === Number(p.split('/').pop())), 1); return null; }
    if (p === '/lol-match-history/v1/products/lol/current-summoner/matches') return { games: { games: past.slice(Number(q.get('begIndex')) || 0, (Number(q.get('endIndex')) || 19) + 1).map((m) => { const g = toLcuGame(m.G, m.id, m.date); return { ...g, participants: g.participants.filter((x) => x.participantId === m.G.me.id) }; }) } };
    const g = p.match(/^\/lol-match-history\/v1\/(games|game-timelines)\/(\d+)$/);
    if (g) { const m = past.find((x) => x.id === Number(g[2])); return m && (g[1] === 'games' ? toLcuGame(m.G, m.id, m.date) : toLcuTimeline(m.G, process.env.FAILLE_SIM_RICH !== '0')); }
    const v5 = p.match(/^\/lol\/match\/v5\/matches\/[A-Z0-9]+_(\d+)\/timeline$/);
    if (v5) { const m = past.find((x) => x.id === Number(v5[1])); if (m) return { info: toLcuTimeline(m.G, true, true) }; }
    const v5m = p.match(/^\/lol\/match\/v5\/matches\/[A-Z0-9]+_(\d+)$/); const own = v5m && past.find((x) => x.id === Number(v5m[1]));
    if (own) return { info: { participants: own.G.at(own.G.duration).map((x) => ({ participantId: x.p.id, totalHealsOnTeammates: x.p.kind === 's' ? Math.round(x.gold * 0.8) : 0, totalDamageShieldedOnTeammates: x.p.kind === 's' ? Math.round(x.gold * 0.5) : 0 })) } };
    // API publique
    // Mains fictifs : le joueur « main-<champion>-<n> » joue presque toujours ce champion.
    const pool = Object.values(POOL).flat(); const roleOf = (k) => Object.keys(POOL).find((r) => POOL[r].some((c) => c[1] === k));
    if (p.startsWith('/lol/league/v4/')) return { entries: p.includes('challenger') ? pool.flatMap((c, i) => Array.from({ length: 5 }, (_, n) => ({ puuid: `main-${c[1]}-${n}`, leaguePoints: 2000 - n * 90 - i }))) : [] };
    const top = p.match(/by-puuid\/main-(\d+)-(\d+)\/top$/); if (top) return [{ championId: Number(top[1]), championPoints: 900000 - Number(top[2]) * 50000 }, { championId: 1, championPoints: 20000 }];
    const mid = p.match(/by-puuid\/main-(\d+)-(\d+)\/ids$/); if (mid) return Array.from({ length: 12 }, (_, n) => `EUW1_9${mid[1].padStart(4, '0')}${mid[2]}${String(n).padStart(2, '0')}`);
    const mm = p.match(/^\/lol\/match\/v5\/matches\/(EUW1_9(\d{4})(\d)(\d\d))(\/timeline)?$/);
    if (mm) {
      const k = Number(mm[2]); const role = roleOf(k); const G2 = generateGame(Number(`${k}${mm[3]}${mm[4]}`), { patch: process.env.FAILLE_SIM_PATCH || patch, minutes: 30, meRole: role, meChamp: POOL[role].find((c) => c[1] === k)[0] });
      if (!mm[5]) { const r = toMatchV5(G2, mm[1]); r.info.participants.forEach((x, i) => { x.participantId = i + 1; x.puuid = i + 1 === G2.me.id ? `main-${k}-${mm[3]}` : `x${i}`; }); return r; }
      const t = toLcuTimeline(G2); t.frames[1].events.push(...[1, 2, 3, 1, 1, 4, 1, 3, 1, 3, 4, 3, 3].map((skillSlot, i) => ({ type: 'SKILL_LEVEL_UP', participantId: G2.me.id, skillSlot, timestamp: 60000 + i, levelUpType: 'NORMAL' }))); return { info: t };
    }
    if (/item-sets\/\d+\/sets$/.test(p)) { if (method === 'PUT') { itemSets.itemSets = body.itemSets; return null; } return itemSets; }
    if (p.startsWith('/lol/league-exp/')) return Array.from({ length: 40 }, (_, i) => ({ puuid: `p${p.length}${i}${Math.random().toString(36).slice(2, 7)}` }));
    if (/\/by-puuid\/.+\/ids$/.test(p)) return Array.from({ length: 10 }, () => `EUW1_${Math.floor(Math.random() * 1e6)}`);
    const m5 = p.match(/^\/lol\/match\/v5\/matches\/EUW1_(\d+)$/);
    if (m5) { const id = Number(m5[1]); if (!cache.has(id)) cache.set(id, toMatchV5(generateGame(id, { patch: process.env.FAILLE_SIM_PATCH || patch, minutes: 27 }), `EUW1_${id}`)); const r = cache.get(id); cache.delete(id); return r; }
    return undefined;
  };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const out = route(req.method, new URL(req.url, 'http://x').pathname, raw ? JSON.parse(raw) : null, new URL(req.url, 'http://x').searchParams);
    res.writeHead(out === undefined ? 404 : 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out === undefined ? { httpStatus: 404 } : out));
  });
  return { server, runes, itemSets, get phase() { return phase; }, get game() { return G; }, skip(to) { phase = to; since = now(); } };
}

export async function startDemo(opts = {}) {
  const sim = createSimulator({ speed: Number(process.env.FAILLE_SIM_SPEED) || 6, draftSeconds: Number(process.env.FAILLE_SIM_DRAFT) || 60, startAt: Number(process.env.FAILLE_SIM_START) || 200, mode: process.env.FAILLE_SIM_MODE || 'PRACTICETOOL', ...opts });
  await new Promise((r) => sim.server.listen(opts.port || 0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sim.server.address().port}`;
  Object.assign(process.env, { FAILLE_LIVE_URL: url, FAILLE_LCU_URL: url, FAILLE_RIOT_URL: url });
  return { ...sim, url, sim };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startDemo({ port: 2998 });
  console.log(`Simulateur prêt sur ${url}\nEssaie : ${url}/liveclientdata/allgamedata`);
}
