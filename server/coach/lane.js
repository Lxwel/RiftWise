import { round1, sum } from '../util.js';

/** Repères de sbires par minute : objectifs d'entraînement raisonnables, pas une moyenne officielle. */
export const CS_GOAL = { top: 7, jungle: 6, middle: 7.5, bottom: 8 };
const TIP = {
  top: 'En haut, un avantage se garde avec la vague : gèle-la près de ta tour quand tu mènes, pousse-la avant chaque retour.',
  jungle: 'En jungle, chaque détour sans résultat coûte des camps : planifie le prochain camp avant de quitter une voie.',
  middle: 'Au milieu, pousse la vague avant chaque déplacement : l\'adversaire doit choisir entre te suivre et perdre des sbires.',
  bottom: 'En bas, rentre avec ton support, juste après avoir poussé la vague, pour ne perdre ni sbires ni plaques.',
  utility: 'En support, compte plutôt ta vision et tes déplacements : les sbires reviennent à ton tireur.',
};

export function analyzeLane(c, deaths) {
  const fmt = (v) => v.toLocaleString('fr-FR').replace(/\u202f/g, ' ');
  const { me, opp, M } = c; const end = Math.min(840, M.duration);
  const marks = [5, 10, 15].filter((m) => m * 60 <= M.duration + 20).map((m) => {
    const v = (id, k) => { const x = c.at(m * 60, id, k); return x === undefined ? null : Math.round(x); };
    return { min: m, cs: v(me.id, 'cs'), oppCs: opp && v(opp.id, 'cs'), gold: v(me.id, 'gold'), oppGold: opp && v(opp.id, 'gold'), level: Math.floor(c.at(m * 60, me.id, 'level') || 1), oppLevel: opp && Math.floor(c.at(m * 60, opp.id, 'level') || 1) };
  });
  const rate = (a, b) => (M.duration < a + 120 ? null : round1(((c.at(Math.min(b, M.duration), me.id, 'cs') || 0) - (c.at(a, me.id, 'cs') || 0)) / ((Math.min(b, M.duration) - a) / 60)));
  const phases = [{ label: '0 à 10 min', v: rate(60, 600) }, { label: '10 à 20 min', v: rate(600, 1200) }, { label: 'après 20 min', v: rate(1200, 1e9) }].filter((p) => p.v !== null);
  const early = c.shops.filter((s) => s.t < end + 120);
  const recalls = early.map((s) => {
    // Sbires pris dans la minute du retour, comparés au rythme habituel : estimation de la vague perdue.
    const pace = ((c.at(end, me.id, 'cs') || 0) / (end / 60)); const got = (c.at(s.t + 45, me.id, 'cs') || 0) - (c.at(Math.max(0, s.t - 45), me.id, 'cs') || 0);
    return { t: s.t, held: s.held === undefined ? null : Math.round(s.held), afterDeath: s.afterDeath, lostCs: me.role === 'utility' ? null : Math.max(0, Math.round(pace * 1.5 - got)) };
  });
  const laneDeaths = deaths.filter((d) => d.t < end); const roleLane = { top: 'top', middle: 'middle', bottom: 'bottom', utility: 'bottom' }[me.role];
  const plates = roleLane ? { us: M.events.filter((e) => e.type === 'plate' && e.lane === roleLane && c.mine(e)).length, them: M.events.filter((e) => e.type === 'plate' && e.lane === roleLane && !c.mine(e)).length } : null;
  const tower = roleLane ? M.events.find((e) => e.type === 'tower' && e.lane === roleLane) : null;
  const m10 = marks.find((m) => m.min === 10); const notes = [];
  if (m10 && opp) {
    const g = m10.gold - m10.oppGold; const cs = m10.cs - m10.oppCs;
    notes.push(g > 500 ? `Voie gagnée : ${fmt(g)} or d'avance sur ${opp.champ.name} à 10 min.` : g < -500 ? `Voie perdue : ${fmt(-g)} or de retard sur ${opp.champ.name} à 10 min${laneDeaths.length ? `, avec ${laneDeaths.length} mort${laneDeaths.length > 1 ? 's' : ''}` : ''}${cs < -10 ? ` et ${-cs} sbires de moins` : ''}.` : `Voie équilibrée face à ${opp.champ.name} à 10 min.`);
  }
  if (phases.length > 1 && me.role !== 'utility' && phases[1].v < phases[0].v - 1.5) notes.push(`Ton farm chute après la phase de voie : ${String(phases[0].v).replace('.', ',')} puis ${String(phases[1].v).replace('.', ',')} sbires par minute. C'est là que se perd le plus d'or facile.`);
  const costly = recalls.filter((r) => !r.afterDeath && r.lostCs >= 8);
  if (costly.length) notes.push(`${costly.length} retour${costly.length > 1 ? 's' : ''} t'${costly.length > 1 ? 'ont' : 'a'} coûté environ ${sum(costly, (r) => r.lostCs)} sbires : pousse la vague avant de partir.`);
  return { marks, phases, recalls, plates, tower: tower ? { t: tower.t, ours: c.mine(tower) } : null, deaths: laneDeaths.length, notes, tip: TIP[me.role] || null };
}
