import { readJson } from './util.js';

/** Notes de version. Le même fichier est joint à chaque version sur GitHub : l'appli peut les montrer avant d'installer. */
export const NEWS = new URL('../ui/nouveautes.json', import.meta.url);
export const newer = (a, b) => { const [x, y] = [a, b].map((v) => String(v || '0').split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

const text = (x, max) => (typeof x === 'string' ? x.slice(0, max) : ''); const lines = (l) => (Array.isArray(l) ? l.filter((x) => typeof x === 'string').slice(0, 12).map((x) => x.slice(0, 240)) : []);
/** Contenu téléchargé : seuls les champs attendus sont gardés, en texte brut et de taille limitée. */
export function cleanNews(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((n) => /^\d+\.\d+\.\d+$/.test(n?.version)).slice(0, 30).map((n) => ({
    version: n.version, title: text(n.title, 120), intro: text(n.intro, 400), new: lines(n.new), better: lines(n.better), fixed: lines(n.fixed),
    highlights: (Array.isArray(n.highlights) ? n.highlights : []).slice(0, 4).map((h) => ({ icon: /^\w{1,20}$/.test(h?.icon) ? h.icon : 'star', title: text(h?.title, 60), text: text(h?.text, 220), to: /^[a-z]{1,20}$/.test(h?.to) ? h.to : null, img: /^[\w.-]{1,60}\.webp$/.test(h?.img) ? h.img : null })),
  })).sort((a, b) => (newer(a.version, b.version) ? -1 : 1));
}
export const localNews = () => cleanNews(readJson(NEWS, []));
/** Versions strictement après `from`, jusqu'à `to` compris. */
export const between = (list, from, to) => list.filter((n) => newer(n.version, from) && !newer(n.version, to));
