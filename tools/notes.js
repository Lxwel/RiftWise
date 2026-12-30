import { localNews } from '../server/news.js';
import { readFileSync } from 'node:fs';

/** Notes de la version en cours, en Markdown, pour la page GitHub. */
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))); const n = localNews().find((x) => x.version === version); const part = (t, l) => (l?.length ? `\n### ${t}\n${l.map((x) => `- ${x}`).join('\n')}\n` : '');
console.log(`Télécharge **Riftwise-Installation.exe**. Si Riftwise est déjà installé, il se met à jour tout seul.\n${n ? `\n## ${n.title}\n${n.intro}\n${part('Nouveautés', n.new)}${part('Améliorations', n.better)}${part('Corrections', n.fixed)}` : ''}`);
