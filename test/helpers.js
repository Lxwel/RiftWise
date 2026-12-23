import { DataDragon } from '../server/sources/ddragon.js';
import { readFileSync } from 'node:fs';
/** Extrait réduit de Data Dragon : les tests tournent hors ligne. */
export function loadDd() {
  const f = JSON.parse(readFileSync(new URL('./fixtures/ddragon-mini.json', import.meta.url)));
  const dd = new DataDragon('/nonexistent'); dd.index(f.champions, f.items, f.summoners, f.runes); dd.version = f.version; dd.ready = true;
  return dd;
}
