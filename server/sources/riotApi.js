import { sleep } from '../util.js';
import { REGION_OF } from '../settings.js';

/** API publique Riot (clé requise), avec respect des limites de débit d'une clé de développement. */
export class RiotApi {
  constructor(settings) { this.settings = settings; this.calls = []; }

  async #slot(signal) {
    for (;;) {
      if (signal?.aborted) throw new Error('Arrêté');
      const now = Date.now();
      this.calls = this.calls.filter((t) => now - t < 121000);
      const lastSecond = this.calls.filter((t) => now - t < 1050).length;
      const fast = Boolean(process.env.FAILLE_RIOT_URL);
      if (fast || (this.calls.length < 98 && lastSecond < 18)) { this.calls.push(now); return; }
      await sleep(this.calls.length >= 98 ? Math.max(200, 121000 - (now - this.calls[0])) : 120, signal);
    }
  }

  async get(scope, endpoint, signal) {
    const { platform, riotKey } = this.settings.value;
    // Une clé refusée n'est pas réessayée : insister peut faire bloquer l'accès par Riot.
    if (this.rejected && this.rejected === riotKey) throw Object.assign(new Error('Clé Riot refusée ou expirée (une clé de développement dure 24 h).'), { status: 403 });
    const host = scope === 'region' ? REGION_OF[platform] : platform;
    const base = process.env.FAILLE_RIOT_URL || `https://${host}.api.riotgames.com`;
    for (let attempt = 0; attempt < 5; attempt++) {
      await this.#slot(signal);
      const res = await fetch(base + endpoint, { headers: { 'X-Riot-Token': riotKey }, signal });
      if (res.ok) return res.json();
      if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 5) * 1000, signal); continue; }
      if (res.status >= 500) { await sleep(1000 * (attempt + 1), signal); continue; }
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) this.rejected = riotKey;
      const err = new Error(res.status === 401 || res.status === 403 ? 'Clé Riot refusée ou expirée (une clé de développement dure 24 h).' : `API Riot : HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    throw new Error('API Riot indisponible après plusieurs essais.');
  }
}
