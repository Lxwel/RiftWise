/**
 * Suivi MANUEL des sorts d'invocateur adverses.
 *
 * Le jeu n'indique pas quand un adversaire utilise un sort : le chrono part quand le joueur le signale
 * (clic ou raccourci). La règle de Riot sur ce type de suivi n'est pas claire et certaines plateformes
 * l'interdisent : il reste donc réservé au mode Entraînement et aux parties personnalisées.
 * Les ultimes adverses ne sont jamais suivis, même à la main : Riot l'interdit explicitement.
 */
export class SpellTracker {
  constructor() { this.reset(); }
  reset() { this.used = new Map(); this.cosmic = new Set(); }

  static allowed({ mode, isCustom }) { return mode === 'PRACTICETOOL' || isCustom === true; }

  static cooldown(base, haste) { return base * (100 / (100 + haste)); }

  haste(player, dd) { return player.summonerHaste + (this.cosmic.has(player.key) ? dd.cosmicHaste : 0); }

  toggleCosmic(key) { if (!this.cosmic.delete(key)) this.cosmic.add(key); }

  /** Premier signalement : lance le chrono. Second signalement : l'annule (erreur de saisie). */
  toggle(player, slot, now, dd) {
    const spell = player.spells[slot];
    const id = `${player.key}|${slot}`;
    if (!spell || !this.trackable(spell)) return null;
    const cur = this.used.get(id);
    if (cur && cur.ready > now) { this.used.delete(id); return null; }
    const cd = SpellTracker.cooldown(spell.cooldown, this.haste(player, dd));
    const entry = { spell: spell.key, at: now, cd, ready: now + cd };
    this.used.set(id, entry);
    return entry;
  }

  /** Décale un chrono en cours quand le sort a été vu avec retard. */
  shift(key, slot, seconds) {
    const cur = this.used.get(`${key}|${slot}`);
    if (cur) { cur.at += seconds; cur.ready += seconds; }
  }

  // Le châtiment fonctionne par charges : un chrono unique serait faux.
  trackable(spell) { return spell.cooldown > 0 && !spell.key?.includes('Smite'); }

  view(players, now, dd) {
    return players.filter((p) => !p.ally).map((p) => ({
      key: p.key, champ: p.champ, role: p.role, haste: this.haste(p, dd), cosmic: this.cosmic.has(p.key),
      spells: p.spells.map((s, slot) => {
        if (!s) return null;
        const u = this.used.get(`${p.key}|${slot}`);
        const active = u && u.spell === s.key && u.ready > now && u.at <= now + 1;
        return { key: s.key, name: s.name, trackable: this.trackable(s), cd: Math.round(SpellTracker.cooldown(s.cooldown, this.haste(p, dd))), left: active ? u.ready - now : 0, readyAt: active ? u.ready : null };
      }),
    }));
  }
}
