import { readFileSync } from 'node:fs';

const CONFIG = JSON.parse(readFileSync(new URL('../data/objectives.json', import.meta.url), 'utf8'));
export const DRAKES = { Fire: 'infernal', Earth: 'des montagnes', Water: 'des océans', Air: 'des nuages', Hextech: 'hextech', Chemtech: 'techno-chimique', Elder: 'ancestral' };

export const rulesFor = (mode) => (['CLASSIC', 'PRACTICETOOL'].includes(mode) ? CONFIG.CLASSIC : CONFIG[mode] || null);

/**
 * Calcule l'état des objectifs à l'instant `now`.
 * @param events [{ t, type: 'dragon'|'baron'|'herald'|'grub'|'inhib', team, sub, id }] triés par temps
 */
export function objectiveState(events, now, mode = 'CLASSIC') {
  const R = rulesFor(mode);
  if (!R) return [];
  const past = events.filter((e) => e.t <= now);
  const of = (type) => past.filter((e) => e.type === type);
  const out = [];
  const add = (key, name, pit, at, extra = {}) => {
    const gone = extra.done || (extra.despawn && now >= extra.despawn);
    out.push({ key, name, pit, at, in: at - now, state: gone ? 'gone' : now >= at ? 'up' : 'soon', ...extra });
  };

  if (R.dragon) {
    const d = of('dragon');
    const elem = d.filter((e) => e.sub !== 'Elder');
    const count = {};
    for (const e of elem) count[e.team] = (count[e.team] || 0) + 1;
    const last = d.at(-1);
    const soul = Object.keys(count).find((t) => R.dragon.soulAt && count[t] >= R.dragon.soulAt) || null;
    const maxed = R.dragon.maxElemental && elem.length >= R.dragon.maxElemental;
    let at = R.dragon.first; let elder = false;
    if (last?.sub === 'Elder' || soul) { elder = true; at = last.t + R.dragon.elder; }
    else if (maxed) { elder = true; at = Math.max(R.dragon.elderFirst, last.t); }
    else if (last) at = last.t + R.dragon.respawn;
    add(elder ? 'elder' : 'dragon', elder ? 'Dragon ancestral' : 'Dragon', 'bot', at, {
      count, soul, soulPoint: elder ? [] : Object.keys(count).filter((t) => R.dragon.soulAt && count[t] === R.dragon.soulAt - 1),
    });
  }
  if (R.grubs) {
    const g = of('grub');
    add('grubs', 'Larves du Néant', 'top', R.grubs.first, { despawn: R.grubs.despawn, done: g.length >= R.grubs.count, taken: g.length });
  }
  if (R.herald) add('herald', 'Héraut', 'top', R.herald.first, { despawn: R.herald.despawn, done: of('herald').length > 0 });
  if (R.baron) {
    const b = of('baron').at(-1);
    add('baron', 'Baron Nashor', 'top', b ? b.t + R.baron.respawn : R.baron.first, { buff: b && now - b.t < R.baron.buff ? { team: b.team, left: R.baron.buff - (now - b.t) } : null });
  }
  return out;
}

export const inhibRespawn = (mode) => rulesFor(mode)?.inhib?.respawn ?? 300;
