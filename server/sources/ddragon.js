import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson } from '../util.js';
import { readKit } from '../engine/comp.js';

const BASE = process.env.DDRAGON_BASE || 'https://ddragon.leagueoflegends.com';
const LANG = 'fr_FR';
const strip = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');

/** Données statiques officielles (champions, objets, sorts, runes), mises en cache par patch. */
export class DataDragon {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'ddragon');
    this.ready = false;
    this.version = null;
    this.error = null;
    this.champions = {}; this.byKey = {}; this.byLower = {}; this.items = {}; this.summoners = {}; this.runes = {}; this.runeTrees = [];
  }

  async #json(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res.json();
  }

  async load() {
    try {
      let version;
      try { version = (await this.#json(`${BASE}/api/versions.json`))[0]; } catch (e) {
        // Hors ligne : on reprend le dernier patch en cache.
        const cached = fs.existsSync(this.dir) ? fs.readdirSync(this.dir).filter((d) => /^\d/.test(d)) : [];
        version = cached.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
        if (!version) throw e;
      }
      if (this.ready && version === this.version) return;
      if (!/^[\d.]+$/.test(version)) throw new Error('Version Data Dragon inattendue');
      const get = async (name) => {
        const file = path.join(this.dir, version, `${name}.json`);
        const hit = readJson(file);
        if (hit) return hit;
        const data = await this.#json(`${BASE}/cdn/${version}/data/${LANG}/${name}.json`);
        writeJson(file, data);
        return data;
      };
      const [champs, items, summs, runes] = await Promise.all(['champion', 'item', 'summoner', 'runesReforged'].map(get));
      this.version = version;
      this.index(champs.data, items.data, summs.data, runes);
      this.ready = true; this.error = null;
    } catch (e) { this.error = e.message; }
  }

  index(champs, items, summs, runes) {
    this.champions = champs;
    this.byKey = Object.fromEntries(Object.values(champs).map((c) => [Number(c.key), c]));
    this.byLower = Object.fromEntries(Object.values(champs).flatMap((c) => [[c.id.toLowerCase(), c], [c.name.toLowerCase(), c]]));
    this.items = Object.fromEntries(Object.entries(items).map(([id, it]) => {
      const text = strip(it.description || '');
      const m = text.match(/\+\s*(\d+)\s*(?:accélération de sort d['’]invocateur|summoner spell haste)/i);
      return [Number(id), {
        id: Number(id), name: it.name, total: it.gold.total, tags: it.tags || [], stats: it.stats || {}, text,
        sr: Boolean(it.maps?.['11']) && it.gold.purchasable,
        boots: (it.tags || []).includes('Boots'),
        legendary: Number(id) < 10000 && Boolean(it.maps?.['11']) && it.gold.purchasable && !it.into?.length && it.gold.total >= 1800 && !(it.tags || []).includes('Boots'),
        summonerHaste: m ? Number(m[1]) : 0,
      }];
    }));
    this.summoners = summs;
    this.runeTrees = runes;
    this.runes = {};
    for (const t of runes) {
      this.runes[t.id] = { id: t.id, name: t.name, icon: t.icon, tree: t.id };
      t.slots.forEach((s, slot) => s.runes.forEach((r) => { this.runes[r.id] = { id: r.id, name: r.name, icon: r.icon, tree: t.id, keystone: slot === 0, text: strip(r.shortDesc) }; }));
    }
    const cosmic = this.runes[8347]?.text.match(/\+\s*(\d+)/);
    this.cosmicHaste = cosmic ? Number(cosmic[1]) : 18;
  }

  champ(idOrKey) {
    if (idOrKey === undefined || idOrKey === null) return null;
    return this.byKey[Number(idOrKey)] || this.byLower[String(idOrKey).toLowerCase()] || null;
  }

  champRef(idOrKey) {
    const c = this.champ(idOrKey);
    return c ? { key: Number(c.key), id: c.id, name: c.name } : null;
  }

  /** "GeneratedTip_SummonerSpell_SummonerFlash_DisplayName" → { key:'SummonerFlash', name, cooldown } */
  summoner(raw) {
    const text = String(raw || '');
    if (/^\d+$/.test(text)) {
      const e = Object.entries(this.summoners).find(([, s]) => s.key === text);
      return e ? { key: e[0], name: e[1].name, cooldown: e[1].cooldown[0] } : null;
    }
    const hit = Object.keys(this.summoners).filter((k) => text.includes(k)).sort((a, b) => b.length - a.length)[0];
    if (hit) return { key: hit, name: this.summoners[hit].name, cooldown: this.summoners[hit].cooldown[0] };
    // Variantes améliorées en partie (châtiment de jungle, téléportation débridée).
    for (const base of ['Smite', 'Teleport']) {
      const s = this.summoners[`Summoner${base}`];
      if (s && text.includes(base)) return { key: `Summoner${base}`, name: s.name, cooldown: s.cooldown[0] };
    }
    return null;
  }

  async #champFile(c) {
    const file = path.join(this.dir, this.version, 'champion', `${c.id}.json`);
    const hit = readJson(file); if (hit) return hit.data[c.id];
    const data = await this.#json(`${BASE}/cdn/${this.version}/data/${LANG}/champion/${c.id}.json`);
    writeJson(file, data);
    return data.data[c.id];
  }

  /** Contrôles et déplacements repérés dans les descriptions officielles des compétences. */
  async kits(champs) {
    this.kitCache ??= {};
    await Promise.all(champs.map(async (c) => { this.kitCache[c.id] ??= await this.#champFile(c).then((d) => readKit(d.spells)).catch(() => undefined); c.kit = this.kitCache[c.id]; }));
    return this.kitCache;
  }

  /** Délais de base publics de l'ultime : une donnée statique, connue avant la partie. */
  async ultimate(id) {
    const c = this.champ(id);
    if (!c) return null;
    const r = (await this.#champFile(c))?.spells?.[3];
    return r && r.cooldown[0] > 5 ? { champion: this.champRef(c.id), name: r.name, cooldowns: r.cooldown } : null;
  }

  /** Images servies depuis un cache disque local. */
  async image(rel) {
    if (!/^((champion|item|spell|perk)\/[\w./-]+|map\/map11)\.png$/i.test(rel) || rel.includes('..')) return null;
    const isPerk = rel.startsWith('perk/');
    const file = isPerk ? path.join(this.dir, 'perk', rel.slice(5)) : path.join(this.dir, this.version || 'x', 'img', rel);
    if (fs.existsSync(file)) return fs.promises.readFile(file);
    if (!this.version) return null;
    const url = isPerk ? `${BASE}/cdn/img/${rel.slice(5)}` : `${BASE}/cdn/${this.version}/img/${rel}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    return buf;
  }
}
