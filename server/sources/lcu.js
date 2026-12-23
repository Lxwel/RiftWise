import fs from 'node:fs';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { localRequest } from '../util.js';

const riotInstalls = () => {
  try { return JSON.parse(fs.readFileSync(path.join(process.env.ProgramData || 'C:\\ProgramData', 'Riot Games', 'RiotClientInstalls.json'), 'utf8')); } catch { return null; }
};

/** Ouvre League par le lanceur officiel de Riot, comme son raccourci du bureau. */
export function launchLeague() {
  if (process.platform !== 'win32') throw new Error('Le lancement de League n\'est prévu que sous Windows.');
  const i = riotInstalls();
  const exe = [i?.rc_default, i?.rc_live, 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe'].find((f) => f && /RiotClientServices\.exe$/i.test(f) && fs.existsSync(f));
  if (!exe) throw new Error('Client Riot introuvable. Lance League depuis ton raccourci habituel.');
  spawn(exe, ['--launch-product=league_of_legends', '--launch-patchline=live'], { detached: true, stdio: 'ignore' }).unref();
}

/** Emplacements possibles du lockfile écrit par le client League. */
function lockfileCandidates(custom) {
  const list = [custom].filter(Boolean);
  if (process.platform === 'win32') {
    for (const dir of Object.keys(riotInstalls()?.associated_client || {})) list.push(path.join(dir, 'lockfile'));
    for (const d of ['C', 'D', 'E', 'F']) list.push(`${d}:\\Riot Games\\League of Legends\\lockfile`);
  } else if (process.platform === 'darwin') {
    list.push('/Applications/League of Legends.app/Contents/LoL/lockfile');
  }
  return list;
}

/**
 * Client League (LCU). Lecture seule, à une exception près : l'enregistrement d'une page de runes,
 * déclenché par un clic. Aucun pick, ban ou acceptation de partie automatique.
 */
export class Lcu {
  constructor(settings) { this.settings = settings; this.conn = null; }

  #connect() {
    if (process.env.FAILLE_LCU_URL) return { base: process.env.FAILLE_LCU_URL, auth: 'riot:demo' };
    for (const f of lockfileCandidates(this.settings.value.lockfile)) {
      try {
        const file = fs.statSync(f).isDirectory() ? path.join(f, 'lockfile') : f;
        const [, , port, password, protocol] = fs.readFileSync(file, 'utf8').trim().split(':');
        if (/^\d+$/.test(port) && password) return { base: `${protocol === 'http' ? 'http' : 'https'}://127.0.0.1:${port}`, auth: `riot:${password}` };
      } catch { /* essai suivant */ }
    }
    return null;
  }

  async request(endpoint, opts = {}) {
    this.conn ??= this.#connect();
    if (!this.conn) throw new Error('Client League introuvable');
    try {
      return await localRequest(this.conn.base + endpoint, { ...opts, auth: this.conn.auth, timeout: opts.timeout || 4000 });
    } catch (e) {
      // Le port et le mot de passe changent à chaque lancement du client.
      if (!e.status || e.status === 401 || e.status === 403) this.conn = null;
      throw e;
    }
  }

  async get(endpoint) { try { return await this.request(endpoint); } catch { return null; } }

  phase() { return this.get('/lol-gameflow/v1/gameflow-phase'); }
  gameflow() { return this.get('/lol-gameflow/v1/session'); }
  champSelect() { return this.get('/lol-champ-select/v1/session'); }
  me() { return this.get('/lol-summoner/v1/current-summoner'); }
  ranked() { return this.get('/lol-ranked/v1/current-ranked-stats'); }
  mastery() { return this.get('/lol-champion-mastery/v1/local-player/champion-mastery'); }
  positions() { return this.get('/lol-perks/v1/recommended-champion-positions'); }
  recommendedRunes(champKey, role) {
    return this.get(`/lol-perks/v1/recommended-pages/champion/${Number(champKey)}/position/${encodeURIComponent(role)}/map/11`);
  }
  async history(count = 20, from = 0) {
    const r = await this.get(`/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=${from}&endIndex=${from + count - 1}`);
    return r?.games?.games || null;
  }
  game(id) { return this.get(`/lol-match-history/v1/games/${Number(id)}`); }
  timeline(id) { return this.get(`/lol-match-history/v1/game-timelines/${Number(id)}`); }

  /** Ajoute les objets dans la boutique du jeu. Les ensembles existants du joueur sont relus et conservés tels quels. */
  async applyItems({ champ, name, blocks }) {
    const me = await this.me(); if (!me?.summonerId) throw new Error('Client League introuvable');
    const url = `/lol-item-sets/v1/item-sets/${me.summonerId}/sets`; const cur = await this.request(url);
    if (!Array.isArray(cur?.itemSets)) throw new Error('Ensembles d\'objets illisibles : rien n\'a été modifié.');
    const set = { uid: crypto.randomUUID(), title: `Riftwise ${name}`.slice(0, 60), type: 'custom', map: 'any', mode: 'any', sortrank: 0, startedFrom: 'blank', associatedChampions: [champ], associatedMaps: [11], preferredItemSlots: [],
      blocks: blocks.map((b) => ({ type: b.title, hideIfSummonerSpell: '', showIfSummonerSpell: '', items: b.items.map((i) => ({ id: String(i.id), count: i.n || 1 })) })) };
    const others = cur.itemSets.filter((s) => !(s.title?.startsWith('Riftwise ') && s.associatedChampions?.includes(champ)));
    await this.request(url, { method: 'PUT', body: { ...cur, itemSets: [...others, set], timestamp: Date.now() } });
  }

  /** Remplace la page « Riftwise » s'il y en a une, sinon en crée une. N'efface jamais une autre page. */
  async applyRunes(page) {
    const mine = (await this.request('/lol-perks/v1/pages')).find((p) => /^(Riftwise|Faille Coach) /.test(p.name || '') && p.isDeletable);
    if (mine) await this.request(`/lol-perks/v1/pages/${mine.id}`, { method: 'DELETE' });
    return this.request('/lol-perks/v1/pages', {
      method: 'POST',
      body: { name: `Riftwise ${page.label}`.slice(0, 40), primaryStyleId: page.primary, subStyleId: page.secondary, selectedPerkIds: page.perks, current: true },
    });
  }
}
