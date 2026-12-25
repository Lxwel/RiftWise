import { ROLES } from './meta.js';
import { isMagic } from './comp.js';
import { clamp, sum } from '../util.js';

export const ROLE_LABEL = { top: 'haut', jungle: 'jungle', middle: 'milieu', bottom: 'bas', utility: 'support' };
const logit = (p) => Math.log(p / (1 - p));
/** Moyenne bayésienne : 3 victoires sur 3 ne valent pas 100 %. `k` = poids (en parties) de l'a priori. */
export const shrink = ([g, w] = [0, 0], prior = 0.5, k = 100) => (w + prior * k) / (g + k);

// Champions dont le kit repose nettement sur les soins : sert seulement à signaler l'intérêt de l'anti-soin.
const HEALERS = new Set(['Aatrox', 'Soraka', 'Vladimir', 'Yuumi', 'Sylas', 'Fiora', 'Illaoi', 'DrMundo', 'Swain', 'Warwick', 'Briar', 'Sona', 'Nami', 'Olaf', 'Fiddlesticks', 'Kayn', 'Samira', 'Zac', 'Senna', 'Milio']);
const ANTIHEAL = /hémorragie/i;

const profile = (c) => ({
  magic: isMagic(c), physical: !isMagic(c),
  front: c.tags.includes('Tank') || (c.tags.includes('Fighter') && c.info.defense >= 5), tank: c.tags[0] === 'Tank',
});

/** Probabilité d'un champion à chaque poste : statistiques locales, sinon client Riot, sinon type de champion. */
export function roleOdds(champ, meta, positions) {
  const share = meta.roleShare(Number(champ.key));
  if (share) return Object.fromEntries(ROLES.map((r) => [r, share[r] + 0.01]));
  const rec = positions?.[champ.key]?.recommendedPositions?.map((p) => p.toLowerCase());
  if (rec?.length) return Object.fromEntries(ROLES.map((r) => [r, rec.includes(r) ? 1 / (rec.indexOf(r) + 1) : 0.02]));
  const t = champ.tags;
  return {
    top: t.includes('Fighter') ? 0.6 : t.includes('Tank') ? 0.4 : 0.08, jungle: t.includes('Fighter') || t.includes('Assassin') ? 0.35 : 0.1,
    middle: t.includes('Mage') || t.includes('Assassin') ? 0.6 : 0.08, bottom: t.includes('Marksman') ? 0.9 : 0.03, utility: t.includes('Support') ? 0.9 : t.includes('Tank') ? 0.25 : 0.04,
  };
}

/** Attribue les postes adverses (inconnus en sélection) en maximisant la vraisemblance de l'équipe entière. */
export function assignRoles(champs, meta, positions) {
  const odds = champs.map((c) => roleOdds(c, meta, positions));
  let best = null;
  const walk = (i, used, score, acc) => {
    if (i === champs.length) { if (!best || score > best.score) best = { score, acc: [...acc] }; return; }
    for (const r of ROLES) if (!used.has(r)) { used.add(r); acc.push(r); walk(i + 1, used, score + Math.log(odds[i][r]), acc); acc.pop(); used.delete(r); }
  };
  walk(0, new Set(), 0, []);
  return best?.acc || [];
}

/** Session du client → brouillon simplifié. Les pseudos ne sont jamais lus : l'anonymat de la sélection est préservé. */
export function parseSession(s, dd, meta, positions) {
  const mine = s.myTeam.find((p) => p.cellId === s.localPlayerCellId);
  const pick = (p) => p.championId || p.championPickIntent || 0;
  const actions = (s.actions || []).flat();
  const locked = new Set(actions.filter((a) => a.type === 'pick' && a.completed).map((a) => a.actorCellId));
  const role = (p) => (ROLES.includes(p.assignedPosition?.toLowerCase()) ? p.assignedPosition.toLowerCase() : null);
  const allies = s.myTeam.map((p) => ({ cell: p.cellId, me: p === mine, role: role(p), champ: dd.champRef(pick(p)), locked: locked.has(p.cellId) }));
  const enemies = s.theirTeam.map((p) => ({ cell: p.cellId, champ: dd.champRef(p.championId), locked: locked.has(p.cellId), role: null }));
  const known = enemies.filter((e) => e.champ);
  assignRoles(known.map((e) => dd.champ(e.champ.key)), meta, positions).forEach((r, i) => { known[i].role = r; });
  const bans = [...new Set([...(s.bans?.myTeamBans || []), ...(s.bans?.theirTeamBans || []), ...actions.filter((a) => a.type === 'ban' && a.completed).map((a) => a.championId)])].filter((b) => b > 0);
  const current = actions.find((a) => a.isInProgress && a.actorCellId === s.localPlayerCellId);
  // Cases 0 à 4 : côté bleu, 5 à 9 : côté rouge.
  const team = Number.isInteger(s.localPlayerCellId) && s.localPlayerCellId >= 0 && !s.isCustomGame ? (s.localPlayerCellId < 5 ? 'ORDER' : 'CHAOS') : null;
  return { team, myRole: (mine && role(mine)) || null, me: allies.find((a) => a.me) || null, allies, enemies, bans: bans.map((b) => dd.champRef(b)).filter(Boolean), myTurn: current?.type || null, custom: Boolean(s.isCustomGame) };
}

/** Classe les champions disponibles et explique chaque note. */
export function suggest(draft, role, dd, meta, { positions, mastery = [], limit = 8 } = {}) {
  const taken = new Set([...draft.bans, ...draft.enemies.map((e) => e.champ), ...draft.allies.filter((a) => !a.me).map((a) => a.champ)].filter(Boolean).map((c) => c.key));
  const allies = draft.allies.filter((a) => a.champ && !a.me); const enemies = draft.enemies.filter((e) => e.champ);
  const allyP = allies.map((a) => profile(dd.champ(a.champ.key)));
  const phys = allyP.filter((p) => p.physical).length; const magic = allyP.filter((p) => p.magic).length;
  const needFront = allies.length >= 2 && !allyP.some((p) => p.front);
  const points = Object.fromEntries((mastery || []).map((m) => [m.championId, m.championPoints]));
  const total = meta.roleTotal(role);
  const enough = total >= 400;

  const list = [];
  for (const c of Object.values(dd.champions)) {
    const key = Number(c.key);
    if (taken.has(key)) continue;
    const s = meta.champ(role, key);
    const share = enough ? (s?.g || 0) / total : 0;
    if (enough ? (s?.g || 0) < 15 && !(points[key] > 30000 && s?.g) : roleOdds(c, meta, positions)[role] < 0.3) continue;

    const reasons = []; const p = profile(c);
    const base = s ? shrink([s.g, s.w], 0.5, 150) : 0.5;
    let x = logit(base);
    if (s) {
      for (const e of enemies) {
        const cell = s.vs[`${e.role}:${e.champ.key}`];
        if (!cell) continue;
        const lane = e.role === role || (['bottom', 'utility'].includes(role) && ['bottom', 'utility'].includes(e.role));
        const d = (logit(shrink(cell, base, lane ? 60 : 150)) - logit(base)) * (lane ? 0.8 : 0.3);
        x += d;
        if (Math.abs(d) > 0.02) reasons.push({ kind: d > 0 ? 'counter' : 'risk', text: `${d > 0 ? 'bon' : 'difficile'} contre ${e.champ.name}`, n: cell[0], delta: d });
      }
      for (const a of allies) {
        const cell = a.role && s.with[`${a.role}:${a.champ.key}`];
        if (!cell) continue;
        const duo = (role === 'bottom' && a.role === 'utility') || (role === 'utility' && a.role === 'bottom') || (role === 'jungle' && a.role === 'middle') || (role === 'middle' && a.role === 'jungle');
        const d = (logit(shrink(cell, base, duo ? 60 : 150)) - logit(base)) * (duo ? 0.6 : 0.3);
        x += d;
        if (Math.abs(d) > 0.02) reasons.push({ kind: d > 0 ? 'synergy' : 'risk', text: `${d > 0 ? 'fonctionne' : 'fonctionne mal'} avec ${a.champ.name}`, n: cell[0], delta: d });
      }
    }
    const rule = (text, d) => { x += d; reasons.push({ kind: d > 0 ? 'comp' : 'risk', text, delta: d }); };
    if (phys >= 3 && p.magic) rule('apporte des dégâts magiques', 0.06);
    if (magic >= 3 && p.physical) rule('apporte des dégâts physiques', 0.06);
    if (phys >= 3 && !magic && p.physical && allies.length >= 3) rule('équipe presque sans dégâts magiques', -0.05);
    if (needFront && p.front) rule('apporte une première ligne', 0.06);
    const pts = points[key] || 0;
    if (pts >= 10000) rule(`tu le joues (${Math.round(pts / 1000)}k points de maîtrise)`, clamp(Math.log10(pts / 10000) * 0.08 + 0.05, 0.05, 0.2));
    list.push({ champ: dd.champRef(key), score: x, winrate: s ? base : null, games: s?.g || 0, share, reasons: reasons.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4) });
  }
  return { withStats: enough, sample: meta.data.matches, picks: list.sort((a, b) => b.score - a.score).slice(0, limit) };
}

/** Besoins défensifs et offensifs déduits de la composition adverse. */
export function needs(enemies, dd) {
  const list = enemies.filter((e) => e.champ).map((e) => dd.champ(e.champ.key));
  if (!list.length) return [];
  const names = (f) => list.filter(f).map((c) => c.name);
  const out = [];
  const phys = names((c) => profile(c).physical); const mag = names((c) => profile(c).magic); const tanks = names((c) => profile(c).front); const heal = names((c) => HEALERS.has(c.id));
  if (phys.length >= 3) out.push({ key: 'armor', label: 'Armure', why: `dégâts physiques : ${phys.join(', ')}`, match: (i) => i.tags.includes('Armor') });
  if (mag.length >= 2) out.push({ key: 'mr', label: 'Résistance magique', why: `dégâts magiques : ${mag.join(', ')}`, match: (i) => i.tags.includes('SpellBlock') || i.tags.includes('MagicResist') });
  if (tanks.length >= 2) out.push({ key: 'pen', label: 'Pénétration', why: `cibles résistantes : ${tanks.join(', ')}`, match: (i) => i.tags.includes('ArmorPenetration') || i.tags.includes('MagicPenetration') });
  if (heal.length) out.push({ key: 'heal', label: 'Anti-soin', why: `soins importants : ${heal.join(', ')}`, match: (i) => ANTIHEAL.test(i.text) });
  return out;
}

const fitsClass = (item, c) => {
  const t = item.tags; const main = c.tags[0]; const magic = profile(c).magic;
  if (main === 'Tank') return t.includes('Health');
  if (main === 'Support' && !magic) return t.includes('Health') || t.includes('Aura');
  return magic ? t.includes('SpellDamage') : t.includes('Damage') || t.includes('CriticalStrike') || t.includes('AttackSpeed');
};

export function build(champKey, role, draft, dd, meta) {
  const c = dd.champ(champKey); const s = meta.champ(role, champKey);
  const base = s ? shrink([s.g, s.w], 0.5, 150) : 0.5;
  const rank = (map, min) => Object.entries(map || {}).filter(([, v]) => v[0] >= min).map(([id, v]) => ({ id, games: v[0], rate: v[0] / s.g, win: shrink(v, base, 80) }));
  const item = (x) => ({ id: Number(x.id), name: dd.items[x.id]?.name, total: dd.items[x.id]?.total, games: x.games, win: x.win, rate: x.rate });
  const stats = s && s.g >= 30;
  const items = stats ? rank(s.items, 5) : [];
  // Le cœur = les objets que presque tous achètent. Le winrate seul favoriserait les objets de fin de partie déjà gagnée.
  const core = [...items].sort((a, b) => b.rate - a.rate).slice(0, 3);
  const coreIds = new Set(core.map((x) => x.id));
  const situational = needs(draft.enemies, dd).map((n) => {
    const fromStats = items.filter((x) => !coreIds.has(x.id) && dd.items[x.id] && n.match(dd.items[x.id])).sort((a, b) => b.win - a.win).slice(0, 3).map(item);
    const generic = Object.values(dd.items).filter((i) => i.legendary && n.match(i) && fitsClass(i, c)).slice(0, 4).map((i) => ({ id: i.id, name: i.name, total: i.total }));
    return { key: n.key, label: n.label, why: n.why, covered: core.some((x) => n.match(dd.items[x.id])), items: fromStats.length ? fromStats : generic, fromStats: fromStats.length > 0 };
  }).filter((n) => n.items.length || n.covered);
  return {
    champ: dd.champRef(champKey), role, games: s?.g || 0, stats: Boolean(stats),
    core: core.map(item), boots: stats ? rank(s.boots, 5).sort((a, b) => b.rate - a.rate).slice(0, 2).map(item) : [],
    others: items.filter((x) => !coreIds.has(x.id) && x.games >= 8).sort((a, b) => b.win - a.win).slice(0, 4).map(item), situational,
    spells: stats ? rank(s.spells, 5).sort((a, b) => b.rate - a.rate).slice(0, 2).map((x) => ({ ids: x.id.split(',').map((i) => dd.summoner(i)).filter(Boolean), games: x.games, win: x.win })) : [],
    runes: stats ? rank(s.runes, 5).sort((a, b) => b.win - a.win).slice(0, 3).map((x) => {
      const [primary, secondary, ...perks] = x.id.split(',').map(Number);
      return { primary, secondary, perks, games: x.games, win: x.win, source: 'stats' };
    }) : [],
  };
}

/**
 * Champion à préparer. Une fois le tien validé, c'est toujours lui, même si tu avais cliqué sur une suggestion avant
 * ou si tu échanges avec un allié. Tant qu'il ne l'est pas : ta suggestion cliquée, sinon le champion que tu survoles.
 */
export function focusOf(choice, me, picks = []) {
  if (me?.locked && me.champ) return me.champ.key;
  return choice.champ || me?.champ?.key || picks[0]?.champ.key || null;
}

export function runesFromClient(pages) {
  return (pages || []).slice(0, 3).map((p) => ({ primary: p.primaryPerkStyleId, secondary: p.secondaryPerkStyleId, perks: p.perks.map((x) => x.id), source: 'riot' }));
}
