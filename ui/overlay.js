import { api, morph, stream } from './lib.js';
import { overlayHtml } from './overlayView.js';

const el = document.getElementById('ov');
const send = (action, more) => api('/api/overlay', { action, ...more }).catch(() => {});
let last = ''; let dragging = false;

/** Annonce la taille réelle du contenu : la fenêtre s'y ajuste, sans zone invisible qui gênerait le jeu. */
function measure() {
  const o = el.firstElementChild; if (!o) return;
  const r = o.getBoundingClientRect(); const sp = o.querySelector('.ov-sp')?.getBoundingClientRect(); const m = { w: r.width, h: r.height, spells: sp ? sp.top : null };
  const k = JSON.stringify(m); if (k !== last) { last = k; send('size', m); }
}
stream((s) => {
  const o = s.settings.overlay; document.body.style.opacity = o.opacity; el.style.zoom = o.scale;
  morph(el, s.live ? overlayHtml(s.live, o, s.settings.coach) : ''); requestAnimationFrame(measure);
});
document.fonts?.ready.then(measure);

el.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button')) return;
  const kind = e.target.closest('.corner') ? 'resize' : e.target.closest('.ov-top') ? 'drag' : null; if (!kind) return;
  dragging = true; el.setPointerCapture(e.pointerId); send(kind);
});
const drop = () => { if (dragging) { dragging = false; send('drop'); } };
addEventListener('pointerup', drop); addEventListener('pointercancel', drop); addEventListener('pointermove', (e) => { if (dragging && !e.buttons) drop(); });
el.addEventListener('click', (e) => {
  const o = e.target.closest('[data-ov]'); if (o) { send(o.dataset.ov); return; }
  const b = e.target.closest('[data-key]'); if (b) api('/api/spell', { key: b.dataset.key, slot: Number(b.dataset.slot) }).catch(() => {});
});
