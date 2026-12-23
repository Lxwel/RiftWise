import { screen } from 'electron';

/**
 * Souris et overlay. Par défaut, les clics traversent l'overlay et vont au jeu. Il ne devient cliquable que lorsque
 * le curseur est sur son bandeau, son coin de redimensionnement ou les chronos de sorts, et jamais s'il est verrouillé.
 * La fenêtre ne prend pas le focus : le jeu garde le clavier.
 */
export class OverlayMouse {
  constructor(win, settings, changed) {
    this.win = win; this.settings = settings; this.changed = changed; this.size = { w: 366, h: 300, spells: null }; this.on = false; this.drag = null;
    this.timer = setInterval(() => this.tick(), 40);
  }
  get o() { return this.settings.value.overlay; }

  hit(p, b) {
    const s = this.o.scale; const x = p.x - b.x; const y = p.y - b.y;
    if (x < 0 || y < 0 || x >= b.width || y >= b.height) return false;
    return y <= 48 * s + 4 || (x >= b.width - 26 && y >= b.height - 26) || (this.size.spells !== null && y >= this.size.spells);
  }

  tick() {
    if (this.win.isDestroyed()) return clearInterval(this.timer);
    if (!this.win.isVisible()) { this.drag = null; return undefined; }
    if (this.drag) return this.follow();
    const want = !this.o.locked && this.hit(screen.getCursorScreenPoint(), this.win.getBounds());
    if (want !== this.on) { this.on = want; this.win.setIgnoreMouseEvents(!want); }
    return undefined;
  }

  start(kind) {
    if (this.o.locked) return;
    clearInterval(this.drag?.timer);
    this.drag = { kind, from: screen.getCursorScreenPoint(), b: this.win.getBounds(), scale: this.o.scale, at: Date.now() };
    this.drag.timer = setInterval(() => (this.drag ? this.follow() : null), 12);
  }

  follow() {
    const d = this.drag; const p = screen.getCursorScreenPoint();
    if (Date.now() - d.at > 20000) return this.drop(); // relâchement manqué : on n'accroche pas la fenêtre au curseur
    if (d.kind === 'drag') { this.win.setBounds({ ...d.b, x: d.b.x + p.x - d.from.x, y: d.b.y + p.y - d.from.y }); return undefined; }
    const scale = Math.round(Math.min(1.4, Math.max(0.6, d.scale * (d.b.width + p.x - d.from.x) / d.b.width)) * 50) / 50;
    if (scale !== this.o.scale) { this.settings.update({ overlay: { scale } }); this.changed(); }
    return undefined;
  }

  drop() {
    if (!this.drag) return; clearInterval(this.drag.timer); this.drag = null;
    const b = this.win.getBounds(); const base = screen.getPrimaryDisplay().bounds;
    this.settings.update({ overlay: { x: b.x - base.x, y: b.y - base.y } });
    this.place();
  }

  /** La page annonce la taille de son contenu : la fenêtre l'épouse exactement. */
  fit({ w, h, spells }) {
    if (![w, h].every((v) => Number.isFinite(v) && v > 10 && v < 3000)) return;
    this.size = { w: Math.ceil(w), h: Math.ceil(h), spells: Number.isFinite(spells) ? spells : null };
    if (this.drag?.kind === 'drag') return;
    const b = this.win.getBounds(); if (b.width !== this.size.w || b.height !== this.size.h) this.win.setBounds({ x: b.x, y: b.y, width: this.size.w, height: this.size.h });
  }

  /** Position enregistrée, ramenée à l'écran si le moniteur ou la résolution ont changé. */
  place() {
    const base = screen.getPrimaryDisplay().bounds; const x = base.x + this.o.x; const y = base.y + this.o.y;
    const a = screen.getDisplayNearestPoint({ x, y }).bounds;
    this.win.setBounds({ width: this.size.w, height: this.size.h, x: Math.min(Math.max(x, a.x - this.size.w + 120), a.x + a.width - 120), y: Math.min(Math.max(y, a.y), a.y + a.height - 40) });
  }
}
