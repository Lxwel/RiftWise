import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { Settings, defaultDataDir } from './settings.js';
import { DataDragon } from './sources/ddragon.js';
import { fetchLive } from './sources/liveClient.js';
import { Lcu } from './sources/lcu.js';
import { RiotApi } from './sources/riotApi.js';
import { buildLive } from './engine/liveModel.js';
import { SpellTracker } from './engine/spells.js';
import { laneFacts, liveChoices } from './engine/choices.js';
import { gamePlan, levelOf } from './engine/gameplan.js';
import { jungleBoard } from './engine/board.js';
import { threats } from './engine/threats.js';
import { jungleTrend } from './coach/jungle.js';
import { personalize, playStyle } from './coach/style.js';
import { jobOf, roleAdvice, roleTrend } from './coach/role.js';
import { CATS, catOf, hide, pickSession, quizStats, score, stock, weakCats } from './coach/quiz.js';
import { clearStats } from './engine/pathing.js';
import { MainsStore, summarize } from './engine/mains.js';
import { liveWarnings } from './engine/warnings.js';
import { Store } from './store.js';
import { ENGINE } from './coach/report.js';
import { habits, PERIODS } from './coach/habits.js';
import { EXERCISES, LENGTH, NEED, nextStep, targetText, track } from './coach/training.js';
import { Recorder } from './engine/recorder.js';
import { MetaStore, ROLES } from './engine/meta.js';
import { focusOf, parseSession, suggest, build, needs, runesFromClient } from './engine/draft.js';
import { fromLcu, fromRecording, QUEUES } from './postgame/normalize.js';
import { LpLog, homeStats } from './profile.js';
import { readComp } from './engine/comp.js';
import { reminder } from './engine/reminders.js';
import { between, cleanNews, localNews } from './news.js';
import { analyze, trends } from './postgame/analyze.js';
import { readJson, writeJson, sleep } from './util.js';

/** Cœur de l'application : interroge les sources, calcule l'état et le diffuse. Ne dépend pas d'Electron. */
const VERSION = readJson(new URL('../package.json', import.meta.url), {}).version || '';

export class App extends EventEmitter {
  constructor({ dataDir = defaultDataDir(), demo = false } = {}) {
    super();
    this.update = { version: VERSION, state: 'dev', next: null, percent: 0, error: null, news: null, size: null, wanted: false };
    this.demo = demo; this.dataDir = dataDir; const known = fs.existsSync(path.join(dataDir, 'riftwise.db'));
    this.settings = new Settings(dataDir);
    // Première installation : rien à annoncer. Sinon, tout ce qui est arrivé depuis la dernière version vue.
    const seen = this.settings.value.newsSeen; if (!known && !seen) this.settings.update({ newsSeen: VERSION });
    const news = known || seen ? localNews() : []; const fresh = seen ? between(news, seen, VERSION) : news.filter((n) => n.version === VERSION); this.whatsnew = fresh.length ? fresh.slice(0, 5) : null;
    this.dd = new DataDragon(dataDir);
    this.lcu = new Lcu(this.settings);
    this.riot = new RiotApi(this.settings);
    this.meta = new MetaStore(dataDir);
    this.mains = new MainsStore(dataDir); this.mainsAt = 0;
    this.recorder = new Recorder(dataDir);
    this.tracker = new SpellTracker();
    this.live = null; this.draft = null; this.phase = null; this.flow = { isCustom: false, gameId: null };
    this.positions = null; this.mastery = null; this.runeCache = new Map(); this.choice = {}; this.misses = 0;
    this.store = new Store(dataDir); this.job = null; this.spark = []; this.syncedAt = 0; this.lp = new LpLog(dataDir); this.profile = null; this.profileAt = 0;
    this.running = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.#loop(() => this.#tickLive(), () => (this.live ? 1000 : 2500));
    this.#loop(() => this.#tickClient(), () => (this.draft ? 1000 : 2500));
    this.#loop(() => this.dd.load().then(() => { if (this.demo && this.dd.version) process.env.FAILLE_SIM_PATCH = this.dd.version.split('.').slice(0, 2).join('.'); this.changed(); }), () => (this.dd.ready ? 3600000 : 15000));
  }
  stop() { this.running = false; this.recorder.finish(); this.meta.stop(); this.mains.stop(); this.store.close(); }
  async #loop(fn, delay) { while (this.running) { try { await fn(); } catch (e) { console.error('[boucle]', e); } await sleep(delay()); } }
  changed() { this.emit('state', this.state()); }
  newsRead() { this.whatsnew = null; this.settings.update({ newsSeen: VERSION }); this.changed(); return { ok: true }; }
  /** Notes de la version à venir, lues sur GitHub par la mise à jour. */
  setNews(raw, next) { const l = between(cleanNews(raw), VERSION, next); this.update.news = l.length ? l.slice(0, 5) : null; this.changed(); }

  // ---------- En jeu ----------
  async #tickLive() {
    if (!this.dd.ready) return;
    const raw = await fetchLive();
    if (!raw) {
      if (this.live && ++this.misses >= 5) { // le jeu est vraiment fermé, pas un simple ralentissement
        this.live = null; this.tracker.reset();
        const id = this.recorder.finish();
        if (id) this.emit('recorded', id);
        this.changed();
      }
      return;
    }
    const isNew = !this.live || raw.gameData.gameTime < this.live.time - 30;
    this.misses = 0;
    if (isNew) { this.opening = null; this.tracker.reset(); this.spark = []; await this.#readFlow(); }
    this.live = buildLive(raw, this.dd); this.#planLive();
    if (!this.spark.length || this.live.time - this.spark.at(-1)[0] >= 15) this.spark = [...this.spark, [Math.round(this.live.time), this.live.ours.itemGold - this.live.theirs.itemGold]].slice(-24);
    this.recorder.push(this.live, { gameId: this.flow.gameId });
    this.changed();
  }

  /** Ton style de jeu au poste demandé. Recalculé seulement quand une partie s'ajoute. */
  style(role = null) {
    this.styles ??= new Map(); const id = `${this.profile?.id}|${role}`;
    if (!this.styles.has(id)) this.styles.set(id, playStyle(this.#games(60), role));
    return this.styles.get(id);
  }
  /** Bilan par rôle joué (tank, assassin…), gardé en mémoire comme le style. */
  roles() { this.styles ??= new Map(); const id = `${this.profile?.id}|rôles`; if (!this.styles.has(id)) this.styles.set(id, roleTrend(this.#games(60))); return this.styles.get(id); }
  /** Plan de partie complété par ton profil, si tu l'as laissé activé. Le défaut qui revient avec CE rôle passe avant le style général. */
  #personal(plan, champ) {
    if (!plan || !this.settings.value.coach.personal) return plan;
    const role = plan.role.toLowerCase(); const st = this.style(role); const mine = roleAdvice(this.roles(), champ, role);
    return personalize(plan, mine ? { ...st, adapt: [mine, ...(st.adapt || [])] } : st);
  }

  get level() { return levelOf(this.profile, this.settings.value.coach.level); }

  /** Plan de la partie, établi sur les seuls champions. Il ne change plus ensuite, sauf si tu changes le niveau des conseils. */
  #planLive() {
    const m = this.live;
    // Tes objets de départ et les habitudes des mains sont relevés avant les premiers camps, puis figés.
    if (m.me && m.time < 75) this.opening = { items: m.me.items.flatMap((i) => Array(i.n).fill(i.id)), stats: clearStats(this.mains.games(m.me.champ.key)) };
    else this.opening ??= { items: null, stats: m.me ? clearStats(this.mains.games(m.me.champ.key)) : null };
    const slots = (ally) => Object.fromEntries(m.players.filter((p) => p.ally === ally && p.role).map((p) => [p.role, this.dd.champ(p.champ.key)]));
    const key = JSON.stringify([m.players.map((p) => [p.champ.key, p.role, p.ally]), this.level.key, m.me?.key, this.opening, this.settings.value.coach.personal]);
    if (key === this.planKey) return; this.planKey = key;
    this.threats = m.map === 11 && m.me?.role ? threats({ me: this.dd.champ(m.me.champ.key), role: m.me.role, ally: slots(true), foe: slots(false), record: this.store.versus(this.profile?.id) }) : null;
    this.gamePlan = m.map === 11 && m.me ? this.#personal(gamePlan({ role: m.me.role, me: this.dd.champ(m.me.champ.key), ally: slots(true), foe: slots(false), team: m.myTeam, mode: m.mode, level: this.level, meta: this.meta, record: this.store.byLength(this.profile?.id, m.me.champ.key), ...this.opening }), this.dd.champ(m.me.champ.key)) : null;
  }

  async #readFlow() {
    const s = await this.lcu.gameflow();
    this.flow = { isCustom: s?.gameData?.isCustomGame === true, gameId: s?.gameData?.gameId || null };
  }

  get spellsAllowed() { return Boolean(this.live) && SpellTracker.allowed({ mode: this.live.mode, isCustom: this.flow.isCustom }); }

  markSpell({ index, key, slot, action = 'toggle' }) {
    if (!this.spellsAllowed) return { ok: false, error: 'Réservé au mode Entraînement et aux parties personnalisées.' };
    const foes = this.live.players.filter((p) => !p.ally);
    const p = key ? foes.find((x) => x.key === key) : foes[index];
    if (!p) return { ok: false, error: 'Adversaire introuvable.' };
    if (slot === 'flash' || slot === 'other') {
      const f = p.spells.findIndex((s) => s?.key === 'SummonerFlash');
      slot = slot === 'flash' ? f : f === 0 ? 1 : 0;
    }
    if (![0, 1].includes(slot)) return { ok: false, error: 'Sort introuvable.' };
    if (action === 'toggle') this.tracker.toggle(p, slot, this.live.time, this.dd);
    else if (action === 'earlier') this.tracker.shift(p.key, slot, -5);
    this.changed();
    return { ok: true };
  }
  toggleCosmic(key) { if (this.spellsAllowed && this.live.players.some((p) => !p.ally && p.key === key)) this.tracker.toggleCosmic(key); this.changed(); }

  // ---------- Client League ----------
  /** Pseudo et rang du compte connecté. Rien à saisir : c'est celui du client League. */
  async #readProfile() {
    const [me, ranked] = await Promise.all([this.lcu.me(), this.lcu.ranked()]);
    if (!me) return;
    const queue = (type) => { const q = ranked?.queues?.find((x) => x.queueType === type); return q && q.tier && !['NONE', 'UNRANKED', ''].includes(q.tier) ? { tier: q.tier, division: q.division, lp: q.leaguePoints, wins: q.wins, losses: q.losses } : null; };
    const solo = queue('RANKED_SOLO_5x5');
    if (this.profile && this.profile.id !== me.puuid) { this.mastery = null; this.syncedAt = 0; } // changement de compte
    if (solo) this.lp.record(me.puuid, solo);
    this.profile = { id: me.puuid, name: me.gameName || me.displayName || 'Invocateur', solo, flex: queue('RANKED_FLEX_SR'), lp: this.lp.view(me.puuid) };
    this.profileAt = Date.now();
  }

  async #tickClient() {
    const phase = await this.lcu.phase();
    if (phase && (phase !== this.phase || Date.now() - this.profileAt > 45000)) await this.#readProfile();
    if (phase !== this.phase) {
      this.phase = phase;
      if (phase === 'ChampSelect') { this.choice = {}; this.mine = null; this.runeCache.clear(); }
      if (phase === 'EndOfGame' || phase === 'PreEndOfGame') { this.emit('ended'); this.syncedAt = Date.now() - 585000; } // chronologie disponible quelques secondes après la fin
      this.changed();
    }
    this.#maybeSync(); if (this.profile && this.dd.ready && !this.live) this.wantMains();
    if (phase && !this.positions) this.positions = await this.lcu.positions();
    if (phase && !this.mastery) this.mastery = await this.lcu.mastery();
    if (phase !== 'ChampSelect' || !this.dd.ready) { if (this.draft) { this.draft = null; this.changed(); } return; }
    const s = await this.lcu.champSelect();
    if (!s?.myTeam) return;
    const parsed = parseSession(s, this.dd, this.meta, this.positions);
    const mine = parsed.me?.champ?.key || null;
    if (mine !== this.mine) { this.mine = mine; this.choice.champ = null; } // survoler un champion remplace une ancienne suggestion cliquée
    this.draft = await this.computeDraft(parsed);
    if (this.draft.plan) this.wantMains(this.draft.plan.champ.key, this.draft.locked);
    this.changed();
  }

  /** Lance l'analyse de l'historique à la connexion, puis après chaque partie. */
  #maybeSync() { if (this.profile && this.dd.ready && !this.job && Date.now() - this.syncedAt > 600000) { this.syncedAt = Date.now(); this.sync().catch((e) => console.error('[analyse]', e.message)); } }

  async computeDraft(d) {
    const role = this.choice.role || d.myRole || 'middle';
    await this.dd.kits([...d.allies, ...d.enemies].filter((x) => x.champ).map((x) => this.dd.champ(x.champ.key))); // type de dégâts réel de chaque champion
    const s = suggest(d, role, this.dd, this.meta, { positions: this.positions, mastery: this.mastery });
    const locked = Boolean(d.me?.locked && d.me.champ); const focusKey = focusOf(this.choice, d.me, s.picks);
    const plan = focusKey ? await this.plan(focusKey, role, d) : null;
    const slots = (l) => Object.fromEntries(l.filter((p) => p.champ && p.role).map((p) => [p.role.toUpperCase(), this.dd.champ(p.champ.key)]));
    const mates = slots(d.allies.filter((a) => !a.me)); const foes = slots(d.enemies); const mine = focusKey && this.dd.champ(focusKey);
    const danger = mine ? threats({ me: mine, role: role.toUpperCase(), ally: { ...mates, [role.toUpperCase()]: mine }, foe: foes, record: this.store.versus(this.profile?.id) }) : null;
    const game = mine ? this.#personal(gamePlan({ role: role.toUpperCase(), me: mine, ally: { ...mates, [role.toUpperCase()]: mine }, foe: foes, team: d.team || null, level: this.level, meta: this.meta, record: this.store.byLength(this.profile?.id, focusKey), stats: clearStats(this.mains.games(focusKey)) }), mine) : null;
    if (game) game.partial = Object.keys(mates).length < 4 || Object.keys(foes).length < 5;
    return { ...d, game, threats: danger, role, ...s, locked, picks: locked ? [] : s.picks, plan, needs: needs(d.enemies, this.dd).map(({ match, ...n }) => n), matches: this.meta.data.matches, comp: await this.comp(d.allies, focusKey) };
  }

  async comp(allies, focusKey) {
    const list = [...new Set([...allies.filter((a) => !a.me).map((a) => a.champ?.key), focusKey])].filter(Boolean).map((k) => this.dd.champ(k));
    return readComp(list, await this.dd.kits(list));
  }

  async plan(champKey, role, draft) {
    const p = build(champKey, role, draft, this.dd, this.meta);
    const mains = summarize(this.mains.games(champKey), role, this.dd);
    if (!p.runes.length) {
      const id = `${champKey}:${role}`;
      if (!this.runeCache.has(id)) this.runeCache.set(id, runesFromClient(await this.lcu.recommendedRunes(champKey, role)));
      p.runes = this.runeCache.get(id);
    }
    p.runes = p.runes.map((r) => ({ ...r, label: `${p.champ.name}`, names: r.perks.map((x) => this.dd.runes[x] || { id: x, name: null }), primaryTree: this.dd.runes[r.primary], secondaryTree: this.dd.runes[r.secondary] }));
    const face = (r) => ({ ...r, label: p.champ.name, names: r.perks.map((x) => this.dd.runes[x] || { id: x, name: null }), title: this.dd.runes[r.perks[0]]?.name || 'Runes' });
    // Objets de situation : d'abord ceux que ces mains achètent vraiment.
    p.mains = mains && { ...mains, pages: mains.pages.map((x) => ({ ...face(x), next: x.next.map((i) => ({ ...i, why: draft.enemies?.length ? needs(draft.enemies, this.dd).filter((n) => n.match(this.dd.items[i.id])).map((n) => n.label.toLowerCase()) : [] })) })) };
    p.mainsState = mains ? null : !this.settings.value.riotKey && !this.demo ? 'cle' : this.mains.games(champKey).length || this.mains.fresh(champKey) ? 'rare' : 'attente';
    return p;
  }

  /** Prépare les builds des mains : le champion validé d'abord, puis ceux que tu joues le plus. */
  wantMains(champKey, urgent) {
    if (!this.settings.value.riotKey && !this.demo) return;
    if (champKey) this.mains.want(Number(champKey), urgent);
    if (Date.now() - this.mainsAt > 6 * 3600000) { this.mainsAt = Date.now(); const pool = [...new Set([...this.store.choices(this.profile?.id).slice(0, 6).map((x) => x.champ), ...(this.mastery || []).slice(0, 8).map((m) => m.championId)])].filter((k) => this.dd.champ(k)); pool.forEach((k) => this.mains.want(k)); }
    if (this.riot.rejected && this.riot.rejected === this.settings.value.riotKey) return;
    if (this.mains.queue.length && !this.mains.job && Date.now() - (this.mainsTry || 0) > (urgent ? 5000 : 60000)) { this.mainsTry = Date.now(); this.mains.run(this.riot, { onProgress: () => this.changed(), pause: () => Boolean(this.meta.job) && !this.draft }); }
  }

  /** Brouillon saisi à la main, pour préparer une partie sans être en sélection. */
  async simulateDraft({ role, allies = [], enemies = [], bans = [], champ }) {
    if (!this.dd.ready) throw new Error('Données de jeu en cours de chargement.');
    const r = ROLES.includes(role) ? role : 'middle';
    const ref = (k) => this.dd.champRef(Number(k));
    const d = {
      myRole: r, me: null, bans: bans.map(ref).filter(Boolean), myTurn: null, custom: false,
      allies: allies.slice(0, 4).filter((a) => ref(a.key)).map((a) => ({ role: ROLES.includes(a.role) ? a.role : null, champ: ref(a.key), locked: true, me: false })),
      enemies: enemies.slice(0, 5).filter((a) => ref(a.key)).map((a) => ({ role: ROLES.includes(a.role) ? a.role : null, champ: ref(a.key), locked: true })),
    };
    const saved = this.choice; this.choice = { role: r, champ: champ ? Number(champ) : null };
    try { const r = await this.computeDraft(d); if (champ) this.wantMains(Number(champ), true); return r; } finally { this.choice = saved; }
  }

  setChoice({ role, champ }) {
    if (ROLES.includes(role)) this.choice.role = role;
    if (champ === null || this.dd.champ(champ)) this.choice.champ = champ ? Number(champ) : null;
    this.draft && this.computeDraft(this.draft).then((d) => { this.draft = d; this.changed(); });
  }

  ultimates(keys) { return Promise.all(keys.slice(0, 5).map((k) => this.dd.ultimate(k).catch(() => null))).then((l) => l.filter(Boolean)); }

  // ---------- Après-match ----------
  async matches() {
    const local = this.recorder.list();
    const history = this.dd.ready ? await this.lcu.history(20) : null;
    const list = (history || []).map((g) => {
      const p = g.participants[0]; const s = p.stats;
      return { id: String(g.gameId), date: g.gameCreation, duration: g.gameDuration, queue: QUEUES[g.queueId] || (g.gameType === 'CUSTOM_GAME' ? 'Personnalisée' : 'Autre mode'), champ: this.dd.champRef(p.championId), win: s.win, vision: s.visionScore, queueId: g.queueId, items: [0, 1, 2, 3, 4, 5].map((i) => s[`item${i}`]).filter(Boolean), k: s.kills, d: s.deaths, a: s.assists, cs: s.totalMinionsKilled + s.neutralMinionsKilled, map: g.mapId, source: 'client' };
    });
    const known = new Set(list.map((m) => m.id));
    for (const r of local) {
      if (r.gameId && known.has(String(r.gameId))) continue; // la version du client est plus complète
      const m = fromRecording(r, this.dd); const p = m.parts.find((x) => x.id === m.me);
      if (p) list.push({ id: m.id, date: m.date, duration: m.duration, queue: m.queue, champ: p.champ, win: m.win, vision: p.vision, queueId: null, items: p.items.slice(0, 6), k: p.k, d: p.d, a: p.a, cs: p.cs, map: m.map, source: 'enregistrement' });
    }
    return { clientConnected: Boolean(history), matches: list.sort((a, b) => b.date - a.date) };
  }

  /** Analyse d'une partie : base locale d'abord, sinon client League (complété par Match-V5 et par l'enregistrement en direct). */
  async analysis(id, meta = {}) {
    if (!this.dd.ready) throw new Error('Données de jeu en cours de chargement.');
    const saved = this.store.get(id, ENGINE);
    if (saved) return saved;
    let M = null; let queueId = meta.queueId ?? null;
    if (id.startsWith('local-')) { const r = this.recorder.get(id); if (r) M = fromRecording(r, this.dd); } else if (/^\d+$/.test(id)) {
      const file = path.join(this.dataDir, 'historique', `${id}.json`);
      let raw = readJson(file);
      if (!raw) {
        const [me, game, timeline] = await Promise.all([this.lcu.me(), this.lcu.game(id), this.lcu.timeline(id)]);
        if (game && me) raw = { me: { puuid: me.puuid, summonerId: me.summonerId }, game, timeline: await this.#enrich(game, timeline) };
        if (raw?.timeline?.frames?.length) writeJson(file, raw);
      }
      if (raw && !meta.light && await this.#detail(raw)) writeJson(file, raw);
      if (raw) { M = fromLcu(raw.game, raw.timeline, raw.me, this.dd, this.recorder.byGame(id), raw.extra); queueId = raw.game.queueId; }
    }
    if (!M) throw new Error('Partie introuvable. Ouvre le client League pour charger ton historique.');
    const a = analyze(M, this.dd, { level: this.level });
    if (!a.unsupported || M.frames.length >= 4 || M.map !== 11) this.store.save(a, { account: this.profile?.id, queueId, engine: ENGINE }); this.styles = null; // une chronologie pas encore prête sera redemandée
    return a;
  }

  /** Achats ou balises absents de la chronologie du client : on la remplace par celle de Match-V5 si une clé est disponible. */
  async #enrich(game, timeline) {
    const types = new Set((timeline?.frames || []).flatMap((f) => (f.events || []).map((e) => e.type)));
    if ((types.has('ITEM_PURCHASED') && types.has('WARD_PLACED')) || (!this.settings.value.riotKey && !this.demo)) return timeline;
    try {
      const platform = (game.platformId || this.settings.value.platform).toUpperCase();
      const r = await this.riot.get('region', `/lol/match/v5/matches/${platform}_${Number(game.gameId)}/timeline`);
      return r?.info?.frames?.length ? r.info : timeline;
    } catch { return timeline; } // clé expirée ou partie personnalisée : on garde ce qu'on a
  }

  /**
   * Avec une clé : dégâts reçus avant chaque mort, et soins donnés si ton champion protège. Une seule fois par partie.
   * Limité à 20 s : si le quota de la clé est occupé ailleurs, l'analyse se fait sans ces détails.
   */
  async #detail(raw) {
    if (raw.v5 || (!this.settings.value.riotKey && !this.demo)) return false;
    const kills = raw.timeline?.frames?.flatMap((f) => (f.events || []).filter((e) => e.type === 'CHAMPION_KILL')) || [];
    const mine = raw.game.participantIdentities?.find((i) => (raw.me.puuid && i.player.puuid === raw.me.puuid) || (raw.me.summonerId && i.player.summonerId === raw.me.summonerId))?.participantId;
    const heals = jobOf(this.dd.champ(raw.game.participants.find((p) => p.participantId === mine)?.championId), 'utility')?.key === 'protect';
    const base = `/lol/match/v5/matches/${(raw.game.platformId || this.settings.value.platform).toUpperCase()}_${Number(raw.game.gameId)}`; const signal = AbortSignal.timeout(20000);
    try {
      if (kills.length && !kills.some((e) => e.victimDamageReceived?.length)) { const r = await this.riot.get('region', `${base}/timeline`, signal); if (r?.info?.frames?.length) raw.timeline = r.info; }
      if (heals) { const r = await this.riot.get('region', base, signal); if (r?.info?.participants) raw.extra = Object.fromEntries(r.info.participants.map((p) => [p.participantId, { heal: p.totalHealsOnTeammates ?? 0, shield: p.totalDamageShieldedOnTeammates ?? 0 }])); }
      raw.v5 = true; return true;
    } catch { return false; } // clé expirée, quota ou partie personnalisée : on garde ce qu'on a
  }

  /** Analyse l'historique en tâche de fond, jusqu'à 100 parties. */
  async sync() {
    if (this.job || !this.dd.ready) return;
    this.job = { done: 0, total: 0 };
    try {
      const ids = this.recorder.list().filter((r) => !r.gameId).map((r) => ({ id: r.id }));
      for (let from = 0; from < 100; from += 20) {
        const page = await this.lcu.history(20, from); if (!page?.length) break;
        for (const g of page) if (g.mapId === 11 && g.gameDuration >= 900) ids.push({ id: String(g.gameId), queueId: g.queueId });
        if (page.length < 20) break;
      }
      const todo = [...new Map(ids.map((x) => [x.id, x])).values()].filter((x) => !this.store.has(x.id, ENGINE));
      this.job.total = todo.length; if (todo.length) this.changed();
      for (const [i, x] of todo.entries()) {
        if (!this.running) break;
        try { await this.analysis(x.id, { ...x, light: i >= 40 }); } // le détail Riot n'est demandé que pour les 40 plus récentes : le quota d'une clé est limité
        catch { /* partie sans détail : ignorée */ }
        this.job.done += 1; if (this.job.done % 3 === 0) this.changed();
        await sleep(this.live ? 1500 : 60); // laisse la priorité à la partie en cours
      }
      this.#review();
    } finally { const n = this.job.done; this.job = null; this.changed(); if (n) this.emit('synced', n); }
  }

  #games(limit = 200, opts = {}) { return this.store.games(this.profile?.id, { limit, ...opts }).map((a) => ({ ...a, findings: a.coach.findings, minor: a.coach.minor, metrics: a.coach.metrics })); }

  /** Clôt les exercices terminés et enchaîne sur le palier suivant. */
  #review() {
    for (const row of this.store.exercises(this.profile?.id).filter((e) => !e.ended)) {
      const x = track(row, this.#games(50, { since: row.started }).reverse()); if (x.state === 'en cours') continue;
      this.store.endExercise(row.id, x.state); const next = nextStep(x);
      if (next) this.store.addExercise(this.profile?.id, { key: row.key, baseline: row.baseline, ...next, started: Date.now() });
    }
  }

  progress(period, solo, champ = null) {
    const p = PERIODS.includes(period) ? period : 10; const games = this.#games(200, { ...(solo && { queueId: 420 }), ...(champ && { champ }) });
    const rows = this.store.exercises(this.profile?.id); const all = this.#games(100);
    const see = (row) => track(row, all.filter((g) => g.date >= row.started && (!row.ended || g.date <= row.ended)).reverse());
    const h = habits(games, p); const active = rows.filter((r) => !r.ended).map(see);
    const plan = (key) => { const base = this.#baseline(key, games); if (base === null) return null; const target = EXERCISES[key].target(base, 1); return { theme: EXERCISES[key].theme, goal: EXERCISES[key].goal, how: EXERCISES[key].how, target: targetText(EXERCISES[key], target), length: LENGTH, need: NEED }; };
    return { ...h, jungle: jungleTrend(games, p), style: this.style(), roles: this.roles(), champs: [...new Set(this.store.choices(this.profile?.id).map((x) => x.champ))].map((k) => this.dd.champRef(k)).filter(Boolean), available: games.length, total: this.store.count(this.profile?.id), priorities: h.priorities.map((x) => ({ ...x, plan: plan(x.key), active: active.some((a) => a.key === x.key) })), exercises: active, done: rows.filter((r) => r.ended && r.state !== 'arrêté').slice(0, 8).map(see).map((x, i) => ({ ...x, state: rows.filter((r) => r.ended && r.state !== 'arrêté')[i].state })) };
  }
  #baseline(key, games) { const v = games.slice(0, 10).map((g) => g.metrics?.[EXERCISES[key].metric]).filter((x) => x !== null && x !== undefined); return v.length >= 2 ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; }

  exercise({ action, key, id }) {
    const acc = this.profile?.id; const rows = this.store.exercises(acc).filter((r) => !r.ended);
    if (action === 'stop') { const r = rows.find((x) => x.id === Number(id)); if (r) { this.store.endExercise(r.id, 'arrêté'); if (this.settings.value.focus.key === r.key) this.settings.update({ focus: { enabled: false } }); } } else if (action === 'start') {
      if (!Object.hasOwn(EXERCISES, key)) return { ok: false, error: 'Exercice inconnu.' };
      if (rows.some((r) => r.key === key)) return { ok: false, error: 'Cet exercice est déjà en cours.' };
      if (rows.length >= 2) return { ok: false, error: 'Deux exercices à la fois suffisent. Termine ou arrête-en un.' };
      const base = this.#baseline(key, this.#games(20)); if (base === null) return { ok: false, error: 'Il faut au moins deux parties analysées avec cette mesure.' };
      this.store.addExercise(acc, { key, level: 1, baseline: base, target: EXERCISES[key].target(base, 1), started: Date.now() });
      this.settings.update({ focus: { enabled: true, key } });
    } else return { ok: false, error: 'Action inconnue.' };
    this.changed(); return { ok: true };
  }

  // ---------- Quiz ----------
  #question(it) { const g = this.store.get(String(it.game), ENGINE); const q = g?.coach?.quiz?.find((x) => x.id === it.qid); return q ? { g, q } : null; }
  #solved({ g, q }, it) { const did = q.answer.did ? score(q, q.answer.did) : null; return { ...hide(q, g), answer: q.answer, choice: it.choice, result: it.result, didScore: did }; }

  /** Session en cours, question demandée (`at`) ou première sans réponse, score et historique. Rien n'est gardé seulement à l'écran. */
  quiz(at = null) {
    const acc = this.profile?.id; const games = this.#games(40); const answers = this.store.answers(acc); const weak = weakCats(habits(games, 20).priorities.map((x) => x.key)); const s = this.store.session(acc);
    const out = { ...stock(games, answers), stats: quizStats(answers), weak: weak.map((k) => ({ key: k, label: CATS[k] })), busy: Boolean(this.job), session: null, view: null, recap: null, past: this.store.sessions(acc).map((x) => ({ id: x.id, at: x.ended, mode: CATS[x.mode] || null, n: x.items.length, score: x.items.reduce((v, i) => v + i.result, 0) / Math.max(1, x.items.length) })) };
    if (!s) return out;
    // Une mise à jour du moteur peut faire disparaître une question pas encore posée : on la retire, sans toucher aux réponses données.
    if (!this.job) { const keep = s.items.filter((i) => i.result !== undefined || this.#question(i)); if (keep.length !== s.items.length) { s.items = keep; if (keep.length && keep.every((i) => i.result !== undefined)) s.ended = Date.now(); this.store.saveSession(s); } }
    if (!s.items.length) return out;
    const next = s.items.findIndex((i) => i.result === undefined); const last = next < 0 ? s.items.length - 1 : next; const i = Number.isInteger(at) ? Math.min(last, Math.max(0, at)) : last; const it = s.items[i]; const f = this.#question(it);
    out.session = { id: s.id, mode: CATS[s.mode] || (s.mode === 'revoir' ? 'Tes erreurs' : null), index: i, next: next < 0 ? null : next, items: s.items.map((x) => ({ result: x.result ?? null })), ended: s.ended };
    out.view = !f ? { missing: true, result: it.result ?? null } : it.result === undefined ? hide(f.q, f.g) : this.#solved(f, it);
    if (s.ended) {
      const l = s.items.map((x) => ({ x, f: this.#question(x) })); const rows = l.map(({ x, f: y }) => ({ kind: y?.q.kind || x.qid.split('-')[0], result: x.result, did: x.did ?? null }));
      out.recap = { ...quizStats(rows), list: l.map(({ x, f: y }, n) => ({ n, result: x.result, t: y?.q.t ?? null, champ: y?.g.me.champ || null, category: CATS[catOf(y?.q.kind || x.qid.split('-')[0])], choice: y?.q.options.find((o) => o.id === x.choice)?.label || null, best: y ? y.q.answer.best.map((b) => y.q.options.find((o) => o.id === b).label) : [] })) };
    }
    return out;
  }
  quizStart({ mode }) {
    const m = CATS[mode] || mode === 'revoir' ? mode : 'mix'; const acc = this.profile?.id; const games = this.#games(40);
    const items = pickSession(games, this.store.answers(acc), { mode: m, weak: weakCats(habits(games, 20).priorities.map((x) => x.key)) });
    if (!items.length) return { ok: false, error: 'Aucune situation disponible ici. Joue une partie, ou choisis une autre catégorie.' };
    this.store.addSession(acc, m, items); return this.quiz();
  }
  quizAnswer({ choice, index }) {
    const acc = this.profile?.id; const s = this.store.session(acc); const i = s ? s.items.findIndex((x) => x.result === undefined) : -1;
    if (i < 0 || i !== Number(index)) return { ok: false, error: 'Cette question a déjà une réponse.' }; // double clic, ou réponse donnée sur un autre appareil
    const f = this.#question(s.items[i]); if (!f || !f.q.options.some((o) => o.id === choice)) return { ok: false, error: 'Question introuvable. Relance une session.' };
    const result = score(f.q, choice); const did = f.q.answer.did ? score(f.q, f.q.answer.did) : null;
    this.store.answer(acc, { game: String(f.g.id), qid: f.q.id, kind: f.q.kind, choice, result, did }); Object.assign(s.items[i], { choice, result, did });
    if (s.items.every((x) => x.result !== undefined)) s.ended = Date.now();
    this.store.saveSession(s); return this.quiz(i);
  }

  async home() { const m = await this.matches(); return { clientConnected: m.clientConnected, recent: m.matches.slice(0, 5), stats: homeStats(m.matches) }; }

  stats({ period, queue, champ, role } = {}) {
    const limit = PERIODS.includes(Number(period)) ? Number(period) : 20; const num = (x) => (/^\d+$/.test(x || '') ? Number(x) : null);
    const list = this.#games(limit, { queueId: queue === 'solo' ? 420 : null, champ: num(champ), role: ROLES.includes(role) ? role : null });
    const ch = this.store.choices(this.profile?.id); const uniq = (k) => [...new Set(ch.map((x) => x[k]).filter(Boolean))];
    const mean = (k) => { const v = list.map((g) => g.metrics[k]).filter((x) => x !== null && x !== undefined); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
    return { ...trends(list, this.dd), avoidable: mean('avoidable'), prep: mean('prep'), period: limit, champOptions: uniq('champ').map((k) => this.dd.champRef(k)).filter(Boolean), roleOptions: uniq('role') };
  }

  // ---------- Statistiques ----------
  startCrawl(target) {
    if (!this.dd.ready) return { ok: false, error: 'Données de jeu en cours de chargement.' };
    if (!this.settings.value.riotKey && !this.demo) return { ok: false, error: 'Ajoute d\'abord ta clé Riot dans les réglages.' };
    let last = 0;
    this.meta.crawl(this.riot, this.dd, { target: Math.min(20000, Math.max(100, Number(target) || 1000)), onProgress: () => { if (Date.now() - last > 800 || !this.meta.job) { last = Date.now(); this.changed(); } } });
    return { ok: true };
  }

  /** État complet diffusé à l'interface et à l'overlay. */
  state() {
    const m = this.live;
    return {
      demo: this.demo,
      status: { patch: this.dd.version, ready: this.dd.ready, dataError: this.dd.ready ? null : this.dd.error, client: Boolean(this.phase), phase: this.phase, inGame: Boolean(m) },
      live: m && {
        ...m, events: m.events.slice(-30), custom: this.flow.isCustom, plan: this.gamePlan, threats: this.threats, lanes: laneFacts(m), board: jungleBoard(m, this.level.key, { champ: (k) => this.dd.champ(k), hp: m.hp }), choices: liveChoices(m, this.level.key), reminder: reminder(m, this.settings.value.focus), warnings: this.settings.value.coach.warnings ? liveWarnings(m) : [], spark: this.spark.map((x) => x[1]), focusTitle: this.settings.value.focus.enabled ? EXERCISES[this.settings.value.focus.key]?.goal || null : null, spellsAllowed: this.spellsAllowed,
        spells: this.spellsAllowed ? this.tracker.view(m.players, m.time, this.dd) : null,
      },
      profile: this.profile && { name: this.settings.value.prenom || this.profile.name, solo: this.profile.solo, flex: this.profile.flex, lp: this.profile.lp },
      update: this.update, whatsnew: this.whatsnew,
      sync: this.job && { ...this.job },
      draft: this.draft, meta: this.meta.status(), mains: { ...this.mains.status(), champ: this.dd.champRef(this.mains.job?.champ) }, settings: this.settings.public(),
    };
  }
}
