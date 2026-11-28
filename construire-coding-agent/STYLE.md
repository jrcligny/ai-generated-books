# Conventions — Construire un coding agent

Ce fichier résume les règles du [guide de style O'Reilly](https://oreillymedia.github.io/production-resources/styleguide/) applicables à ce livre, et dit où le français s'en écarte. Le guide fait foi. En cas de trou, l'ordre du guide est : sa word list, puis le *Chicago Manual of Style* (18e éd.), puis le Merriam-Webster. Les choix propres à ce livre sont en fin de fichier.

Pages liées utilisées : le guide lui-même (word list incluse), [Production Resources](https://oreillymedia.github.io/production-resources/), les admonitions du [gabarit Word](https://oreillymedia.github.io/production-resources/word/) (Note, NoteTip, NoteWarning) et d'[HTMLBook](https://oreillymedia.github.io/HTMLBook/) (`data-type` note, tip, warning, et aussi caution et important). Ce livre n'emploie que Note, Tip et Warning, les trois types nommés dans le guide.

Ce fichier ne s'impose pas aux autres livres du dépôt. Il reprend, pour ce livre, le guide déjà adapté dans *Fondamentaux du Machine Learning*, et le modifie là où le sujet change : un agent de code, un fil technique, des faits qui bougent vite.

## Voix

Ton d'un collègue expérimenté qui s'adresse à un ingénieur déjà à l'aise avec une boucle d'agent, des outils et un déploiement. Deuxième personne, verbes actifs, contractions naturelles du français parlé professionnel (« c'est », « n'est »). Le « vous » reste stable dans un paragraphe.

Le livre suppose les bases. Il définit le terme nouveau au moment où le mécanisme le rend nécessaire, et il ne refait pas le cours sur ce qu'est un appel d'outil, un serveur MCP ou un Pod.

Le livre est écrit avec l'aide d'outils d'IA générative : la préface le dit. Un échange avec un assistant, s'il apparaît, va dans une citation, invite et réponse séparées, le texte du modèle repris tel quel. Un fragment de code produit par un modèle va dans un bloc de code, lui aussi repris tel quel.

La finalité de chaque partie et de chaque chapitre apparaît de façon implicite dans son introduction, sans rubrique dédiée. L'ouverture de partie dit à quoi servira le mécanisme, en le reliant aux chapitres qui suivent. Les paragraphes qui ouvrent un chapitre, avant « Objectifs », font de même pour les notions du chapitre. Pas de titre, pas d'encadré, pas de liste d'usages. La section « Ce que ça change en pratique », en fin de chapitre, reste le lieu du levier concret : quel outil, quel budget, quel partage des données, quelle permission, quel signal.

## Titres

Un titre ne contient ni gras, ni italique, ni chasse fixe. Un sigle très courant pour ce lecteur (API, LSP, MCP, TDD) peut rester en sigle ; les autres s'écrivent en toutes lettres.

Un titre est suivi d'un paragraphe de texte. Pas d'encadré, pas d'autre titre, immédiatement dessous. On n'empile pas deux encadrés, ni un encadré et un aparté.

Le guide met les titres de niveau A et B en *title case* anglais, et le niveau C en casse de phrase. **Adaptation.** Le français ne met pas de capitale à chaque mot lexical. Tous les titres de ce livre sont en casse de phrase : capitale initiale, puis minuscules, sauf nom propre et mot qui suit un point. Après un deux-points, le guide et l'usage français concordent : minuscule. Un nom propre garde sa capitale : Meta-Harness, Terminal-Bench, SWE-bench.

Le titre de chapitre s'écrit avec un point, pas un tiret cadratin :

```markdown
# Chapitre 2. Une boucle que l'on peut arrêter et mesurer
```

Les titres `##` et `###` suivent la même casse. C'est le point où ce livre se sépare de la *title case* du guide. *De l'assistant à l'agent* titre ses chapitres avec un tiret cadratin ; ce livre suit le point du guide, comme *Fondamentaux du Machine Learning*.

## Renvois

Tout élément numéroté est annoncé dans le texte avant d'apparaître, par son numéro : « la Figure 2-1 », « le Tableau 7-1 », « l'Exemple 3-1 », « le Chapitre 4 ». Le numéro prend un trait d'union, pas un tiret demi-cadratin.

On n'écrit pas « ci-dessous », « ci-dessus », « la figure suivante », ni une introduction par deux-points (« comme le montre la figure : »). Si l'on ne peut pas donner le numéro, « précédente » ou « suivante ».

La capitale du guide porte sur le mot qui porte le numéro. *De l'assistant à l'agent* met « la figure 1-1 » et « le chapitre 4 » en minuscules. Ce livre met la capitale.

## Figures, tableaux, exemples

Légende en casse de phrase, sans point final. Le numéro est suivi d'un point, selon le guide (`Figure 1-1. Légende`), pas d'un tiret cadratin.

Dans le Markdown, la légende est une ligne en italique, immédiatement au-dessus de l'élément. C'est un repère de manuscrit : en production, elle devient le titre de figure, de tableau ou d'exemple, pas un paragraphe italique du corps.

```markdown
La Figure 2-1 montre les deux arrêts.

*Figure 2-1. Arrêt demandé par le modèle et arrêt imposé par le harness*
```

Même forme pour `Tableau 1-1.` et `Exemple 3-1.`. Les têtes de colonnes sont en casse de phrase. Un exemple numéroté n'est pas introduit par un deux-points. Un bloc de code non numéroté l'est.

Les mots dans un schéma prennent une capitale au premier mot seulement, sans point final, sauf nom propre. Une figure Mermaid est suivie d'une ligne `*Description du schéma :*` qui rend le dessin accessible.

## Encadrés

Trois types, ceux du guide et du gabarit Word. Le nom du type reste en anglais : c'est l'identifiant de production (HTMLBook `data-type`). Le titre personnalisé, s'il y en a un, est facultatif et, en français, en casse de phrase.

| Type | Quand |
|---|---|
| Note | Précision utile qui n'est pas le fil de la phrase. |
| Tip | Geste recommandé, raccourci, réglage par défaut. |
| Warning | Risque coûteux : fuite de jeu de test, secret monté dans le bac à sable, trace résumée trop tôt, chiffre de classement pris pour une mesure. |

```markdown
Le proposeur ne voit que le jeu de recherche.

> **Warning**
>
> Un score lu sur le jeu de test, puis utilisé pour choisir le harness, ne mesure plus rien.
```

Pas d'encadré « Point clé », « Attention » ni « Pour aller plus loin ». Une idée à retenir va dans le texte ou dans « Ce qu'il faut retenir ». Un développement facultatif (variante d'API, détail d'un classement) est un aparté, pas un quatrième type d'encadré :

```markdown
> **Encadré. Responses et Chat Completions**
>
> Texte que l'on peut sauter sans perdre le fil.
```

On n'empile pas deux encadrés, ni un encadré et un aparté.

## Listes

Trois listes : à puces (énumération), numérotée (ordre ou étapes), de définitions (terme, puis définition). Chaque item commence par une capitale. On ne relie pas les items par des virgules ni par « et ».

Si aucun item n'est une phrase complète, pas de point final. Si un item est une phrase complète, tous les items de la liste prennent un point, y compris les fragments.

Une puce qui est un terme suivi de sa définition devient une liste de définitions, pas une puce.

## Typographie du français

Là où le guide décrit l'anglais, ce livre suit la typographie française.

| Guide (anglais) | Ce livre |
|---|---|
| Guillemets courbes “ ”, virgule et point à l'intérieur | Guillemets « » avec espaces insécables. La ponctuation française reste dehors, avec son espace insécable devant `:` `;` `!` `?`. |
| Tiret cadratin collé, sans espaces | Tiret cadratin avec espaces : `mot — mot`. |
| Virgule de série (*a, b, and c*) | Pas de virgule avant « et » ou « ou ». |
| *Title case* des titres A et B | Casse de phrase. Voir plus haut. |
| *data is* | « Les données » au pluriel. |
| *email* | « Courriel » dans la prose. Une adresse est en italique. |

Le guide et le français concordent sur la minuscule après un deux-points dans le corps du texte.

Les nombres de zéro à neuf s'écrivent en toutes lettres, les suivants en chiffres, sauf si les deux se côtoient dans la même phrase (alors tous en chiffres). Le symbole `%` est collé au chiffre. Un moins est un tiret demi-cadratin, pas un trait d'union. Les opérateurs en ligne prennent des espaces : `1 + 1 = 2`.

## Caractères

| Élément | Caractère |
|---|---|
| Première occurrence d'un terme technique | Italique, pas de gras. L'anglais suit entre parenthèses, en italique. Le glossaire reprend ces termes. |
| Emphase | Italique. Pas de gras pour appuyer. |
| Nom de fichier, chemin, URL, adresse | Italique |
| Code, identifiant, commande, paramètre, valeur | Chasse fixe |
| Texte que le lecteur doit saisir | Chasse fixe gras |
| Paramètre remplaçable dans une syntaxe | Chasse fixe italique |
| Bibliothèque, outil ou produit (ripgrep, tree-sitter, OpenAI, Kubernetes) | Romain, casse d'usage |
| Nom du système de Lee et al. | Meta-Harness, avec capitale et trait d'union |

*De l'assistant à l'agent* met le terme en gras à l'endroit de la définition. Ce livre le met en italique, comme le guide.

Les listings visent 81 caractères, largeur du corps pour le format Animal 7 × 9 du guide. Indentation par espaces. Langage indiqué sur la balise du bloc. Commentaires en français, identifiants en anglais. La sortie réellement obtenue suit le listing.

## Renvois bibliographiques

Système auteur-date, l'un des deux systèmes de Chicago acceptés par le guide. Auteur et année dans le texte. Jusqu'à deux auteurs nommés ; au-delà, le premier suivi de « et al. ». Notice en fin de chapitre : la note contient le texte cité, pas une URL seule. Un DOI ou une URL est ancré à un intitulé descriptif, pas au mot « ici ».

Aucune référence inventée. Un retour d'expérience non publié est qualifié de pratique courante ou de zone d'incertitude, jamais d'établi. Un chiffre publié par un classement, un billet ou un README est daté et attribué à cette source. Le chapitre qui s'en sert dit ce que la source a mesuré, sur quel jeu, avec quel modèle.

## Trois degrés de certitude

Le sujet bouge plus vite qu'un manuel de bibliothèque. Le manuscrit distingue trois degrés, dans le texte, au moment où l'écart importe :

| Degré | Quand |
|---|---|
| Établi | Résultat publié, avec jeu, métrique et condition, que le chapitre a ouverts dans la source. |
| Pratique courante | Geste d'ingénierie répandu, sans expérience contrôlée qui le tranche. |
| Zone d'incertitude | Chiffre qui dépend d'un classement, d'un tarif, d'une version d'outil, ou affirmation d'un billet que la source primaire n'a pas encore confirmée. |

Un classement Terminal-Bench et un tarif de cache sont des zones d'incertitude dès qu'on les sort de leur date. Le mécanisme, lui, peut être établi.

## Langue inclusive

Le guide écarte le vocabulaire genré sans besoin, violent ou lié à une couleur prise pour une qualité. Dans ce livre : liste d'autorisation et liste de refus, pas *blacklist* ni *whitelist* ; primaire et réplique, pas *master* et *slave*. Pas de « trivial », « évidemment », « il suffit de ».

## Mots retenus pour ce livre

Graphies du guide, quand le mot reste en anglais, et équivalent français de la prose.

| Prose française | Anglais, graphie du guide |
|---|---|
| agent de code | *coding agent* |
| *harness* | *harness*, non traduit |
| proposeur | *proposer* |
| jeu de recherche, jeu de test | *search set*, *test set* |
| front de Pareto | *Pareto frontier* |
| bac à sable | *sandbox* |
| trajectoire | *rollout*, *trajectory* |
| compaction | *compaction* |
| cache de prompt | *prompt caching* |
| sous-agent | *subagent* |
| banc d'essai | *benchmark* |
| jeu de données | *dataset* |
| code source ouvert | *open source* |
| nom de fichier | *filename* |

Le mot *harness* reste en anglais, comme dans *De l'assistant à l'agent*. Le livre ne le traduit pas par « harnais ». Meta-Harness, avec capitale et trait d'union, désigne uniquement le système de Lee et al. (2026). L'expression « meta harness », en minuscules, désigne la famille : une boucle qui cherche le harness d'un modèle figé. Le chapitre 1 fixe cette distinction et les chapitres suivants la respectent.

Les sigles API, LSP, MCP et TDD s'emploient sans développement dès la première fois : ce sont ceux de ce lecteur. Les autres sigles sont développés une fois.

## Code et fil technique

Le fil technique est un même programme Python, repris de chapitre en chapitre : l'agent de code du livre, son bac à sable, son jeu de tâches, puis la boucle qui en cherche le harness. Pas de produit fictif, pas de nom d'entreprise, pas de scénario métier récurrent.

Un extrait écrit à la main n'apparaît que lorsqu'il montre un mécanisme qu'une bibliothèque cacherait : un tour de boucle, le rangement d'une trajectoire, un remplacement exact, un préfixe stable d'un appel à l'autre, une permission refusée. Partout ailleurs, la bibliothèque ou la commande est nommée, avec le paramètre qui compte.

Les exemples d'appel de modèle suivent l'API Responses : liste d'entrée, outil de fonction, élément `function_call`, élément `function_call_output`. Chat Completions est nommée quand le guide OpenAI la distingue de Responses. Elle n'a pas de second tutoriel. Le livre ne fige pas un nom de modèle. Aucun listing ne dépend d'un SDK Anthropic, même lorsque le résultat cité a été obtenu avec Claude. Aucun listing ne dépend du SDK OpenAI : le client exécuté est un faux client, et la préface le dit. Les versions de Python sont épinglées dans la préface.

Le bac à sable des chapitres courants est décrit comme un conteneur, et le contrat qui le rend sûr est vérifié par un listing Python. Un manifeste Kubernetes n'apparaît que dans le chapitre qui traite du déploiement de ce contrat, et il s'arrête au Pod et à la NetworkPolicy.

## Ce que ce livre ne reprend pas de l'autre guide

*Fondamentaux du Machine Learning* fixe des choix de formules, de jeux synthétiques et de scikit-learn qui ne s'appliquent pas ici. *De l'assistant à l'agent* fixe un fil rouge fictif, des ateliers dans un dépôt compagnon, et des encadrés « Point clé » : ce livre n'a ni l'un ni les autres. Les solutions d'exercices vont à l'annexe A. Il n'y a pas de dépôt compagnon : les listings se relisent dans le livre.
