/** Petites briques communes à l'application et à l'overlay. */
import { ICONS } from './icons.js';

export const token = location.hash.slice(1).split('/')[0];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const mmss = (s) => { const v = Math.max(0, Math.floor(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
export const nf = (v, d = 0) => Number(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const kg = (g) => (Math.abs(g) >= 1000 ? `${nf(Math.abs(g) / 1000, 1)}k` : nf(Math.abs(g)));
export const sg = (g) => `${g > 0 ? '+' : g < 0 ? '−' : ''}${kg(g)}`;
export const pct = (v, d = 1) => `${nf(v * 100, d)} %`;
export const plural = (n, one, many = `${one}s`) => `${nf(n)} ${n > 1 ? many : one}`;
export const ROLE = { top: 'Haut', jungle: 'Jungle', middle: 'Milieu', bottom: 'Bas', utility: 'Support', TOP: 'Haut', JUNGLE: 'Jungle', MIDDLE: 'Milieu', BOTTOM: 'Bas', UTILITY: 'Support' };
export const ROLES = ['top', 'jungle', 'middle', 'bottom', 'utility'];

export const champ = (c, cls = '') => (c?.id ? `<img class="champ ${cls}" src="/dd/champion/${esc(c.id)}.png" alt="${esc(c.name)}" title="${esc(c.name)}">` : `<span class="champ ${cls}" title="${esc(c?.name || 'Pas encore choisi')}"></span>`);
export const item = (id, name = '', cls = '') => (id ? `<img class="item ${cls}" src="/dd/item/${Number(id)}.png" alt="${esc(name)}" title="${esc(name)}">` : `<span class="item void ${cls}"></span>`);
export const spell = (s) => (s?.key ? `<img src="/dd/spell/${esc(s.key)}.png" alt="${esc(s.name)}" title="${esc(s.name)}">` : '');
export const rune = (r, cls = '') => (r?.icon ? `<img class="${cls}" src="/dd/perk/${esc(r.icon)}" alt="${esc(r.name)}" title="${esc(r.name)}">` : '');

export const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
export const ISSUE_ICON = { overextend: 'target', ambush: 'eye', badfight: 'swords', position: 'shield', recall: 'coin', give: 'flag', slowitem: 'coin', isolated: 'target', beforeObj: 'swords', absent: 'flag', windows: 'group', gold: 'coin', farm: 'cs', vision: 'eye', defence: 'shield', lane: 'swords', blind: 'eye', wave: 'cs', lateobj: 'flag', target: 'target' };
export const top = (title, sub, tools = '') => `<div class="drag"></div><div class="top"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${tools ? `<div class="tools">${tools}</div>` : ''}</div>`;
export const more = (label, to) => `<button class="link" data-act="go" data-to="${to}">${label} ${ic('arrow')}</button>`;
export const outcome = (w) => (w === null || w === undefined ? '<span class="none">Terminée</span>' : w ? '<span class="win">Victoire</span>' : '<span class="lose">Défaite</span>');
export const day = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const delta = (v) => (v ? `<span class="${v > 0 ? 'up' : 'down'} num">${v > 0 ? '▲ +' : '▼ −'}${nf(Math.abs(v), 1)}</span>` : '');
export const ring = (wins, games, big) => { const c = 2 * Math.PI * 41; const p = games ? wins / games : 0; return `<svg class="ring${big ? ' big' : ''}" viewBox="0 0 100 100" role="img" aria-label="${Math.round(p * 100)} % de victoires"><circle cx="50" cy="50" r="41" fill="none" stroke="${big ? 'var(--perd)' : '#33404b'}" stroke-width="9"/><circle cx="50" cy="50" r="41" fill="none" stroke="var(--gagne)" stroke-width="9" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="${big ? 50 : 57}" text-anchor="middle" font-size="21">${big ? games : `${Math.round(p * 100)} %`}</text>${big ? '<text x="50" y="67" text-anchor="middle" font-size="13" style="font-weight:400">parties</text>' : ''}</svg>`; };

/** Cartes de chiffres communes à l'accueil et aux statistiques. */
export const kpiCards = (st) => `<div class="card kpi">${ring(st.wins, st.games)}<div><span class="l">Winrate</span><small>${plural(st.wins, 'victoire')}, ${plural(st.games - st.wins, 'défaite')}</small><small>${st.games > 1 ? `${st.games} dernières parties` : 'dernière partie'}</small></div></div>
  <div class="card kpi">${ic('swords')}<div><span class="l">KDA moyen</span><b>${nf(st.k, 1)} / ${nf(st.d, 1)} / ${nf(st.a, 1)}</b><small>${nf(st.kda, 2)}</small></div></div>
  <div class="card kpi">${ic('cs')}<div><span class="l">Sbires / min</span><b>${nf(st.cs, 1)}</b>${st.delta ? delta(st.delta.cs) : ''}</div></div>
  <div class="card kpi">${ic('eye')}<div><span class="l">Vision / min</span><b>${nf(st.vision, 1)}</b>${st.delta ? delta(st.delta.vision) : ''}</div></div>`;

/** Courbe d'évolution. Une seule échelle ; `fmt` met en forme les valeurs. */
export function lineChart(id, series, labels, { fmt = (v) => nf(v, 1), fill = false, h = 210, zero = true, last = '' } = {}) {
  const W = 620; const L = 58; const R = 22; const T = 26; const B = 26; const all = series.flatMap((s) => s.values); if (!all.length) return '';
  let lo = zero ? 0 : Math.min(...all); let hi = Math.max(...all); if (!zero) { lo = Math.floor((lo - 4) / 20) * 20; hi = Math.ceil((hi + 4) / 20) * 20; }
  const span = hi - lo || 1; const st = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => span / s <= 4.5) || 1000; hi = lo + Math.max(st, Math.ceil(span / st) * st);
  const n = labels.length; const x = (i) => L + (n > 1 ? i / (n - 1) : 0.5) * (W - L - R); const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (h - T - B);
  let g = ''; for (let v = lo; v <= hi + 1e-9; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rive)"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(v))}</text>`;
  const S = series.map((s) => { const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(''); return `${fill ? `<path d="${d}L${x(n - 1)} ${y(lo)}L${x(0)} ${y(lo)}Z" fill="url(#f-${id})"/>` : ''}<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>${s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}" stroke="var(--lit)" stroke-width="1.500"/>`).join('')}`; }).join('');
  const hits = labels.map((l, i) => `<rect x="${x(i) - (W - L - R) / Math.max(1, n - 1) / 2}" y="${T}" width="${(W - L - R) / Math.max(1, n - 1)}" height="${h - T - B}" fill="transparent"><title>${esc(l)} : ${series.map((s) => `${s.name} ${fmt(s.values[i])}`).join(', ')}</title></rect>`).join('');
  const e = series[0].values.at(-1); const tag = last ? `<g><rect x="${W - R - 62}" y="${Math.max(2, y(e) - 34)}" width="66" height="22" rx="4" fill="#0b1520" stroke="var(--or2)"/><text x="${W - R - 29}" y="${Math.max(2, y(e) - 34) + 15.500}" text-anchor="middle" style="fill:var(--or);font-weight:600">${esc(last)}</text></g>` : '';
  return `${series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color};border-radius:50%"></i>${esc(s.name)}</span>`).join('')}</div>` : ''}<div class="chart"><svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(series.map((s) => `${s.name} : ${s.values.map(fmt).join(', ')}`).join('. '))}"><defs><linearGradient id="f-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--or)" stop-opacity=".32"/><stop offset="1" stop-color="var(--or)" stop-opacity="0"/></linearGradient></defs>${g}${S}${tag}${hits}<text x="${x(0)}" y="${h - 6}">${esc(labels[0])}</text>${n > 1 ? `<text x="${x(n - 1)}" y="${h - 6}" text-anchor="end">${esc(labels.at(-1))}</text>` : ''}</svg></div>`;
}

export async function api(path, body) {
  const res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-token': token, ...(body !== undefined && { 'Content-Type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `Erreur ${res.status}`);
  return data;
}

export function stream(onState, on = {}) {
  const es = new EventSource(`/api/stream?token=${encodeURIComponent(token)}`);
  es.onmessage = (e) => onState(JSON.parse(e.data));
  for (const [k, f] of Object.entries(on)) es.addEventListener(k, (e) => f(JSON.parse(e.data)));
  es.onerror = () => (es.readyState === 2 ? on.refused?.() : on.offline?.());
  return es;
}

/** Met à jour le DOM sans le remplacer : un bouton garde son focus et reste cliquable pendant les rafraîchissements. */
export function morph(el, html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const sync = (a, b) => {
    const A = [...a.childNodes]; const B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) a.append(n);
      else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) o.replaceWith(n);
      else if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; } else if (n.nodeType === 1) {
        for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && !(o.nodeName === 'DETAILS' && name === 'open')) o.removeAttribute(name);
        for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
        if (o.type === 'checkbox' && o.checked !== n.hasAttribute('checked')) o.checked = n.hasAttribute('checked');
        if (o === document.activeElement && /INPUT|SELECT/.test(o.nodeName)) return;
        sync(o, n);
      }
    });
    A.slice(B.length).forEach((n) => n.remove());
  };
  sync(el, t.content);
}
