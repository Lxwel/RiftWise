import { readFileSync } from 'node:fs';

/**
 * Premier tour de jungle : par où commencer, full clear ou pas, invade ou pas, et où disputer le premier combat.
 *
 * Tout est établi AVANT que la partie se joue : les champions, le côté de la carte et tes objets de départ. Rien ne dépend du score.
 * Temps de la saison 2026 : buffs, loups et corbins à 0:55, Gromp et Krugs à 1:07, crabes à 2:55.
 */
const C = JSON.parse(readFileSync(new URL('../data/champions.json', import.meta.url), 'utf8'));
const DUEL = { strong: new Set(C.duel.strong), weak: new Set(C.duel.weak) };
const STYLE = (c) => Object.keys(C.jungle).find((k) => C.jungle[k].includes(c.id)) || null;
export const NAME = { blue: 'Buff bleu', gromp: 'Gromp', wolves: 'Loups', raptors: 'Corbins', red: 'Buff rouge', krugs: 'Krugs' };
const FULL = { blue: ['blue', 'gromp', 'wolves', 'raptors', 'red', 'krugs'], red: ['red', 'krugs', 'raptors', 'wolves', 'blue', 'gromp'] };
const THREE = { blue: ['blue', 'red', 'krugs'], red: ['red', 'blue', 'gromp'] };

/** Rapport de force en un contre un au premier tour : 1 en ta faveur, -1 contre toi, null si l'un des deux est inconnu de la fiche. */
export function duel(me, foe) {
  if (!me || !foe) return null; const v = (c) => (DUEL.strong.has(c.id) ? 2 : DUEL.weak.has(c.id) ? 0 : STYLE(c) ? 1 : null); const a = v(me); const b = v(foe);
  return a === null || b === null ? null : Math.sign(a - b);
}

// ---------- Vrai premier tour, lu dans une chronologie officielle ----------
/** Camps de l'équipe bleue. Ceux de l'équipe rouge sont symétriques. */
const SPOT = { blue: [3800, 7900], gromp: [2100, 8450], wolves: [3800, 6500], raptors: [7000, 5400], red: [7800, 4000], krugs: [8400, 2700] };
const MAP = 14820;
/** @param frames [{t, x, y, jcs}] relevé par minute d'un joueur ; @param kills heures de ses kills et assists */
export function readClear(frames, team, kills = []) {
  const at = (s) => frames.find((f) => Math.abs(f.t - s) <= 6 && f.x !== undefined); const one = at(60); const four = at(240);
  if (!one || !four || four.jcs === undefined) return null;
  const near = (f, side) => { const p = side === 100 ? [f.x, f.y] : [MAP - f.x, MAP - f.y]; return Object.entries(SPOT).map(([k, s]) => [k, Math.hypot(p[0] - s[0], p[1] - s[1])]).sort((a, b) => a[1] - b[1])[0]; };
  const foe = team === 100 ? 200 : 100; const [camp, dist] = near(one, team);
  return {
    start: dist <= 1500 ? camp : null, cs: four.jcs, camps: Math.floor(four.jcs / 4), first: kills.filter((t) => t <= 240).sort((a, b) => a - b)[0] ?? null,
    // Un relevé par minute : une visite entre deux relevés n'est pas vue.
    invade: [60, 120, 180, 240].some((s) => { const f = at(s); return f && near(f, foe)[1] <= 1500; }),
  };
}
export function clearFromTimeline(timeline, pid, team) {
  const fr = (timeline?.info?.frames || []).slice(0, 6); if (fr.length < 5) return null;
  const frames = fr.map((f) => { const p = f.participantFrames?.[pid]; return { t: f.timestamp / 1000, x: p?.position?.x, y: p?.position?.y, jcs: p?.jungleMinionsKilled }; });
  const kills = fr.flatMap((f) => f.events || []).filter((e) => e.type === 'CHAMPION_KILL' && (e.killerId === pid || e.assistingParticipantIds?.includes(pid))).map((e) => e.timestamp / 1000);
  return readClear(frames, team, kills);
}
/** Habitudes de premier tour des meilleurs mains. Rien sous huit parties. */
export function clearStats(games) {
  const l = games.filter((g) => g.role === 'jungle' && g.t?.clear); if (l.length < 8) return null; const rate = (f) => l.filter(f).length / l.length; const known = l.filter((g) => ['blue', 'red'].includes(g.t.clear.start));
  return { games: l.length, players: new Set(l.map((g) => g.who)).size, blue: known.length >= 6 ? known.filter((g) => g.t.clear.start === 'blue').length / known.length : null,
    full: rate((g) => g.t.clear.camps >= 6), early: rate((g) => g.t.clear.first !== null), invade: rate((g) => g.t.clear.invade), camps: [...l].map((g) => g.t.clear.camps).sort((a, b) => a - b)[Math.floor(l.length / 2)] };
}

// ---------- Objets de départ ----------
const PET = { 1101: 'Chardent ralentit tes cibles une fois adulte : bon pour ganker, mais pas encore au premier tour.', 1102: 'Saute-nuages te rend plus rapide depuis les hautes herbes une fois adulte : bon pour bouger entre les voies.', 1103: 'Ixamandre te donne un bouclier une fois adulte : bon pour entrer en premier dans un combat.' };
export function readStart(ids) {
  if (!ids?.length) return null; const pet = ids.find((i) => PET[i]); const pots = ids.filter((i) => [2003, 2031].includes(i)).length;
  if (!pet) return { ok: false, text: 'Tu n\'as pas de familier de jungle. Achète-le avant de sortir : sans lui, chaque camp prend plus de temps et de PV.' };
  return { ok: true, text: `${PET[pet]} ${pots ? 'Ta potion te permet de finir ton tour, puis de disputer le crabe.' : 'Sans potion, rentre à la base après ton tour si tu as moins de la moitié de tes PV.'}` };
}

// ---------- Conseil ----------
/**
 * @param A voie visée (résultat de rateLane), @param botSide vrai si le premier tour doit finir en bas,
 * @param stats habitudes des mains (clearStats) ou null, @param items objets de départ ou null
 */
export function firstClear({ me, foe, team, A, laneA, botSide, stats = null, items = null, level }) {
  const style = STYLE(me); const d = duel(me, foe); const f = foe?.name; const foeStyle = foe && STYLE(foe); const end = botSide ? 'en bas' : 'en haut'; const low = level === 'bas';
  const buff = team ? ((team === 'ORDER') === botSide ? 'blue' : 'red') : null;
  // Trois camps seulement si le champion gank bien tôt ET que la voie s'y prête. Les vraies parties des mains ont le dernier mot.
  let three = style === 'gank' && A.score >= 1.2; let from = null;
  if (stats && three && stats.full >= 0.7) { three = false; from = 'mains'; } else if (stats && !three && stats.camps <= 4 && stats.early >= 0.4 && A.score >= 0.8) { three = true; from = 'mains'; }
  const camps = (b) => (three ? THREE : FULL)[b].map((k) => NAME[k]);
  const route = buff ? { [team]: camps(buff) } : { ORDER: camps(botSide ? 'blue' : 'red'), CHAOS: camps(botSide ? 'red' : 'blue') };
  const why = from ? `${me.name} : ses meilleurs mains ${three ? 'prennent peu de camps avant 4:00 et gankent tôt' : 'finissent leurs six camps dans la plupart de leurs parties'}.`
    : three ? `${me.name} gank bien dès le niveau 3, et ${laneA.le} s'y prête.`
      : style === 'farm' ? `${me.name} a besoin de ses camps : un gank raté au niveau 3 coûte plus qu'il ne rapporte.`
        : style === 'six' ? `${me.name} attend le niveau 6 : prends tous les camps pour y arriver vite.`
          : style === 'gank' ? 'Aucune voie n\'est assez facile à ganker au niveau 3 : garde l\'avance sûre.' : 'Six camps donnent le niveau 4 sans prendre de risque.';
  const cards = [
    three ? { q: 'Full clear ?', a: 'Non, trois camps', text: `${why} Tu peux ganker ${laneA.a} vers 2:15.`, or: `Si personne n'est avancé ${laneA.a}, reprends les camps qui restent, sans attendre dans un buisson.` }
      : { q: 'Full clear ?', a: 'Oui, six camps', text: `${why} Vise la fin vers 3:00 à 3:20.`, or: `Coupe après trois camps seulement si l'adversaire est collé à ta tour ${laneA.a === 'au milieu' ? 'du milieu' : laneA.a} quand tu passes.` },
  ];
  if (foe) {
    cards.push(d === 1 ? { q: 'Invade ?', a: 'Oui, si la voie est libre', text: `Tu gagnes le duel contre ${f} au début. Après trois camps, entre, prends un seul camp et ressors.`, or: `Annule si tu ne sais pas où est ${f}, ou si ta voie la plus proche est repoussée sous sa tour.` }
      : d === -1 ? { q: 'Invade ?', a: 'Non', text: `${f} gagne le duel au début et peut venir chez toi. Balise l'entrée de ton deuxième buff en passant.`, or: 'En cas d\'invade, laisse le camp et prends ceux d\'en face, de l\'autre côté.' }
        : { q: 'Invade ?', a: 'Seulement en réponse', text: d === 0 ? `Le duel contre ${f} est équilibré. Un gank d'un côté ? Prends ses camps de l'autre.` : `Pas de repère fiable sur le duel contre ${f}. Un gank d'un côté ? Prends ses camps de l'autre.`, or: 'Sinon, reste sur tes camps : une invade à l\'aveugle fait surtout perdre du temps.' });
    cards.push(d === 1 ? { q: 'Premier combat ?', a: `Au crabe, ${end}`, text: `Dispute le crabe à 2:55 ${end}, là où tu finis ton tour. ${f} n'a pas intérêt à t'y suivre.`, or: 'Laisse-le si deux adversaires arrivent.' }
      : d === -1 ? { q: 'Premier combat ?', a: 'Pas seul', text: `Évite ${f} en un contre un. Combats ${laneA.a}, à côté de ton allié.`, or: `Si ${f} est déjà au crabe, prends l'autre.` }
        : { q: 'Premier combat ?', a: `Avec ta voie, ${end}`, text: `Le crabe de 2:55 se joue à celui qui a la voie la plus proche. Vas-y si ton allié peut bouger en premier.`, or: 'Sinon, prends l\'autre crabe ou va ganker.' });
    if (foeStyle) cards.push({ q: `Face à ${f}`, a: { gank: 'Attends-toi à un gank tôt', six: 'Peu dangereux avant le niveau 6', farm: 'Va surtout farmer', objectifs: 'Vise les objectifs' }[foeStyle],
      text: { gank: `${f} peut ganker dès le niveau 3. Finir ton tour ${end} te place aussi pour contre-ganker.`, six: 'Prends de l\'avance avant son ultime : c\'est là que tes ganks coûtent le moins cher.', farm: 'Chaque gank réussi te met devant, car la réponse tardera. Ne lui laisse pas dix minutes de camps tranquilles.', objectifs: `Le Dragon de 5:00 est sa première cible. ${low ? 'Sois du bon côté avant 4:45, ou prends ses camps en échange.' : 'Prépare la rivière avant 4:30, ou prends ses camps en échange.'}` }[foeStyle], or: `Dès que ${f} se montre d'un côté, ses camps de l'autre côté sont libres.` });
  }
  return { kind: three ? 'three' : 'full', from, route, ends: end, cards, start: readStart(items), stats };
}
