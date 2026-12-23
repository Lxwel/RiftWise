# Riftwise : audit et moteur de coaching

## Architecture

```
sources (jeu, client League, Match-V5, Data Dragon)
   → postgame/normalize.js   un seul modèle de partie, quelle que soit la source
   → postgame/analyze.js     courbes, moments clés, fenêtres d'avantage, voies, cibles
   → coach/report.js         rapport : morts, voie, objectifs, combats, économie, erreurs, indice
   → store.js                base SQLite locale : games, errors, metrics, exercises
   → coach/habits.js         périodes de 10, 20, 50 ou 100 parties, tendances, priorités
   → coach/training.js       exercices, cibles personnelles, paliers
interface : lit uniquement ces résultats, aucun calcul d'analyse dans ui/
```

`ENGINE` dans `coach/report.js` est la version du moteur. L'augmenter fait recalculer l'historique à partir des données brutes déjà enregistrées.

## Ce que chaque source donne vraiment

| Donnée | En direct | Après la partie | Replay seulement | Estimée | Indisponible |
|---|---|---|---|---|---|
| Score, objets, niveaux, sbires | oui | oui | | | |
| Kills, tours, monstres épiques | oui, sans position | oui, avec position des kills | | | |
| Ton or en poche | oui | une fois par minute | | | |
| Or des adversaires | valeur des objets visibles | oui | | | |
| Positions | non | une fois par minute | en continu | entre deux relevés | |
| Achats | objets visibles | heure exacte | | | |
| Balises | score de vision | nombre et heure | position | | position par l'API |
| Joueurs proches d'une mort | | | oui | oui | |
| Temps de réapparition | oui | | | oui | |
| Or perdu à cause d'une erreur | | | | oui | |
| Vagues, échanges de coups, sorts utilisés, champ de vision | | | oui | | par l'API |
| Position du jungler adverse | | une fois par minute | oui | | en direct |

Si le client ne donne ni achats ni balises, Match-V5 complète la chronologie quand une clé Riot est enregistrée. Une partie suivie en direct par l'appli apporte aussi les achats et l'or toutes les 10 secondes.

## Règles de jugement

- Une mort n'est « évitable » que si une cause est établie avec une confiance d'au moins 45 %. Sinon elle reste « Pas assez d'éléments » et ne compte nulle part.
- « Sacrifice possible » : l'équipe obtient un gain comparable au même moment. Jamais compté comme une erreur.
- Dernier survivant d'un combat perdu : l'erreur est attribuée au combat, pas à la mort.
- Échanger un objectif n'est « bon » que si le gain vaut au moins 60 % de ce qui est cédé.
- Une erreur dont la donnée manque n'est pas signalée, et sa mesure vaut « inconnue », pas zéro.
- **Indice de décision** : bonnes décisions / décisions jugeables (morts évitables, objectifs, combats, avantages numériques). Masqué sous 5 situations par partie, ou 15 par période. Le KDA et le résultat n'y entrent pas.
- **Priorité** : erreur présente dans au moins 30 % des parties, classée selon fréquence × gravité × confiance × coût.
- **Tendance** : au moins 5 parties de chaque côté, et un écart d'au moins 20 points (12 points à partir de 20 parties).
- Seuils, poids et coûts en or sont des choix de Riftwise, à ajuster à l'usage. Ce ne sont pas des chiffres de Riot.

## Coaching en direct

Riot refuse les applis qui dictent les décisions, mais autorise de signaler un moment important avec plusieurs choix. L'overlay suit cette règle :

- **Information** : objectifs, dernière apparition publique du jungler, écart d'or d'objets.
- **Avertissement** : faits visibles seulement (infériorité, or en poche, âme de dragon, bonus du Baron).
- **Conseils** : toujours au moins deux plans, avec l'action et le pourquoi, sans en imposer un.

Non réalisables : prédire un gank ou un kill, connaître l'état des vagues, signaler une « mauvaise position ».
Riot ne valide explicitement que les overlays de données statiques pour les clés personnelles. Fais enregistrer l'appli avant de la partager.

## Étape suivante : replays

Le format des fichiers `.rofl` n'est pas documenté par Riot : pas d'analyse automatique du fichier. En revanche, l'API Replay officielle permet d'ouvrir un replay et de sauter à un instant. Elle demande `EnableReplayApi=1` dans `game.cfg`. Usage prévu : un bouton « Revoir » sur chaque mort non jugée.

## Plan de partie (`server/engine/gameplan.js`)

Quelle voie jouer, pourquoi, étape par étape, avec une option « Sinon » et la condition pour changer d'avis.

- **Entrées :** les champions et leurs postes, ton poste, ton rang, l'horloge. **Rien de l'état de la partie.** Riot n'accepte pas les applis qui dictent une action à partir de la partie en cours (« leur haut est en retard, va le ganker »). Un test vérifie que le plan reste identique du début à la fin.
- **Fiches champions** (`server/data/champions.json`) : écrites à la main. Ce sont des repères, pas des statistiques. Un champion absent d'une liste n'y sert d'argument pour rien.
- **Niveau :** Fer à Or, Platine et Émeraude, Diamant et plus. Il suit ton propre rang, car le matchmaking réunit des joueurs proches. Les rangs adverses ne sont pas cherchés. Réglage manuel possible.
- **En direct** (`choices.js`) : au moins deux options selon le poste et le niveau, chacune avec la situation où elle se justifie. Au niveau Fer à Or, aucune ne suppose que l'équipe suive.
- **Après la partie :** en jungle, l'analyse compare le plan à tes ganks réussis et à la voie qui s'est révélée la plus jouable.
