import { round1, sum } from '../util.js';

const HEAL = new Set(['Aatrox', 'Soraka', 'Vladimir', 'Yuumi', 'Sylas', 'Fiora', 'Illaoi', 'DrMundo', 'Swain', 'Warwick', 'Briar', 'Sona', 'Nami', 'Olaf', 'Fiddlesticks', 'Kayn', 'Samira', 'Zac', 'Milio']);

export function analyzeEconomy(c, deaths, dd) {
  const { me, opp, M } = c; const min = M.duration / 60;
  const earned = Math.round(me.gold || 0); const left = c.cur(M.duration); const income = c.income();
  // Mort : or donné au tueur (300 de base) + revenu perdu pendant la réapparition.
  const deathCost = Math.round(sum(deaths, (d) => 300 + (income * d.back) / 60));
  const firstOf = (p) => (p ? c.buys.find((b) => b.who === p.id && dd.items[b.item]?.legendary) : null);
  const mine = firstOf(me); const his = firstOf(opp);
  const items = c.buys.filter((b) => b.who === me.id && dd.items[b.item]?.legendary).map((b) => ({ t: b.t, id: b.item, name: dd.items[b.item].name })).filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i);
  const idle = c.has.wallet && M.frames.length > 5 ? M.frames.filter((f) => f.t > 240 && f.t < M.duration - 60 && (f.p[me.id]?.cur || 0) >= 1500).length : null;

  const notes = []; const fits = [];
  const P = sum(c.foes, (p) => p.phys || 0); const G = sum(c.foes, (p) => p.magic || 0);
  const has = (tags) => me.items.some((i) => dd.items[i]?.tags.some((t) => tags.includes(t)));
  let bad = null;
  if (P + G > 0) {
    const m = G / (P + G);
    if (m > 0.55 && !has(['SpellBlock', 'MagicResist'])) bad = `${Math.round(m * 100)} % de leurs dégâts étaient magiques et tu n'avais aucune résistance magique.`;
    else if (m < 0.45 && !has(['Armor'])) bad = `${Math.round((1 - m) * 100)} % de leurs dégâts étaient physiques et tu n'avais aucune armure.`;
    if (bad) fits.push({ ok: false, text: bad }); else fits.push({ ok: true, text: 'Tes résistances correspondaient à leurs dégâts.' });
  }
  const healers = c.foes.filter((p) => HEAL.has(p.champ.id)).map((p) => p.champ.name);
  if (healers.length && min > 18) { const anti = me.items.some((i) => /hémorragie/i.test(dd.items[i]?.text || '')); const team = c.allies.some((p) => p.items.some((i) => /hémorragie/i.test(dd.items[i]?.text || ''))); fits.push(anti || team ? { ok: true, text: `Ton équipe avait de l'anti-soin contre ${healers.join(', ')}.` } : { ok: false, text: `Personne dans ton équipe n'avait d'anti-soin contre ${healers.join(', ')}.` }); }
  const late = mine && his && mine.t - his.t > 90 ? Math.round(mine.t - his.t) : null;
  if (late) notes.push(`Premier objet complet ${Math.round(late / 60 * 10) / 10} min après ${opp.champ.name}.`.replace('.', ','));
  if (idle >= 3) notes.push(`${idle} relevés sur la partie montrent plus de 1 500 or en poche : cet or ne servait à rien.`);
  return { earned, perMin: Math.round(earned / min), spent: left === undefined ? null : Math.max(0, Math.round(earned - left)), left: left === undefined ? null : Math.round(left), deathCost, items, first: mine ? { t: mine.t, name: dd.items[mine.item].name } : null, oppFirst: his ? { t: his.t, name: dd.items[his.item].name } : null, late, idle, fits, bad, notes, income: round1(income) };
}
