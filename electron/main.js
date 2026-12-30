import { app, BrowserWindow, globalShortcut, Menu, shell, screen, dialog } from 'electron';
import path from 'node:path';
import { OverlayMouse } from './overlay.js';
import { startUpdates } from './updates.js';
import fs from 'node:fs';

const demo = process.argv.includes('--demo');
if (!app.requestSingleInstanceLock()) app.exit(0);

let core; let http; let mainWin; let overlay; let mouse; let hotkeySet = ''; const failed = new Set();

/** Reprend réglages, parties enregistrées et statistiques de l'ancienne version (Faille Coach), une seule fois. */
function dataDir() {
  if (process.env.FAILLE_DATA_DIR) return process.env.FAILLE_DATA_DIR;
  const dir = path.join(app.getPath('userData'), demo ? 'demo' : 'donnees');
  const old = path.join(app.getPath('appData'), 'Faille Coach', 'donnees');
  if (!demo && !fs.existsSync(dir) && fs.existsSync(old)) { try { fs.cpSync(old, dir, { recursive: true }); } catch (e) { console.warn('Reprise des données impossible :', e.message); } }
  return dir;
}

const webPreferences = { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false };

function lock(win) {
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(http.origin)) e.preventDefault(); });
}

function createMain() {
  mainWin = new BrowserWindow({ width: 1480, height: 920, minWidth: 760, minHeight: 560, backgroundColor: '#07111a', title: 'Riftwise', titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 36 }, webPreferences });
  lock(mainWin);
  mainWin.loadURL(http.url);
  mainWin.on('closed', () => { mainWin = null; app.quit(); });
}

/** Fenêtre externe transparente, posée au-dessus du jeu en mode Sans bordure. Rien n'est injecté dans le jeu. */
function createOverlay() {
  const o = core.settings.value.overlay;
  const area = screen.getPrimaryDisplay().bounds;
  overlay = new BrowserWindow({
    x: area.x + Math.min(o.x, area.width - 200), y: area.y + Math.min(o.y, area.height - 200), width: 366, height: Math.min(860, area.height - 40),
    frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false, fullscreenable: false, title: 'Riftwise overlay', webPreferences,
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  lock(overlay);
  overlay.loadURL(http.overlayUrl);
  mouse = new OverlayMouse(overlay, core.settings, () => core.changed()); mouse.place();
  overlay.on('closed', () => { overlay = null; });
}

function syncOverlay() {
  const show = Boolean(core.live) && core.settings.value.overlay.enabled;
  if (overlay && show !== overlay.isVisible()) { if (show) { mouse.place(); overlay.showInactive(); overlay.setAlwaysOnTop(true, 'screen-saver'); } else overlay.hide(); }
}

/** Les raccourcis de sorts n'existent que lorsque le suivi est autorisé, pour ne pas voler de touches au jeu. */
function syncHotkeys() {
  const h = core.settings.value.hotkeys; const spells = core.spellsAllowed;
  const wanted = core.live ? JSON.stringify([h, spells]) : '';
  if (wanted === hotkeySet) return;
  hotkeySet = wanted;
  globalShortcut.unregisterAll();
  if (!wanted) return;
  const reg = (accel, fn) => { if (!accel) return; try { if (!globalShortcut.register(accel, fn)) throw new Error('déjà utilisé'); } catch (e) { if (!failed.has(accel)) { failed.add(accel); console.warn(`Raccourci ${accel} indisponible : ${e.message}`); } } };
  reg(h.overlayToggle, () => { core.settings.update({ overlay: { enabled: !core.settings.value.overlay.enabled } }); core.changed(); });
  reg(h.overlayEdit, () => { core.settings.update({ overlay: { locked: !core.settings.value.overlay.locked } }); core.changed(); });
  if (spells) for (let i = 0; i < 5; i++) {
    reg(h.flash[i], () => core.markSpell({ index: i, slot: 'flash' }));
    reg(h.other[i], () => core.markSpell({ index: i, slot: 'other' }));
  }
}

app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });
app.on('will-quit', () => { globalShortcut.unregisterAll(); core?.stop(); });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  app.setAppUserModelId('app.riftwise.desktop');
  Menu.setApplicationMenu(null);
  if (demo) { const { startDemo } = await import('../tools/simulator.js'); await startDemo(); }
  const [{ App }, { serve }] = await Promise.all([import('../server/app.js'), import('../server/index.js')]);
  core = new App({ demo, dataDir: dataDir() });
  http = await serve(core);
  createMain(); createOverlay();
  core.on('state', () => { syncOverlay(); syncHotkeys(); });
  core.on('overlay', (action, data) => {
    if (action === 'drag' || action === 'resize') mouse.start(action);
    else if (action === 'drop') mouse.drop();
    else if (action === 'size') mouse.fit(data);
    else if (action === 'place') mouse.place();
    else if (action === 'settings' && mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); mainWin.webContents.executeJavaScript("document.querySelector('nav a[href$=\"/live\"]')?.click()").catch(() => {}); }
  });
  core.start();
  startUpdates(core).catch((e) => console.warn('[mise à jour]', e.message));
}).catch((e) => { dialog.showErrorBox('Riftwise n\'a pas pu démarrer', e.message); app.quit(); });
