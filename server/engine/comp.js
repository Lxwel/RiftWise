/**
 * Lecture rapide d'une composition, à partir des données publiques du jeu : type de dégâts, résistance,
 * et mots-clés des descriptions de compétences (contrôles, déplacements).
 */
const CC = /étourdi|immobilis|enracin|charm|terrifi|fait fuir|provoqu|endor|polymorph|projet[^.]{0,30}airs|dans les airs|suppression|entrav|neutralis/i;
const DASH = /se rue|ruée|(?<!re)bondi|se téléport|se précipite|fonce|s'élance|s’élance|plonge|se projette|saute|charge (?:vers|dans|sur)/i;

/** Dégâts surtout magiques ? D'abord les descriptions des compétences, sinon les notes de Riot, absentes pour les champions récents. */
export function isMagic(c, kit = c.kit) {
  if (c.tags.includes('Marksman')) return false;
  if (kit && kit.magic !== kit.phys) return kit.magic > kit.phys;
  if (c.info.magic || c.info.attack) return c.info.magic > c.info.attack;
  return c.tags.includes('Mage') || c.tags[0] === 'Support';
}

export const readKit = (spells = []) => {
  const texts = spells.map((s) => `${s.description || ''} ${s.tooltip || ''}`.replace(/<[^>]+>/g, ' '));
  const count = (re) => (texts.join(' ').match(re) || []).length;
  return { magic: count(/dégâts magiques/gi), phys: count(/dégâts physiques/gi), cc: texts.filter((t) => CC.test(t)).length, dash: texts.filter((t) => DASH.test(t)).length };
};

export function readComp(champs, kits) {
  const n = champs.length;
  if (n < 3) return null;
  const magic = champs.filter((c) => isMagic(c, kits[c.id])).length; const phys = n - magic;
  const front = champs.filter((c) => c.tags.includes('Tank') || (c.tags.includes('Fighter') && c.info.defense >= 5)).length;
  const carry = champs.filter((c) => c.tags.includes('Marksman')).length;
  const cc = champs.filter((c) => kits[c.id]?.cc > 0).length; const dash = champs.filter((c) => kits[c.id]?.dash > 0).length;
  const known = champs.filter((c) => kits[c.id]).length;
  const good = []; const bad = [];
  if (magic >= 2 && phys >= 2) good.push('Dégâts physiques et magiques'); else if (magic <= (n >= 4 ? 1 : 0)) bad.push('Presque que des dégâts physiques'); else if (phys <= (n >= 4 ? 1 : 0)) bad.push('Presque que des dégâts magiques');
  if (front >= 2) good.push('Première ligne solide'); else if (!front) bad.push('Aucune première ligne');
  if (known === n) {
    if (cc >= Math.ceil(n * 0.7)) good.push('Beaucoup de contrôles'); else if (cc <= 1) bad.push('Peu de contrôles');
    if (dash >= Math.ceil(n * 0.7)) good.push('Équipe mobile'); else if (dash <= 1) bad.push('Peu de mobilité');
  }
  if (n >= 4 && !carry) bad.push('Pas de tireur pour les tours');
  if (carry && front && good.length < 4) good.push('Tireur protégé par l\'avant');
  const style = front >= 2 && cc >= 3 ? 'Faite pour les combats groupés autour des objectifs.' : dash >= 3 && front <= 1 ? 'Faite pour attraper des cibles isolées et bouger vite.' : front === 0 ? 'Plutôt fragile : garde tes distances et cherche les bons angles.' : 'Équilibrée, sans style de jeu imposé.';
  return { style, good: good.slice(0, 4), bad: bad.slice(0, 4), partial: n < 5 };
}
