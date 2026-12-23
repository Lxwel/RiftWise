import { app } from 'electron';

/**
 * Mises à jour depuis les versions publiées sur GitHub. Le téléchargement se fait en fond, son empreinte est vérifiée,
 * et rien ne s'installe sans un clic ou la fermeture de l'appli. Aucune vérification pendant une partie.
 */
export async function startUpdates(core) {
  const set = (u) => { core.update = { ...core.update, ...u }; core.changed(); };
  if (!app.isPackaged) { set({ state: 'dev' }); return; }
  const { autoUpdater } = (await import('electron-updater')).default;
  autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = true; autoUpdater.allowDowngrade = false;
  autoUpdater.on('checking-for-update', () => set({ state: 'recherche', error: null }));
  autoUpdater.on('update-not-available', () => set({ state: 'a-jour', at: Date.now() }));
  autoUpdater.on('update-available', (i) => set({ state: 'telechargement', next: i.version, percent: 0 }));
  let last = 0; autoUpdater.on('download-progress', (p) => { if (Date.now() - last > 800) { last = Date.now(); set({ percent: Math.round(p.percent) }); } });
  autoUpdater.on('update-downloaded', (i) => set({ state: 'prete', next: i.version, percent: 100 }));
  autoUpdater.on('error', (e) => { console.warn('[mise à jour]', e.message); set({ state: 'erreur', error: /net::|ENOTFOUND|ETIMEDOUT|ECONN/.test(e.message) ? 'Connexion impossible à GitHub.' : 'Vérification impossible pour le moment.' }); });
  const check = () => { if (!core.live && !['telechargement', 'prete'].includes(core.update.state)) autoUpdater.checkForUpdates().catch(() => {}); };
  core.on('update', (action) => { if (action === 'check') check(); else if (action === 'install' && core.update.state === 'prete' && !core.live) autoUpdater.quitAndInstall(true, true); });
  setTimeout(check, 8000); setInterval(check, 2 * 3600000);
}
