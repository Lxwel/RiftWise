# Riftwise

Coaching et analyse League of Legends : sélection, tableau de bord en jeu, overlay, analyse d'après-match et progression.
Aucune injection, aucune lecture mémoire, aucune action automatique dans le jeu ou le client.

## Installer (Windows 10 ou 11, 64 bits)

Télécharge `Riftwise-Installation.exe` dans la [dernière version](https://github.com/Lxwel/RiftWise/releases/latest) et double-clique dessus. L'appli s'installe pour ton compte Windows, s'ouvre et crée un raccourci sur le bureau.

**Mises à jour.** Riftwise cherche une nouvelle version au démarrage puis toutes les deux heures, jamais pendant une partie. Il la télécharge en fond et te propose de redémarrer.

Le programme n'est pas signé : au premier lancement, Windows peut afficher « Windows a protégé votre ordinateur ».

## Tester avec le jeu

1. Ouvre le client League, puis Riftwise. L'Accueil doit indiquer « Client League : connecté ».
2. Dans le jeu, choisis **Paramètres > Vidéo > Sans bordure**. En plein écran exclusif, l'overlay est masqué.
3. Lance le **mode Entraînement**, ajoute quelques bots et entre sur la carte. Le menu « En jeu » s'ouvre tout seul.
4. Vérifie l'horloge, tes sbires et tes objets, puis tue un dragon : son chrono doit repartir pour 5 minutes.
5. Appuie sur `Ctrl+Shift+1` : le Saut éclair du premier adversaire passe en délai. Un second appui annule.
6. Attrape le bandeau de l'overlay pour le déplacer, tire son coin en bas à droite pour changer sa taille, « − » pour le réduire. L'épingle ou `Ctrl+Shift+E` le verrouille : tous les clics vont alors au jeu. `Ctrl+Shift+O` l'affiche ou le masque.
7. Quitte après plus de deux minutes. La partie apparaît dans « Après-match ».

Pour voir la réponse brute du jeu pendant une partie : `curl --insecure https://127.0.0.1:2999/liveclientdata/allgamedata`

## Suivre la partie sur un autre appareil

1. Dans Riftwise, sur le PC de jeu, ouvre **En jeu** et active « Suivre sur un autre appareil ».
2. Scanne le QR code, ou ouvre l'adresse affichée (`http://192.168.x.x:4861`) et saisis le code.

L'appareil doit être sur la même box et n'a rien à installer. Il peut tout consulter et signaler un sort, mais pas changer les réglages, enregistrer des runes, lancer League ni une collecte.
Si la page ne s'ouvre pas : vérifie que le réseau est « privé » dans Windows et que Riftwise est autorisé dans le pare-feu. Évite les Wi-Fi publics : la connexion n'est pas chiffrée.

## Builds des meilleurs mains

Avec une clé Riot, l'appli parcourt le haut du classement de ton serveur, repère les joueurs qui ont au moins 150 000 points de maîtrise sur un champion parmi leurs trois premiers, puis lit leurs classées des 30 derniers jours sur ce champion. Les objets sont calculés séparément pour chaque page de runes. Aucun pseudo n'est affiché.
Premier passage : une demi-heure environ, League ouvert. Ensuite, une à trois minutes par champion. Tes champions les plus joués sont préparés en avance, et rafraîchis tous les 4 jours.
« Mettre ces objets dans la boutique du jeu » ajoute un ensemble « Riftwise » et conserve les tiens.

## Obtenir les winrates

À ma connaissance, Lolalytics et U.GG ne proposent pas d'API publique. L'appli calcule donc ses propres chiffres à partir de l'API officielle Match-V5.

1. Crée une clé sur https://developer.riotgames.com. Une clé de développement expire après 24 h.
2. Colle-la dans Réglages, choisis ton serveur et le niveau des parties.
3. Dans Statistiques, lance une collecte. Compte environ 25 minutes pour 1 000 parties avec une clé de développement.

Tant que la base contient moins de 400 parties, l'appli n'affiche aucun winrate. Elle propose alors les runes recommandées par le client Riot et classe les champions selon la composition et ta maîtrise.

## Architecture

```
build/                      icône et réglages de l'installeur
electron/                   fenêtre principale, overlay, raccourcis globaux, mises à jour
server/app.js               boucles de lecture, état commun, diffusion
server/index.js             serveur local 127.0.0.1 (jeton aléatoire, contrôle de l'hôte), accès réseau local en option
server/sources/             liveClient (jeu), lcu (client), riotApi (Match-V5), ddragon (données statiques)
server/profile.js           rang, relevé des LP, chiffres de l'accueil
server/engine/              liveModel, objectives, choices, spells, draft, comp, meta, reminders, recorder
server/postgame/            normalize (sources → modèle commun), analyze (courbes, moments clés)
server/coach/               morts, voie, objectifs, combats, économie, habitudes, exercices
server/store.js             base SQLite locale (riftwise.db)
server/data/objectives.json timers des objectifs, modifiables à la main
ui/                         interface et overlay, sans framework ni compilation
tools/                      générateur de parties et simulateur des trois API
test/                       npm test, sans réseau
```

Circulation : jeu et client → `app.js` (une lecture par seconde) → moteurs → flux SSE → fenêtre et overlay.
Seule dépendance : Electron. Les moteurs sont des fonctions pures, testables sans le jeu.

Le fonctionnement du coach, ses règles et ses limites sont dans `docs/COACH.md`.

## Développer

Node.js 22.13 ou plus récent, puis `npm install`. `npm start` lance l'appli, `npm run demo` ouvre des parties fictives, `npm test` lance les tests, `npm run exe` fabrique l'installeur, sous Windows.

**Publier une version** : augmente `version` dans `package.json` et envoie sur `main`. GitHub Actions lance les tests sous Windows, fabrique l'installeur, vérifie qu'il s'installe et s'ouvre, puis le publie.

## Conformité aux règles de Riot

Règles consultées le 22 décembre 2026 sur developer.riotgames.com et support-developer.riotgames.com.

| Demande | Règle | Choix |
|---|---|---|
| Chronos des ultimes adverses | Interdits, automatiques comme manuels | Absents. Les délais de base publics sont affichés pendant la sélection |
| Chronos des sorts d'invocateur | Non tranché par Riot ; interdit par Overwolf | Manuels, et seulement en mode Entraînement ou en partie personnalisée |
| « Va gank en haut », « joue agressif » | Une appli ne doit pas dicter les décisions, mais peut signaler un moment important et proposer plusieurs choix | En jeu : faits et options. Après la partie : conseils directs |
| Position du jungler adverse | L'API ne la donne pas | Dernière apparition dans les annonces publiques (kill, dragon, Baron, tour) |
| Informations cachées | Interdites | Uniquement ce que montre déjà le jeu |
| Anonymat en sélection | Interdiction d'identifier des joueurs masqués | Les pseudos ne sont jamais lus |

Riot demande d'enregistrer sur le Developer Portal tout produit destiné à des joueurs, et d'y déclarer les routes LCU utilisées. **Fais-le avant de partager l'appli.** Ce projet n'est ni approuvé ni soutenu par Riot Games.

Routes LCU utilisées : `lol-gameflow` (phase, session), `lol-champ-select` (session), `lol-summoner` (current-summoner), `lol-champion-mastery` (local-player), `lol-match-history` (liste, partie, chronologie), `lol-perks` (positions et pages recommandées, pages : lecture, création et remplacement de la seule page « Riftwise », sur clic), `lol-item-sets` (lecture et ajout du seul ensemble « Riftwise », sur clic), `lol-ranked` (current-ranked-stats).

## Ce que l'API du jeu ne donne pas

- **PV, positions, état des vagues et vision adverses.** Aucun conseil en direct ne prétend les connaître.
- **L'or total adverse.** L'appli affiche la valeur des objets visibles.
- **La rune Savoir cosmique adverse.** Coche-la à la main si tu l'as repérée.
- **L'usage des sorts adverses.** C'est toi qui le signales.

Après la partie, la chronologie donne l'or et les positions, avec un relevé par minute. « Mort isolée » et « adversaire avancé » sont donc des approximations. Les coûts en or et les repères de sbires sont des estimations propres à l'appli, pas des chiffres de Riot.

## En cas de problème

- **Client introuvable alors qu'il est ouvert** : indique le dossier de League of Legends dans Réglages.
- **Un raccourci ne répond pas** : une autre application l'utilise. Change-le dans Réglages (`Ctrl+Shift+F6`, par exemple).
- **Les timers sont décalés après un patch** : corrige `server/data/objectives.json`, puis relance.
- **Repartir de zéro** : ferme l'appli et supprime `%APPDATA%\Riftwise\donnees`.

---

Riftwise n'est pas approuvé par Riot Games et ne reflète pas les opinions de Riot Games ni de quiconque participe officiellement à la production ou à la gestion de ses propriétés. Riot Games et League of Legends sont des marques de Riot Games, Inc.
