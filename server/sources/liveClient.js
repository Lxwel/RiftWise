import { localRequest } from '../util.js';

const URL_ALL = `${process.env.FAILLE_LIVE_URL || 'https://127.0.0.1:2999'}/liveclientdata/allgamedata`;

/** Live Client Data API : ouverte par le jeu lui-même, uniquement pendant une partie. */
export async function fetchLive() {
  try {
    const data = await localRequest(URL_ALL, { timeout: 1200 });
    // Pendant l'écran de chargement, l'API répond déjà mais sans joueurs.
    return data?.allPlayers?.length && data.gameData ? data : null;
  } catch { return null; }
}
