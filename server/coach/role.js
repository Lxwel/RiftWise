import { readFileSync } from 'node:fs';
import { round1, sum } from '../util.js';

/**
 * « As-tu fait le travail de ton champion ? » Le rôle vient de la classe officielle du champion, corrigée à la main,
 * puis de tes objets : un tank joué en dégâts n'est pas jugé comme un tank.
 * Chaque critère s'appuie sur un chiffre de la partie. Sans la donnée, il est « non mesuré », jamais deviné.
 */
const LIST = {
  protect: ['Ivern', 'Janna', 'Lulu', 'Milio', 'Nami', 'Renata', 'Sona', 'Soraka', 'Yuumi', 'Zilean'], engage: ['Bard', 'Blitzcrank', 'Rakan', 'Thresh'], assassin: ['Pyke'],
  duel: ['Ambessa', 'Belveth', 'Briar', 'Camille', 'Diana', 'Fiora', 'Gangplank', 'Gwen', 'Irelia', 'Jayce', 'Kayn', 'LeeSin', 'MasterYi', 'Nocturne', 'Pantheon', 'RekSai', 'Riven', 'Tryndamere', 'Viego', 'Yasuo', 'Yone'], mage: ['Lillia', 'Morgana', 'Rumble', 'Teemo'], shoot: ['Senna', 'Nilah'], tank: ['Taric'],
};
const TAG = { Tank: 'tank', Fighter: 'fighter', Assassin: 'assassin', Marksman: 'shoot', Mage: 'mage', Support: 'protect' };
const SPLIT = new Set(JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url))).split);
const SOFT_CC = new Set(['DrMundo', 'Garen', 'Shen', 'Braum', 'TahmKench', 'KSante']); // tanks dont le contrôle n'est pas l'essentiel du travail
export const JOBS = {
  tank: { label: 'Tank', what: 'Encaisser à la place des autres, bloquer leurs menaces et être là quand ça se bat.' },
  engage: { label: 'Engagement', what: 'Lancer le combat sur la bonne cible, au bon moment, avec ton équipe derrière.' },
  assassin: { label: 'Assassin', what: 'Éliminer leurs menaces, pas le premier champion à portée, et ne pas mourir pour rien.' },
  fighter: { label: 'Combattant', what: 'Tenir en première ligne tout en faisant assez de dégâts pour qu\'on ne puisse pas t\'ignorer.' },
  duel: { label: 'Duelliste', what: 'Faire de gros dégâts de près, atteindre leurs menaces et ne pas plonger pour rien.' },
  mage: { label: 'Mage', what: 'Faire les gros dégâts depuis la deuxième ligne, sans être la première personne à tomber.' },
  shoot: { label: 'Tireur', what: 'Rester en vie et frapper en continu ce qui est à portée, sans avancer pour chercher mieux.' },
  protect: { label: 'Protection', what: 'Garder tes alliés en vie, et rester en vie pour le faire.' },
};
/** Le premier critère est le cœur du rôle : il compte double. */
const PLAN = {
  duel: ['damage', 'trade', 'targets', 'present'],
  tank: ['absorb', 'cc', 'present', 'targets'], engage: ['cc', 'present', 'targets', 'first'], assassin: ['targets', 'trade', 'damage', 'present'], fighter: ['absorb', 'damage', 'targets', 'trade'],
  mage: ['damage', 'first', 'targets', 'present'], shoot: ['damage', 'first', 'present', 'targets'], protect: ['help', 'first', 'present', 'vision'],
};
/** Pour ces rôles, « la meilleure cible » est souvent celle à portée : on montre le chiffre sans le juger. */
const FREE_AIM = new Set(['shoot', 'tank']);
export const FIX = {
  absorb: { do: 'Entre avant ton tireur et ton mage : c\'est toi qui dois prendre leurs premiers sorts.', at: 1000 },
  cc: { do: 'Garde ton contrôle principal pour leur menace numéro un, pas pour leur première ligne.', at: 1000 },
  present: { do: 'Quand un combat se prépare, tu lâches ta voie ou ton camp et tu pars tout de suite.', at: 1000 },
  targets: { do: 'Avant chaque combat, choisis un nom : leur plus grosse menace. Si elle est hors de portée, attends une ouverture au lieu de tout dépenser sur leur première ligne.', at: 1000 },
  trade: { do: 'N\'entre qu\'une fois leurs contrôles dépensés. Si tu ne peux pas atteindre une menace, tu n\'entres pas.', at: 1000 },
  damage: { do: 'Reste assez longtemps dans le combat pour refaire un cycle de sorts, au lieu de repartir après le premier.', at: 1000 },
  first: { do: 'Laisse un allié entrer avant toi, puis avance quand leurs contrôles sont partis.', at: 1000 },
  help: { do: 'Garde ton soin ou ton bouclier pour l\'allié qu\'ils attaquent, pas pour ouvrir le combat.', at: 1000 },
  vision: { do: 'Une balise de contrôle à chaque retour, du côté du prochain objectif.', at: 300 },
};
const LABEL = { absorb: 'Encaisser', cc: 'Contrôler', present: 'Être aux combats', targets: 'Viser les bonnes cibles', trade: 'Ne pas mourir pour rien', damage: 'Faire des dégâts', first: 'Ne pas tomber en premier', help: 'Soigner et protéger', vision: 'Éclairer' };

const OFFENSE = ['Damage', 'SpellDamage', 'AttackSpeed', 'CriticalStrike']; const DEFENSE = ['Armor', 'SpellBlock', 'Health'];
function build(p, dd) {
  const l = (p.items || []).map((i) => dd.items[i]).filter((i) => i?.legendary); const hit = l.filter((i) => i.tags.some((t) => OFFENSE.includes(t)));
  return { hit: hit.length, def: l.filter((i) => !hit.includes(i) && i.tags.some((t) => DEFENSE.includes(t))).length, magic: hit.filter((i) => i.tags.includes('SpellDamage')).length };
}

/** Rôle du champion seul (avant la partie), puis selon les objets si on les connaît. */
export function jobOf(champ, role = null, items = null) {
  if (!champ) return null;
  const listed = Object.keys(LIST).find((k) => LIST[k].includes(champ.id)); let job = listed || TAG[champ.tags?.[0]] || null; let note = null;
  if (role === 'utility' && ['Karma', 'Seraphine'].includes(champ.id)) job = 'protect';
  if (job && items) {
    if (job === 'tank' && items.hit >= 2 && items.hit > items.def) { job = items.magic * 2 >= items.hit ? 'mage' : 'fighter'; note = 'Champion tank, mais acheté surtout en dégâts : tu es jugé sur ce rôle-là.'; }
    else if (['fighter', 'duel', 'mage'].includes(job) && items.def >= 3 && items.hit <= 1) { job = 'tank'; note = 'Tes objets sont surtout défensifs : tu es jugé comme un tank.'; }
  }
  return job && { key: job, ...JOBS[job], note };
}

const pc = (v) => `${Math.round(v * 100)}\u00a0%`; const nf = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); const s = (n) => (n > 1 ? 's' : ''); const f1 = (v) => String(round1(v)).replace('.', ',');
const ORD = ['', '1er', '2e', '3e', '4e', '5e'];
const rate = (v, ok, ko) => (v >= ok ? 'ok' : v < ko ? 'ko' : 'mid');

/** Part des morts d'un groupe de cibles auxquelles tu as participé, face à la même part sur les autres. */
export function aimVerdict(t) { return t.hitDied < 4 || t.restDied < 4 || t.hit + t.rest < 4 ? null : rate(t.hit / t.hitDied - t.rest / t.restDied, -0.05, -0.2); }

/** @param targets adversaires classés par menace sur toute la partie (`analyze.js`) */
export function analyzeRole(c, fights, targets, dd) {
  const { me, opp, allies, foes, M } = c; const job = jobOf(dd.champ(me.champ.key), me.role, build(me, dd)); if (!job || M.duration < 900) return null;
  const min = M.duration / 60; const mine = (k) => k.killer === me.id || k.assists.includes(me.id);
  const top = targets.slice(0, 2).map((t) => foes.find((p) => p.champ.key === t.champ.key)).filter(Boolean); const isTop = (id) => top.some((p) => p.id === id); const names = top.map((p) => p.champ.name).join(' et ');
  const rank = (f) => 1 + allies.filter((p) => p !== me && f(p) > f(me)).length; const share = (f) => f(me) / (sum(allies, f) || 1);

  // ---------- Cibles : après la phase de voie (on n'y choisit pas) et dans tous les combats groupés ----------
  const pool = c.kills.filter((k) => c.mine(k) && (k.t >= 840 || fights.some((f) => k.t >= f.t && k.t <= f.end)));
  const aim = { hit: pool.filter((k) => isTop(k.victim) && mine(k)).length, hitDied: pool.filter((k) => isTop(k.victim)).length, rest: pool.filter((k) => !isTop(k.victim) && mine(k)).length, restDied: pool.filter((k) => !isTop(k.victim)).length };
  // Dégâts reçus par chaque ennemi avant sa mort : seulement dans la chronologie détaillée de Riot.
  const seen = pool.filter((k) => k.by); let dealt = null;
  if (seen.length >= 5) {
    const on = (ids, tops) => sum(seen.filter((k) => !tops || isTop(k.victim)), (k) => sum(ids, (i) => k.by[i] || 0)); const rest = allies.filter((p) => p !== me).map((p) => p.id); const a = on([me.id]); const b = on(rest);
    if (a > 0 && b > 0) dealt = { me: on([me.id], true) / a, team: on(rest, true) / b, by: Object.fromEntries(foes.map((p) => [p.id, sum(seen.filter((k) => k.victim === p.id), (k) => k.by[me.id] || 0) / a])) };
  }
  const list = targets.map((t, i) => { const p = foes.find((x) => x.champ.key === t.champ.key); const died = pool.filter((k) => k.victim === p.id); return { champ: t.champ, top: i < 2, share: t.share, estimated: t.estimated, tank: t.tank >= 3, died: died.length, with: died.filter(mine).length, dealt: dealt ? dealt.by[p.id] : null }; });

  // ---------- Combats groupés ----------
  const mineIn = fights.filter((f) => f.mineIn); const inFight = (f) => c.kills.filter((k) => k.t >= f.t && k.t <= f.end);
  const alive = fights.filter((f) => f.mineIn || c.aliveAt(me.id, f.t)); const tookTop = (f) => inFight(f).some((k) => isTop(k.victim) && mine(k));
  const lost = mineIn.filter((f) => f.died && !tookTop(f) && f.wonK <= f.lostK); // mourir en gagnant le combat n'est pas une erreur
  const missed = mineIn.filter((f) => { const l = inFight(f); return !tookTop(f) && l.some((k) => c.mine(k) && mine(k)) && f.lostK >= f.wonK && f.foesIn.some(isTop) && !l.some((k) => isTop(k.victim)); });

  const dmg = (p) => p.dmg || 0; const soak = (p) => (p.taken || 0) + (p.mitigated || 0); const known = (k) => allies.every((p) => Number.isFinite(p[k])); const help = (p) => (p.heal || 0) + (p.shield || 0);
  const make = {
    absorb() {
      if (!known('taken')) return [null, 'Dégâts encaissés absents de cette source.'];
      const what = known('mitigated') ? 'encaissés ou réduits' : 'encaissés'; const v = share(soak);
      // Un jungler encaisse aussi les camps : la part d'équipe le flatterait. On le compare au jungler adverse, qui en encaisse autant.
      if (me.role === 'jungle') {
        if (!opp || !soak(opp)) return [null, 'Pas de jungler adverse pour comparer, et les camps faussent le total.'];
        const r = soak(me) / soak(opp); const same = jobOf(dd.champ(opp.champ.key), 'jungle', build(opp, dd))?.key === 'tank'; const tank = job.key === 'tank'; const need = tank === same ? 0.95 : tank ? 1.15 : 0.75; // un combattant n'encaisse pas autant qu'un tank adverse
        return [rate(r, need, need - 0.2), `${nf(soak(me) / min)} dégâts ${what} par minute, contre ${nf(soak(opp) / min)} pour ${opp.champ.name}, l'autre jungler${same ? ', tank aussi' : ''}.`, 'Comparé au jungler adverse, car les camps comptent dans ce total.'];
      }
      const [ok, ko] = me.role === 'utility' ? [0.2, 0.15] : job.key === 'tank' ? [0.23, 0.19] : [0.2, 0.16]; const r = rank(soak);
      return [rate(v, ok, ko), `${pc(v)} des dégâts ${what} par ton équipe, ${ORD[r]} sur 5.`, 'Une part égale serait de 20\u00a0%.'];
    },
    cc() {
      if (!known('cc')) return [null, 'Temps de contrôle absent de cette source.'];
      const r = rank((p) => p.cc); const v = SOFT_CC.has(me.champ.id) ? null : r <= 2 ? 'ok' : r === 3 ? 'mid' : 'ko';
      return [v, `${nf(me.cc)} secondes de contrôle sur leurs champions, ${ORD[r]} de ton équipe${opp && Number.isFinite(opp.cc) ? ` (${opp.champ.name} : ${nf(opp.cc)})` : ''}.`, v ? null : 'Non jugé : ton champion contrôle peu.'];
    },
    present() {
      if (alive.length < 4) return [null, `Seulement ${alive.length} combat${s(alive.length)} groupé${s(alive.length)} pendant que tu étais en vie.`];
      const v = mineIn.length / alive.length; const side = SPLIT.has(me.champ.id) && v < 0.7; return [side ? null : rate(v, 0.7, 0.5), `Présent à ${mineIn.length} combats groupés sur ${alive.length} pendant que tu étais en vie.`, side ? 'Non jugé : ton champion joue souvent une voie de côté.' : null];
    },
    targets() {
      if (!top.length) return [null, 'Aucune menace identifiée.'];
      const x = [`Leurs deux menaces, ${names} : ${aim.hitDied} mort${s(aim.hitDied)}, dont ${aim.hit} avec toi. Les trois autres : ${aim.restDied}, dont ${aim.rest} avec toi.`];
      if (dealt) x.push(`Sur les ennemis tués, ${pc(dealt.me)} de tes dégâts sont allés sur ces deux-là, contre ${pc(dealt.team)} pour tes alliés.`);
      const v = aimVerdict(aim); const free = FREE_AIM.has(job.key);
      return [free ? null : v, x.join(' '), free ? job.key === 'shoot' ? 'Non jugé : un tireur frappe d\'abord ce qui est à portée sans danger.' : 'Non jugé : un tank protège aussi ses alliés, ce que les données ne montrent pas.' : v ? null : 'Trop peu de morts pour juger.'];
    },
    trade() {
      if (mineIn.length < 4) return [null, `Seulement ${mineIn.length} combat${s(mineIn.length)} groupé${s(mineIn.length)} avec toi.`];
      const v = lost.length / mineIn.length; return [v <= 0.2 ? 'ok' : v >= 0.4 ? 'ko' : 'mid', lost.length ? `${lost.length} combat${s(lost.length)} sur ${mineIn.length} où tu meurs sans avoir participé à la mort d'une de leurs menaces, et sans gagner le combat.` : `Aucun combat perdu où tu meurs sans avoir touché une de leurs menaces, sur ${mineIn.length}.`];
    },
    damage() {
      if (!sum(allies, dmg)) return [null, 'Dégâts absents de cette source.'];
      const r = rank(dmg); const v = share(dmg); const last = ['fighter', 'duel'].includes(job.key) ? 4 : 3; const vs = opp && dmg(opp) ? dmg(me) / dmg(opp) : null;
      return [r <= last - 1 ? 'ok' : r === last ? 'mid' : 'ko', `${pc(v)} des dégâts de ton équipe, ${ORD[r]} sur 5${vs ? `, avec ${nf(dmg(me) / min)} par minute contre ${nf(dmg(opp) / min)} pour ${opp.champ.name}` : ''}.`];
    },
    first() {
      if (mineIn.length < 4) return [null, `Seulement ${mineIn.length} combat${s(mineIn.length)} groupé${s(mineIn.length)} avec toi.`];
      const n = mineIn.filter((f) => f.first).length; const v = n / mineIn.length; const lead = job.key === 'engage'; // celui qui engage tombe parfois en premier : seuil plus large
      return [v <= (lead ? 0.3 : 0.15) ? 'ok' : v >= (lead ? 0.5 : 0.3) ? 'ko' : 'mid', n ? `${n} combat${s(n)} sur ${mineIn.length} où tu tombes en premier.` : `Jamais la première victime, sur ${mineIn.length} combats.`];
    },
    help() {
      if (me.heal === undefined && me.shield === undefined) return [null, 'Soins et boucliers donnés aux alliés : fournis seulement avec ta clé Riot.'];
      const other = opp && jobOf(dd.champ(opp.champ.key), opp.role)?.key === 'protect' && help(opp) ? opp : null; const text = `${nf(help(me) / min)} points de vie soignés ou protégés chez tes alliés par minute`;
      return other ? [rate(help(me) / help(other), 0.9, 0.65), `${text}, contre ${nf(help(other) / min)} pour ${other.champ.name}.`] : [null, `${text}.`, 'Non jugé : l\'autre support ne joue pas ce rôle.'];
    },
    vision() {
      if (!opp?.vision) return [null, 'Pas d\'adversaire direct pour comparer.'];
      return [rate(me.vision / opp.vision, 0.95, 0.75), `${f1(me.vision / min)} de vision par minute, contre ${f1(opp.vision / min)} pour ${opp.champ.name}.`];
    },
  };
  const checks = PLAN[job.key].map((key) => { const [verdict, text, note = null] = make[key](); return { key, label: LABEL[key], verdict, text, note }; });
  const judged = checks.filter((x) => x.verdict); const w = (x) => (x.key === PLAN[job.key][0] ? 2 : 1);
  const raw = judged.length >= (job.key === 'duel' || FREE_AIM.has(job.key) ? 2 : 3) ? sum(judged, (x) => ({ ok: 1, mid: 0.5, ko: 0 })[x.verdict] * w(x)) / sum(judged, w) : null;
  const v = raw !== null && judged.some((x) => x.verdict === 'ko') ? Math.min(raw, 0.69) : raw; // un critère manqué : le rôle n'est pas entièrement rempli
  const weak = checks.find((x) => x.verdict === 'ko') || (v !== null && v < 0.7 ? checks.find((x) => x.verdict === 'mid') : null);
  return { job: job.key, label: job.label, what: job.what, note: job.note, checks, judged: judged.length, score: v, verdict: v === null ? null : v >= 0.7 ? 'Rôle rempli' : v >= 0.4 ? 'Rempli en partie' : 'Pas rempli',
    fix: weak ? { key: weak.key, label: weak.label, text: FIX[weak.key].do } : null, aim, dealt: dealt && { me: dealt.me, team: dealt.team }, targets: list, freeAim: FREE_AIM.has(job.key),
    missed: missed.map((f) => ({ t: f.t, us: f.wonK, them: f.lostK })), lost: lost.map((f) => f.t), detail: seen.length >= 5 };
}

export const ROLE_NEED = 5;
/** Le même bilan sur plusieurs parties, un par rôle joué. `games` : de la plus récente à la plus ancienne. */
export function roleTrend(games) {
  const l = games.map((g) => ({ r: g.coach?.role, champ: g.me?.champ })).filter((x) => x.r).slice(0, 50); const keys = [...new Set(l.map((x) => x.r.job))];
  return keys.map((job) => {
    const mine = l.filter((x) => x.r.job === job); const base = { job, label: JOBS[job].label, what: JOBS[job].what, games: mine.length, need: ROLE_NEED, champs: [...new Map(mine.map((x) => [x.champ.key, x.champ])).values()].slice(0, 5) };
    if (mine.length < ROLE_NEED) return { ...base, checks: [], weak: null, aim: null };
    const checks = PLAN[job].map((key) => { const v = mine.map((x) => x.r.checks.find((k) => k.key === key)?.verdict).filter(Boolean); return { key, label: LABEL[key], of: v.length, ok: v.filter((x) => x === 'ok').length, mid: v.filter((x) => x === 'mid').length, ko: v.filter((x) => x === 'ko').length }; }).filter((x) => x.of >= ROLE_NEED);
    const bad = checks.filter((x) => x.ko / x.of >= 0.4).sort((a, b) => b.ko / b.of - a.ko / a.of)[0];
    // Toutes les morts mises ensemble : bien plus solide que la moyenne de petites parties.
    const aim = { hit: sum(mine, (x) => x.r.aim.hit), hitDied: sum(mine, (x) => x.r.aim.hitDied), rest: sum(mine, (x) => x.r.aim.rest), restDied: sum(mine, (x) => x.r.aim.restDied) };
    return { ...base, checks, aim: aim.hitDied >= 10 && aim.restDied >= 10 ? { ...aim, verdict: FREE_AIM.has(job) ? null : aimVerdict(aim) } : null, weak: bad ? { ...bad, text: FIX[bad.key].do, at: FIX[bad.key].at } : null };
  }).sort((a, b) => b.games - a.games);
}
/** Ligne « Pour toi » du plan : seulement si le même défaut revient avec ce rôle. */
export const roleAdvice = (trends, champ, role) => { const w = trends.find((t) => t.job === jobOf(champ, role)?.key)?.weak; return w ? { key: `role-${w.key}`, at: w.at, text: w.text } : null; };
