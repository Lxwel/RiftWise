/** Petites briques communes à l'application et à l'overlay. */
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

const P = {
  home: 'M12 3 2.5 11h2.7v9.5h5V14h3.6v6.5h5V11h2.7z', helm: 'M12 2C7 2 4 5.6 4 10.4V17l4.2 5V13.6L6.5 11h4.2v11h2.6V11h4.2l-1.7 2.6V22l4.2-5v-6.600C20 5.600 17 2 12 2z',
  swords: 'M3 3h3.500l6 6-2 2-6-6zM21 3h-3.500L5.700 14.800 4 13l-1.500 1.500 2.300 2.300L2 19.600 4.400 22l2.800-2.800 2.300 2.300L11 20l-1.700-1.700L21 6.500zM13.500 15.500l2-2 2.800 2.800L20 14.500l1.500 1.500-2.300 2.300L22 21l-1.200 1.200-2.900-2.700-2.300 2.300L14 20.200l1.800-1.700z',
  list: 'M3 4.500h3v3H3zm5.500 0H21v3H8.500zM3 10.500h3v3H3zm5.500 0H21v3H8.500zM3 16.500h3v3H3zm5.500 0H21v3H8.500z', bars: 'M3 13h4.500v8H3zm6.700-5h4.600v13H9.700zM16.500 3H21v18h-4.500z', pie: 'M11 3.100A9 9 0 1 0 20.900 13H11zM13 2v9h9a9 9 0 0 0-9-9z',
  gear: 'M10 2h4l.6 2.700 1.900.8 2.300-1.500 2.800 2.800-1.500 2.300.8 1.900L23.600 11.600v.8l-2.700 1.600-.8 1.900 1.500 2.300-2.800 2.800-2.300-1.500-1.900.8L14 23h-4l-.6-2.700-1.900-.8-2.300 1.500-2.800-2.800 1.500-2.300-.8-1.900L.500 13.400v-2.800l2.600-.6.800-1.900-1.500-2.300 2.800-2.800 2.300 1.500 1.900-.8zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  cs: 'M12 2.500 22 6.700l-10 4.200L2 6.700zM2 10.200l10 4.200 10-4.200v2.600L12 17 2 12.800zm0 5.200 10 4.200 10-4.200V18l-10 4.200L2 18z', eye: 'M12 5C6.500 5 2.700 9 1 12c1.700 3 5.500 7 11 7s9.300-4 11-7c-1.700-3-5.500-7-11-7zm0 2.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9zm0 2.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  target: 'M12 2a10 10 0 1 0 10 10h-2.500A7.500 7.500 0 1 1 12 4.500zM12 7a5 5 0 1 0 5 5h-2.500A2.500 2.500 0 1 1 12 9.500zM21 1l-8.500 8.500 2 2L23 3z', flag: 'M4 2h2.500v20H4zM8 3.500c4-2 7 2 13 0v10c-6 2-9-2-13 0z', group: 'M12 4a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM5 7a2.600 2.600 0 1 0 0 5.200A2.600 2.600 0 0 0 5 7zm14 0a2.600 2.600 0 1 0 0 5.200A2.600 2.600 0 0 0 19 7zM12 12.500c-3.600 0-6 2.200-6 5.500v2h12v-2c0-3.300-2.400-5.500-6-5.500zM4.800 13.500C2.300 13.500.8 15 .8 17.200V19h3.500v-1.500c0-1.500.5-2.900 1.400-4zm14.400 0h-.9c.9 1.100 1.400 2.500 1.400 4V19h3.500v-1.800c0-2.200-1.500-3.700-4-3.700z',
  coin: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm0 2.500L8 12l4 4.500 4-4.500z', shield: 'M12 2 3.500 5v7c0 5 3.500 8.500 8.500 10 5-1.500 8.500-5 8.500-10V5z', cal: 'M6 2h2.500v2.500h7V2H18v2.500h3V21H3V4.500h3zm-.500 7v9.500h13V9z', bulb: 'M12 2a7 7 0 0 0-4 12.700V17h8v-2.300A7 7 0 0 0 12 2zM8.500 18.500h7V20h-7zm1.500 2.500h4v1.500h-4z',
  minus: 'M4 10.500h16v3H4z', plus: 'M10.500 4h3v6.500H20v3h-6.500V20h-3v-6.500H4v-3h6.500z',
  pin: 'M15 2l7 7-2 1-1.500-.500-4 4 .5 4.500-1.500 1.500-4.700-4.700L3 21l-.500-.500 6.200-6.300L4 9.500 5.500 8l4.500.500 4-4L13.500 3z', chev: 'M8 3l9 9-9 9-2.500-2.500 6.500-6.500L5.500 5.500z',
  arrow: 'M13.500 5 12 6.500l4.400 4.400H3v2.200h13.400L12 17.500l1.500 1.500 7-7z', check: 'M9.500 18 3.500 12l2-2 4 4 9-9 2 2z', cross: 'M5.600 3.500 12 9.900l6.400-6.400 2.100 2.100L14.100 12l6.400 6.400-2.100 2.100L12 14.100l-6.400 6.400-2.100-2.100L9.900 12 3.500 5.600z', drake: 'M12 21c-4-1-6.500-4-6.500-8L2 7l5 1.500L6 3l5 4h2l5-4-1 5.500L22 7l-3.500 6c0 4-2.500 7-6.500 8zM8.500 12l2.700 1.700-.4 1.500L8 14zm7 0-2.700 1.700.4 1.500L16 14z', warn: 'M12 2.500 23 21H1zM10.900 9l.3 6h1.600l.3-6zm1.100 7.200a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z', phone: 'M7 1.500h10a1.500 1.500 0 0 1 1.500 1.500v18a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 21V3A1.500 1.500 0 0 1 7 1.500zM8 5v12h8V5zm4 13.500a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z', reload: 'M12 4a8 8 0 0 1 6.500 3.300L21 5v7h-7l2.600-2.700A5.500 5.500 0 0 0 6.700 10.500H4.100A8 8 0 0 1 12 4zm7.900 9.500A8 8 0 0 1 5.500 16.700L3 19v-7h7l-2.600 2.700a5.500 5.500 0 0 0 9.900-1.200z', cap: 'M12 4 1 9l11 5 8-3.600V17h2V9zM5 12.800V17c2 2 4.500 3 7 3s5-1 7-3v-4.200L12 16z',
};
export const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${P[n]}"/></svg>`;
export const ISSUE_ICON = { overextend: 'target', ambush: 'eye', badfight: 'swords', position: 'shield', recall: 'coin', give: 'flag', slowitem: 'coin', isolated: 'target', beforeObj: 'swords', absent: 'flag', windows: 'group', gold: 'coin', farm: 'cs', vision: 'eye', defence: 'shield', lane: 'swords', blind: 'eye', wave: 'cs', lateobj: 'flag' };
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
