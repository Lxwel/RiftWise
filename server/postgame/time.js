import { clamp } from '../util.js';

const RESPAWN = [10, 10, 12, 12, 14, 16, 20, 25, 28, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5];
/** Temps de réapparition estimé (niveau + durée de partie). */
export function respawnTime(level, t) {
  const base = RESPAWN[clamp(Math.floor(level || 1), 1, 18) - 1];
  const m = t / 60;
  const pct = m < 15 ? 0 : m < 30 ? Math.ceil(2 * (m - 15)) * 0.425 : m < 45 ? 12.75 + Math.ceil(2 * (m - 30)) * 0.3 : 21.75 + Math.ceil(2 * (m - 45)) * 1.45;
  return base * (1 + Math.min(50, pct) / 100);
}
