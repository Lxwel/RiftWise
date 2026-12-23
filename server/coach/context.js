import { objectiveState } from '../engine/objectives.js';
import { clamp, sum } from '../util.js';
import { respawnTime } from '../postgame/time.js';

export const EPIC = ['dragon', 'baron', 'herald', 'grub'];
export const PIT = { dragon: { x: 9866, y: 4414 }, baron: { x: 5007, y: 10471 }, herald: { x: 5007, y: 10471 }, grub: { x: 5007, y: 10471 } };
const BASE = { 100: { x: 700, y: 700 }, 200: { x: 14100, y: 14100 } };
export const dist = (a, b) => (a?.x === undefined || b?.x === undefined ? Infinity : Math.hypot(a.x - b.x, a.y - b.y));

/** Profondeur côté adverse : 0 dans sa base, 1 dans la base ennemie, 0,5 sur la rivière. */
export const depth = (p, team) => { const d = (p.x + p.y) / 29600; return team === 100 ? d : 1 - d; };

export function zone(p, team) {
  if (p?.x === undefined) return null;
  const d = depth(p, team); const diag = p.y - p.x;
  if (d < 0.16) return 'dans ta base'; if (d > 0.84) return 'dans la base adverse';
  const side = d < 0.46 ? 'côté allié' : d > 0.54 ? 'côté adverse' : null;
  if (Math.abs(diag) < 1500) return side ? `voie du milieu, ${side}` : 'milieu de la carte';
  const edge = diag > 0 ? p.x < 2600 || p.y > 12200 : p.y < 2600 || p.x > 12200;
  if (edge) return `voie du ${diag > 0 ? 'haut' : 'bas'}${side ? `, ${side}` : ''}`;
  if (!side) return `rivière du ${diag > 0 ? 'haut' : 'bas'}`;
  return `jungle ${d < 0.46 ? 'alliée' : 'adverse'}, ${diag > 0 ? 'haut' : 'bas'} de la carte`;
}

/**
 * Contexte d'une partie. Les positions viennent d'un relevé par minute, affiné par les événements localisés
 * (un kill fixe le tueur et la victime, une mort ramène à la fontaine). `gap` = secondes jusqu'au point sûr le plus proche.
 */
export function buildContext(M) {
  const me = M.parts.find((p) => p.id === M.me);
  const allies = M.parts.filter((p) => p.team === me.team); const foes = M.parts.filter((p) => p.team !== me.team);
  const opp = foes.find((p) => p.role && p.role === me.role) || null;
  const byId = Object.fromEntries(M.parts.map((p) => [p.id, p]));
  const kills = M.events.filter((e) => e.type === 'kill');

  const frameAt = (t) => { let f = M.frames[0]; for (const x of M.frames) { if (x.t > t) break; f = x; } return f; };
  const at = (t, id, k) => {
    const a = frameAt(t); const b = M.frames.find((x) => x.t > t) || a; const va = a.p[id]?.[k]; const vb = b.p[id]?.[k];
    return va === undefined || vb === undefined || a === b ? va ?? vb : va + (vb - va) * clamp((t - a.t) / (b.t - a.t), 0, 1);
  };
  const deathsOf = Object.fromEntries(M.parts.map((p) => [p.id, kills.filter((k) => k.victim === p.id).map((k) => ({ from: k.t, to: k.t + respawnTime(at(k.t, p.id, 'level'), k.t) }))]));
  const aliveAt = (id, t) => !deathsOf[id].some((d) => t >= d.from && t < d.to);
  const alive = (list, t) => list.filter((p) => aliveAt(p.id, t)).length;

  const anchors = Object.fromEntries(M.parts.map((p) => [p.id, []]));
  if (M.hasPositions) {
    for (const f of M.frames) for (const p of M.parts) { const v = f.p[p.id]; if (v?.x !== undefined) anchors[p.id].push({ t: f.t, x: v.x, y: v.y }); }
    for (const e of M.events) if (e.x && ['kill', ...EPIC].includes(e.type)) for (const id of [e.killer, e.victim].filter(Boolean)) anchors[id]?.push({ t: e.t, x: e.x, y: e.y });
    for (const p of M.parts) for (const d of deathsOf[p.id]) anchors[p.id].push({ t: d.to, ...BASE[p.team] });
    for (const l of Object.values(anchors)) l.sort((a, b) => a.t - b.t);
  }
  const posAt = (id, t) => {
    const l = anchors[id]; if (!l.length) return null;
    let i = l.findIndex((a) => a.t > t); if (i === -1) i = l.length; const a = l[i - 1] || l[0]; const b = l[i] || a;
    const r = b.t === a.t ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1);
    return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, gap: Math.min(Math.abs(t - a.t), Math.abs(b.t - t)) };
  };
  /** Joueurs vivants à portée. `sure` : part des positions connues à moins de 20 s près. */
  const near = (list, p, t, radius = 2600) => {
    if (!M.hasPositions || p?.x === undefined) return null;
    const l = list.filter((x) => aliveAt(x.id, t)).map((x) => ({ p: x, pos: posAt(x.id, t) })).filter((x) => x.pos);
    return { ids: l.filter((x) => dist(x.pos, p) < radius).map((x) => x.p.id), sure: l.length ? l.filter((x) => x.pos.gap <= 20).length / l.length : 0 };
  };

  const buys = M.events.filter((e) => e.type === 'buy'); const wards = M.events.filter((e) => e.type === 'ward');
  const cur = (t) => { // or en poche : enregistrement en direct (10 s) si disponible, sinon relevé de la minute précédente
    const s = M.wallet?.filter((w) => w.t <= t).at(-1);
    return s && t - s.t < 25 ? s.gold : frameAt(t).p[me.id]?.cur;
  };
  /** Passages à la boutique : achats regroupés. */
  const shops = [];
  for (const b of buys.filter((e) => e.who === me.id && e.t > 40)) {
    const last = shops.at(-1);
    if (last && b.t - last.end < 30) { last.end = b.t; last.items.push(b.item); } else shops.push({ t: b.t, end: b.t, items: [b.item] });
  }
  for (const s of shops) { s.held = cur(s.t - 1); s.afterDeath = deathsOf[me.id].some((d) => s.t >= d.from - 2 && s.t <= d.to + 25); }

  return {
    M, me, opp, allies, foes, byId, kills, at, frameAt, deathsOf, aliveAt, alive, posAt, near, cur, shops, buys, wards,
    has: { positions: M.hasPositions, buys: buys.length > 0, wards: wards.length > 0, wallet: cur(300) !== undefined, damage: foes.some((p) => p.dmg > 0) },
    mine: (e) => e.team === me.team, name: (id) => byId[id]?.champ.name || 'une tour ou des sbires',
    objectives: (t) => objectiveState(M.events, t, M.mode), income: () => sum(M.frames.slice(-1), (f) => (f.p[me.id]?.gold || me.gold || 0) - 500) / Math.max(1, M.duration / 60),
  };
}
