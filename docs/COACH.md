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

## Premier tour de jungle (`server/engine/pathing.js`)

Route, full clear ou trois camps, invade ou non, premier combat, lecture du jungler adverse, objets de départ.

- **Entrées :** les champions, le côté de la carte, tes objets de départ (relevés avant 1:15, puis figés), et le vrai premier tour des meilleurs mains.
- **Vrai chemin des mains :** lu dans les chronologies officielles (Match-V5), avec un relevé de position par minute. Un camp n'est nommé qu'à moins de 1 500 unités du joueur. Rien n'est affiché sous huit parties. Une visite de la jungle adverse entre deux relevés n'est pas vue. Les six camps comptent à partir de 24 sbires de jungle à 4:00, crabe compris.
- **Duels :** fiche écrite à la main (fort, moyen, faible en début de partie). Ce n'est pas une statistique. Champion hors fiche : aucun avis.

## Combat, camps ou invade ? (`server/engine/board.js`)

Trois choix, toujours les mêmes et dans le même ordre, avec les faits visibles pour et contre. Pas de note, pas de préférence : Riot refuse les applis qui dictent une action d'après la partie en cours. Un test le vérifie. L'analyse d'après-match juge ensuite ton premier tour face au plan.

## Jungle (`server/coach/jungle.js`)

Une position et un compteur de sbires de jungle par minute, plus l'heure exacte des kills et des objectifs. Tout est donc jugé minute par minute.

- **Parcours :** chaque minute est rangée dans camps, kills et objectifs, base, mort ou « rien gagné ». Le maximum de camps est théorique : aucune donnée ne dit si un camp précis était debout.
- **Ganks :** un passage en voie est vu quand le relevé te place près d'un adversaire de cette voie, ou quand tu y participes à un kill. Le coût compare tes camps à ton propre rythme. Un passage entre deux relevés et un Saut éclair forcé sont invisibles, et l'appli le dit.
- **Camps pris chez l'adversaire :** affichés seulement si le client les fournit.

## Mauvaises habitudes

Trois priorités au plus. Les pourcentages sont calculés sur toutes tes morts de la période, à partir de dix. « Sans balise » veut dire : aucune balise posée par toi dans les trois minutes d'avant. La position des balises n'est fournie par aucune API.

## Style de jeu (`server/coach/style.js`)

Chaque trait te compare à tes adversaires directs, dans les mêmes parties et au même poste. Dix parties au minimum. Un trait proche du milieu est « équilibré » et ne change aucun conseil. Les autres ajoutent une ligne « Pour toi » au plan de partie, établi avant la partie. Réglage : « Adapter les conseils à mon style de jeu ».

## Travail du champion (`server/coach/role.js`)

Huit rôles : tank, engagement, assassin, combattant, duelliste, mage, tireur, protection. Le rôle vient de la classe officielle du champion, corrigée à la main, puis des objets : un tank acheté en dégâts est jugé sur ses dégâts.

- Quatre critères au plus, chacun avec son chiffre. Le premier est le cœur du rôle et compte double. Un critère « à corriger » empêche l'avis « rôle rempli ». Il faut deux ou trois critères mesurés pour donner un avis.
- Les seuils (part égale de 20 %, 70 % de présence, etc.) sont des repères fixés à la main, pas des moyennes de joueurs.
- **Encaisser en jungle** : le total de Riot inclut les camps. Le jungler est donc comparé au jungler adverse, pas à son équipe.
- **Cibles** : les deux menaces sont les adversaires les mieux classés de « Qui viser en priorité », sur toute la partie. On compare ta présence sur leurs morts à ta présence sur les morts des autres, après 14:00 ou en combat groupé. Au moins quatre morts de chaque côté. Affiché sans jugement pour un tireur (il frappe ce qui est à portée) et un tank (il protège aussi).
- **Part de tes dégâts** : `victimDamageReceived` de la chronologie Match-V5, donc avec une clé. Ne couvre que les ennemis morts. Les dégâts sur ceux qui survivent ne sont fournis nulle part.
- **Soins et boucliers donnés aux alliés** : Match-V5 seulement. Demandé uniquement quand le champion joué protège.
- Bilan par rôle dès cinq parties. Un critère à corriger dans 40 % des parties ou plus ajoute une ligne « Pour toi » au plan, seulement avec un champion de ce rôle. Le plan reste établi avant la partie.
- Le détail Riot est demandé une fois par partie, pour les 40 plus récentes pendant l'analyse de l'historique.

## Menaces (`server/engine/threats.js`)

Trois au plus, avec quoi faire à ton poste. Établi avant la partie avec les fiches champions. Le bilan en face à face vient de tes parties, à partir de trois.

## Replay Quiz (`server/coach/quiz.js`)

Des moments réels, arrêtés juste avant la suite. Six par partie au plus, espacés d'une minute.

- **Huit sujets** : macro, objectifs, vagues, positionnement, combat, vision, jungler, économie. Chaque situation vient d'une règle de l'analyse, jamais d'un scénario inventé.
- **Carte** : `map/map11.png` de Data Dragon. Bords de l'image = coordonnées (-120, -120) à (14870, 14980).
- **Positions** : une par minute. `gap` est l'écart avec le relevé le plus proche ; au-delà de 12 secondes, l'anneau est en pointillé et ta zone probable est tracée.
- **Adversaires** : avant la réponse, seulement ceux qui ont participé à un kill, un objectif ou une tour dans les 30 dernières secondes. Les autres sont comptés « sans signe ».
- **Vision** : nombre de balises posées. Leur emplacement et le champ de vision n'existent dans aucune API.
- **Réponses** : `best` (une ou plusieurs), `ok` (acceptable), le reste à éviter ici. Une situation peut avoir plusieurs bonnes réponses.
- **Difficulté** : monte quand plusieurs choix se défendent ou qu'un objectif détourne l'attention, baisse quand le nombre parle de lui-même.
- **Session** : dix questions, une sur deux dans les sujets des erreurs prioritaires. Enregistrée dans `quiz_sessions`, donc reprise après fermeture.

## Nouveautés (`ui/nouveautes.json`, `server/news.js`)

Chaque version doit y avoir son entrée : un test le vérifie. Le fichier est joint à la version GitHub ; l'appli le lit avant d'installer, puis montre la copie locale après. Le contenu téléchargé est réduit à du texte court.
## Quand un champion est fort, quelles voies sont dures à ganker (`server/engine/tempo.js`)

Établi avant la partie. Chaque champion a trois niveaux (creux, correct, pic) : avant 14:00, de 14:00 à 25:00, après 25:00. Fiches écrites à la main. Locke et Zaahen n'en ont pas : trop récents pour un repère honnête. La difficulté d'un gank vient de la mobilité, des sorts qui cassent un gank, de la résistance et du contrôle de ton allié.

Riot interdit les alertes de pic de puissance. Ces textes sont donc fixes : ni un niveau, ni un objet, ni l'heure ne les déclenche. Un test le vérifie.

## État des voies en jeu (`laneCards` dans `server/engine/board.js`)

« En difficulté » : 900 or d'objets de retard, ou trois morts de plus que de kills. « En avance » : l'inverse. Toujours les trois voies, dans le même ordre, avec « Y aller si » et « Laisser si ». L'appli ne choisit pas. Après la partie, l'analyse de jungle signale le temps passé sur une voie déjà perdue pendant qu'une autre pouvait porter.
