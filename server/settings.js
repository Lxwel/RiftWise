import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { readJson, writeJson } from './util.js';
import { REMINDERS } from './engine/reminders.js';
import { LEVELS } from './engine/gameplan.js';

export const DEFAULTS = {
  platform: 'euw1',
  riotKey: '',
  lockfile: '',
  crawlTier: 'EMERALD',
  newsSeen: '', // dernière version dont les nouveautés ont été lues
  prenom: '', // affiché sur l'accueil à la place du pseudo
  focus: { enabled: false, key: 'overextend' }, // rappels en jeu sur un axe de travail
  lan: false, // affichage sur un autre appareil du réseau local
  lanCode: '',
  coach: { warnings: true, why: true, personal: true, level: 'auto' }, // réglages du coaching en jeu
  overlay: { enabled: true, x: 24, y: 160, opacity: 0.92, scale: 0.85, locked: false, compact: false, objectives: true, choices: true, spells: true },
  hotkeys: {
    overlayToggle: 'Ctrl+Shift+O',
    overlayEdit: 'Ctrl+Shift+E',
    // Un raccourci par adversaire, dans l'ordre du tableau (haut, jungle, milieu, bas, support).
    flash: ['1', '2', '3', '4', '5'].map((n) => `Ctrl+Shift+${n}`),
    other: ['1', '2', '3', '4', '5'].map((n) => `Ctrl+Alt+${n}`),
  },
};

export const REGION_OF = {
  euw1: 'europe', eun1: 'europe', tr1: 'europe', ru: 'europe', me1: 'europe',
  na1: 'americas', br1: 'americas', la1: 'americas', la2: 'americas',
  kr: 'asia', jp1: 'asia',
  oc1: 'sea', sg2: 'sea', tw2: 'sea', vn2: 'sea',
};
export const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];

/** Code court à recopier sur l'autre appareil : 8 caractères sans ambiguïté (ni 0/O, ni 1/I). */
export const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.randomBytes(8)].map((b) => A[b % 32]).join(''); };

export class Settings {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'settings.json');
    const saved = readJson(this.file, {});
    this.value = {
      ...DEFAULTS, ...saved,
      overlay: { ...DEFAULTS.overlay, ...saved.overlay },
      hotkeys: { ...DEFAULTS.hotkeys, ...saved.hotkeys },
      focus: { ...DEFAULTS.focus, ...saved.focus },
      coach: { ...DEFAULTS.coach, ...saved.coach },
    };
  }

  update(patch) {
    const v = this.value;
    const str = (x, max = 300) => (typeof x === 'string' && x.length <= max ? x.trim() : undefined);
    if (patch.platform in REGION_OF) v.platform = patch.platform;
    if (TIERS.includes(patch.crawlTier)) v.crawlTier = patch.crawlTier;
    if (str(patch.riotKey) !== undefined) v.riotKey = str(patch.riotKey);
    if (str(patch.lockfile, 500) !== undefined) v.lockfile = str(patch.lockfile, 500);
    if (str(patch.prenom, 30) !== undefined) v.prenom = str(patch.prenom, 30);
    if (/^\d+\.\d+\.\d+$/.test(patch.newsSeen)) v.newsSeen = patch.newsSeen;
    if (patch.coach) for (const k of ['warnings', 'why', 'personal']) if (typeof patch.coach[k] === 'boolean') v.coach[k] = patch.coach[k];
    if (LEVELS.includes(patch.coach?.level)) v.coach.level = patch.coach.level;
    if (patch.focus) {
      if (typeof patch.focus.enabled === 'boolean') v.focus.enabled = patch.focus.enabled;
      if (patch.focus.key in REMINDERS) v.focus.key = patch.focus.key;
    }
    if (typeof patch.lan === 'boolean' && patch.lan !== v.lan) {
      v.lan = patch.lan;
      v.lanCode = patch.lan ? newCode() : ''; // couper puis réactiver invalide les anciens accès
    }
    if (patch.overlay) {
      for (const k of ['enabled', 'objectives', 'choices', 'spells', 'locked', 'compact']) if (typeof patch.overlay[k] === 'boolean') v.overlay[k] = patch.overlay[k];
      for (const k of ['x', 'y']) if (Number.isFinite(patch.overlay[k])) v.overlay[k] = Math.round(patch.overlay[k]);
      if (Number.isFinite(patch.overlay.scale)) v.overlay.scale = Math.min(1.4, Math.max(0.6, patch.overlay.scale));
      if (Number.isFinite(patch.overlay.opacity)) v.overlay.opacity = Math.min(1, Math.max(0.4, patch.overlay.opacity));
    }
    if (patch.hotkeys) {
      for (const k of ['overlayToggle', 'overlayEdit']) if (str(patch.hotkeys[k], 60) !== undefined) v.hotkeys[k] = str(patch.hotkeys[k], 60);
      for (const k of ['flash', 'other']) {
        const list = patch.hotkeys[k];
        if (Array.isArray(list) && list.length === 5 && list.every((s) => str(s, 60) !== undefined)) v.hotkeys[k] = list.map((s) => s.trim());
      }
    }
    writeJson(this.file, v);
    return v;
  }

  /** Version envoyée à l'interface : la clé Riot n'en sort jamais. */
  public() {
    const { riotKey, lanCode, ...rest } = this.value;
    return { ...rest, hasRiotKey: Boolean(riotKey) };
  }
}

export const defaultDataDir = () => process.env.FAILLE_DATA_DIR || path.join(os.homedir(), '.riftwise');
