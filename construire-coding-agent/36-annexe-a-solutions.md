# Annexe A. Solutions des exercices

Cette annexe reprend les exercices dans l'ordre des chapitres. Les questions de compréhension n'y figurent pas : leur réponse est dans le chapitre. Les exercices des Chapitres 1 à 17 figurent ici. Ceux des chapitres suivants seront ajoutés quand ces chapitres seront rédigés.

## Chapitre 1

### Exercice 1

Phrase publiable : sur les tâches alpha et beta, le harness lu, devant la fonction fixe de l'Exemple 1-1, retrouve les deux contenus, soit 2 sur 2. La fonction est figée. Le harness lu est celui qui ajoute `contenu:` à l'invite.

Phrase qui ne se publie pas : « le modèle obtient 2 sur 2 ». Elle omet le harness. Le harness nu, devant la même fonction, obtient 0 sur 2. Le chiffre sans le couple ne désigne aucune des deux lignes de sortie.

### Exercice 2

Tian et al. tiennent le modèle fixe : Claude Opus 4.5. Ce qui change, c'est l'agent, Cursor d'un côté et OpenCode de l'autre. La métrique du facteur 6 est le taux de tâches réussies, 12 % contre 2 %. Les tests inspectent le diff. Ils ne compilent pas l'application iOS et ne la lancent pas. Vous ne concluez donc pas que l'application tourne, ni qu'un autre banc verrait le même facteur.

### Exercice 3

Le titre ne vous autorise pas à conclure que quinze modèles ont été améliorés par une recherche de harness au sens de Lee et al., ni que les seize lignes du tableau montent. Le tableau aligne 16 modèles, et DeepSeek V3.2 y baisse. Le premier paragraphe isole l'outil d'édition. Le protocole décrit est 180 tâches, trois passes, une session neuve, quatre outils. C'est une mesure de format d'édition sur ce protocole, publiée par son auteur.

## Chapitre 2

### Exercice 1

Si le script ne rend que des `function_call` et que `max_tours` vaut 3, la boucle exécute trois tours d'outil, puis le `for` se termine. La raison reste `plafond`, valeur initiale jamais remplacée par `reponse`. Le journal a trois lignes de sorte `outil`. Il n'a pas de ligne `message`, parce qu'aucun `output` sans appel n'a été reçu.

### Exercice 2

`function_call_output` est ajouté par le harness, dans la boucle, après l'exécution. Le modèle a produit le `function_call`, pas le résultat. Si vous oubliez cet ajout, le `create` suivant reçoit l'historique des appels sans le contenu du fichier. Dans l'Exemple 2-1, la quatrième ligne de la première passe ne vaudrait plus `function_call_output`. Le second script, qui rend le message `bonjour`, n'aurait pas vu `bonjour` dans l'entrée. Le faux client ne s'en sert pas, parce qu'il ignore `input` pour choisir la réponse. Un modèle réel, lui, répondrait sans avoir lu le fichier.

### Exercice 3

La signature exécutée reste `create(model, tools, input)`. Les champs de l'outil, `type`, `name`, `parameters`, `strict`, ne changent pas de place. Ce qui change est l'objet : le SDK enverrait la requête au réseau. Le livre ne l'exécute pas, parce que cela demande une clé d'API et sortirait de la machine de rédaction. `FauxClient` existe pour que l'arrêt se vérifie sans cette clé.

## Chapitre 3

### Exercice 1

`note.txt` contient la chaîne `bonjour` deux fois. `remplacer_exact` n'écrit que si le compte vaut 1, et il rend `refus: 2 occurrence`. Une chaîne acceptée sans changer la fonction est une chaîne dont le compte vaut 1. Le fichier entier, `bonjour\nbonjour\n`, n'apparaît qu'une fois. `bonjour\n` apparaît deux fois, comme `bonjour`. Le refus ne vient pas du mot, il vient du compte.

### Exercice 2

Seul le couple de recherche, `(1, 2)`, a le droit de départager deux harness. `(1, 1)` est le jeu de test. S'en servir pour choisir le consomme. La liste vide garantit qu'aucune tâche ne contribue aux deux couples. Le 1 du test n'est pas une copie du 1 de la recherche : ce sont `secret` et `copie`, deux noms disjoints.

### Exercice 3

L'utilisateur non root est dans le contrat de l'image, décrit et non construit. La liste d'autorisation est dans l'Exemple 3-1, et elle refuse `curl`. Un secret monté dans le dépôt de travail est refusé par le même contrat : `../secret.env` ne se lit pas, et le chapitre interdit de monter le secret dans `/work`. Le chart Helm n'a pas de chapitre. Le chapitre 25, quand il sera écrit, s'arrête au Pod et à la NetworkPolicy.

## Chapitre 4

### Exercice 1

15,1 est 50,0 moins 34,9, les médianes du tableau 3, trajectoires brutes contre résumé. 7,7 est 48,6 moins 40,9, le tableau 2, jeu de test, Meta-Harness contre ACE. 4,46 est 50,8 divisé par 11,4, le quotient des contextes du tableau 2. L'article le formule par « quatre fois moins », ce qui n'est pas la même écriture. 76,4 est le taux de passage du tableau 7 sur Opus 4.6, pas un écart de classification.

### Exercice 2

Les auteurs cherchent et annoncent sur les mêmes 89 tâches. Ils appellent cela un problème de découverte, parce que le banc est trop petit et trop cher pour qu'un découpage laisse encore un signal. À la place d'un second jeu, ils décrivent une inspection manuelle et des expressions régulières qui cherchent des chaînes propres à une tâche. Le fil ne reprend pas ce choix : le Chapitre 6 tient un jeu de test hors du front. Copier le protocole publièrait un chiffre de découverte comme s'il était une mesure tenue à l'écart.

### Exercice 3

Deux contraintes suffisent. L'évaluation s'exécute hors du proposeur. Un test d'interface précède le banc cher. Les auteurs écrivent que ces conseils sont des leçons de construction, pas des résultats. Le Chapitre 5 les code pour cette raison : ce sont des gardes, pas des scores à citer.

## Chapitre 5

### Exercice 1

Vous cassez la séparation de l'annexe D : le proposeur ne fait pas l'évaluation. Le `1.0` peut rester exact sur ces deux tâches, parce que `SOURCE_LU` renvoie vraiment le contenu. Le rôle est quand même faux. Le jour où le proposeur écrit le score lui-même, rien dans le fichier ne distingue une mesure d'un nombre choisi. L'Exemple 5-2 laisse `evaluer` écrire `scores.json` après la validation.

### Exercice 2

Le candidat doit définir une classe `Harness` dont une instance a une méthode `repondre`. `class Autre` n'a pas ce nom : `harness_valide` rend faux, et `evaluer` n'est pas appelé. Le refus précède le score pour ne pas dépenser une évaluation sur un module qui ne se charge pas. Sur un banc cher, c'est le conseil de l'annexe D. Sur le fil, c'est le `False` imprimé avant le `1.0`.

### Exercice 3

Le temps et le prix se calculent pour le fil si vous les mesurez, sans les attribuer à une table de Lee et al. L'article, quand il parle du front, prend l'exemple de l'exactitude et du coût de contexte. Le studio aligne quatre axes : taux de passage, jetons, temps et coût. Reprendre les quatre comme si le tableau 2 les contenait mêlerait le README du studio et l'article.

## Chapitre 6

### Exercice 1

`h2` passe à 0,8, comme `h1`, et il coûte 140 jetons contre 90. `h1` est au moins aussi bon sur le passage et strictement meilleur sur les jetons. Il domine `h2`. `h3` passe à 0,7, donc moins que `h1`, et il coûte 40 jetons, donc moins. Aucun des deux n'est meilleur sur les deux axes. `h3` reste. Un front qui ne garderait que le plus haut taux aurait choisi à votre place le prix du jeton.

### Exercice 2

La deuxième ligne vaut `ok` parce que `r1` est déjà dans `vus`. La méthode rend alors l'étiquette qu'on lui passe, pas une réponse calculée sur une tâche neuve. Ce n'est pas un score de test : le nom a servi au premier appel, sur le même objet. La troisième ligne, `abstention`, est une mémoire neuve sur `r1`. La quatrième est la même mémoire neuve sur `t1`. Les deux montrent la remise à zéro. Sans elle, le second `r1` relit l'étiquette.

### Exercice 3

L'article ne donne pas une identité entre ces passes. 74,7 % et 76,4 % sont des cases du tableau 7. 64,4 % est la base du récit de l'annexe A, sur la recherche de dix itérations. Rien, dans les pages citées au chapitre, ne dit que 64,4 % est le point de départ du 74,7 %, ni que 76,4 % est le successeur du 63,3 % de la troisième itération dans la même commande. La phrase relie trois chiffres que l'article publie à des endroits différents, sans la clé qui les rendrait une seule courbe.

## Chapitre 7

### Exercice 1

`cache.bin` est listé dans `.gitignore`. ripgrep, par défaut, ne le parcourt pas. `grep -R` n'a pas ce contrat : la ligne `./cache.bin:1:secret` est dans sa sortie. Pour que ripgrep montre le fichier, il faut retirer `cache.bin` de `.gitignore`, ou cesser de l'y inscrire. Changer la commande, par exemple avec une option qui désactive l'ignore, répond à une autre question que celle de l'exercice : l'exercice demande un changement dans le dépôt.

### Exercice 2

`rg lire_fichier` ne liste que `lire.py`. Il manque `autre.py`, dont la fonction s'appelle maintenant `ouvrir`. Sur `rg ouvrir`, la ligne 1 est un commentaire. Seule la ligne 2, `def ouvrir():`, est une définition. `return 2` ne contient pas la chaîne `ouvrir` : elle n'est pas dans cette sortie. Elle apparaît seulement sous `borne`, parce que la recherche porte alors sur `return`.

### Exercice 3

La ligne écartée par `borner` reste dans la sortie complète, écrite à côté du journal, comme les trajectoires du Chapitre 5. Le journal du Chapitre 2 ne garde que la forme bornée. Si la seconde ligne n'existe plus que dans cette forme, le proposeur ne peut plus la rouvrir. La jeter, c'est le résumé que le Chapitre 4 a mesuré comme insuffisant.

## Chapitre 8

### Exercice 1

`lire_fichier` est une définition complète avant `def casse(`. L'arbre la reconnaît, donc `defs` la contient. `arbre True` dit que l'arbre marque une erreur quelque part, ici la définition qui ne ferme pas. La liste des noms ne dit ni où est l'erreur, ni qu'il y en a une.

### Exercice 2

Le motif `lire_fichier($$$)` exécuté par ast-grep 0.51.3 a rendu la ligne de l'appel, pas le commentaire. Le commentaire n'est pas un appel. ripgrep, au Chapitre 7, cherche la chaîne. Le commentaire contient ces lettres, donc il serait dans la sortie, avec la définition et l'appel.

### Exercice 3

Sans reconstruction, ctags répond encore `lire_fichier` : c'est le nom qu'il a indexé. L'arbre, relancé sur le fichier modifié, répond `ouvrir`, parce qu'il lit le source actuel. `aucune`, pour Pyright sur ce chapitre, veut dire que ce serveur n'a pas de définition à donner. Si le nouveau nom est dans un module que le serveur n'a pas lu, vous n'en concluez pas que le nom est absent du dépôt. Vous ouvrez le fichier, ou vous donnez le module au serveur.

## Chapitre 9

### Exercice 1

Pour `(1, 0)`, le commentaire est à 1,0 et `lire_fichier` est à 0. ripgrep sur le nom `lire_fichier` trouverait la fonction, et il ne trouverait pas le commentaire si ce commentaire ne contient pas ce nom. C'est l'inverse du classement par direction.

### Exercice 2

0,71 est le cosinus de `(0, 1)` avec `(0,5, 0,5)`, la moyenne des deux fragments. Le fichier entier n'a plus qu'une direction. Deux vecteurs gardent le commentaire sur un axe et la fonction sur l'autre. La question `(0, 1)` vaut alors 1 sur la fonction et 0 sur le commentaire, au lieu d'un seul 0,71 qui ne désigne personne.

### Exercice 3

Le champ `texte` est celui que `meilleur` rend. Le réécrire fait passer la citation de `return 1` à `return 2`. Le vecteur peut rester `(0, 1)` pendant ce temps. Si l'édition a changé ce que la fonction fait, la direction stockée décrit encore l'ancien fragment. Mettre à jour la citation ne recalcule pas le vecteur.

## Chapitre 10

### Exercice 1

`ouvrir` est servi en premier parce que la clé de tri met `nom in deja_ouverts` avant le compte. Sa ligne fait 13 caractères. `lire_fichier` en fait 25, et 13 plus 25 dépassent 30 : le `if` fait `continue`, la ligne n'est pas prise. `autre` fait 12 caractères. 13 plus 12 font 25, qui tient. Le compte 0 n'empêche pas l'ajout. Le compte 3 ne force pas le sien.

### Exercice 2

Le billet de 2023 décrit un rang sur un graphe de fichiers reliés par des dépendances, et un budget de 1k jetons via `--map-tokens`. Le `repomap.py` consulté appelle `networkx.pagerank` et part de `map_tokens` égal à 1024. L'exemple trie par un booléen puis par un compte, et il coupe à 30 caractères. 30 caractères ne sont pas 1024 jetons. Le chapitre ne les égale pas. Il montre seulement qu'une coupe peut écarter le symbole le plus cité.

### Exercice 3

L'arbre verrait un appel dont la fonction est `globals`, plus un indice. Il ne verrait pas un appel dont la fonction est l'identifiant `lire_fichier`. Le graphe de l'exemple, qui ne range que ces identifiants, ne peut pas répondre « qui appelle `lire_fichier` » pour ce site. La dernière ligne du listing est `False` pour cette raison.

## Chapitre 11

### Exercice 1

`accepter` rendrait vrai. La seule preuve est la ligne 1 de `lire.py`, elle est égale au fichier, et elle contient `lire_fichier`. Ce vrai ne dit rien sur `autre.py` : ce fichier n'a pas été ouvert. L'appel `return lire_fichier('note')` peut exister et rester hors du rapport. Un rapport accepté avec un tour est incomplet, pas exhaustif.

### Exercice 2

L'avis n'a pas de liste `preuves`. `accepter` s'arrête sur cette absence. Le fichier peut contenir l'appel : le parent ne peut pas le vérifier à partir de la phrase. Le Chapitre 4 mesure ce genre de retour sur la classification : médiane 34,9 avec un résumé, médiane 50,0 avec les trajectoires brutes. Le refus reprend cet écart. Il ne prétend pas que la phrase est fausse.

### Exercice 3

`accepter` compare la citation à `lignes[ligne - 1]`, ici la première ligne de `lire.py`, qui est `def lire_fichier(chemin):`. `def ouvrir():` n'est pas cette ligne. Si la citation était cette vraie ligne mais que le mot cherché n'y figurait pas, `mot not in citation` échouerait encore. Dans le listing, les deux conditions échouent : la citation n'est pas la ligne, et elle ne contient pas `lire_fichier`.

## Chapitre 12

### Exercice 1

`tests` ne contient aucune entrée. `accepter` s'arrête sur cette liste vide, même si `comportement` dit « les tests passent ». Cette phrase ne nomme pas un test que pytest peut rater. Pour que le plan passe sans changer `accepter`, il faut une ligne `- test_ajouter`, ou un autre nom, sous `tests`. Le comportement peut rester. Il ne remplace pas la section.

### Exercice 2

Elle reconstruit `fichiers`, donc `ajouter.py`, et aussi `tests`, `comportement` et `hors`, parce que tout cela est dans le texte. Elle ne reconstruit pas le rapport du Chapitre 11 ni les lignes de ripgrep : ils n'y sont pas. Elle ne doit pas les inventer. La dernière ligne de l'Exemple 12-1 ne relit que `fichiers`.

### Exercice 3

La section `tests` empêche de prendre l'existence des fichiers pour le critère : sans test nommé, le plan est refusé. L'existence de `ajouter.py` dans `fichiers` ne dit pas que `ajouter(1, 2)` vaut déjà 3. `accepter` ne lance pas pytest. Cette partie-là n'empêche pas encore de déclarer le travail fini. Le capteur du Chapitre 14 le fait.

## Chapitre 13

### Exercice 1

La réécriture remplace tout le texte par `def lire` seul. `garder` n'était pas dans ce texte, donc il disparaît. Le remplacement de `return 1` ne touche qu'une occurrence, et le reste du fichier, dont `garder`, reste. Si le plan ne liste qu'une fonction dans un fichier qui en contient deux, il faut refuser la réécriture du fichier entier. Le remplacement exact, ou un contexte qui ne couvre que la fonction visée, laisse l'autre en place.

### Exercice 2

Devant `refus: 2`, le modèle doit choisir une chaîne plus précise, ou passer à un contexte plus long. Devant `refus: 0`, il doit relire le fichier : le contexte n'existe plus. Dans les deux cas, il ne doit pas réenvoyer la même édition, et il ne doit pas croire que le fichier a changé. Le journal contient le refus. Le texte renvoyé avec le refus est l'ancien.

### Exercice 3

Vous pouvez conclure que, sur SWE-bench, avec GPT-4 Turbo, l'interface de SWE-agent change le taux par rapport à un shell, de 10,7 points sur Lite, et que le taux complet annoncé est 12,47 % des 2 294 tâches. Vous ne pouvez pas en conclure le taux du fil, ni le taux d'un autre modèle, ni que le remplacement exact de l'Exemple 13-1 produirait ces pourcentages. Le couple modèle–harness n'est pas le vôtre.

## Chapitre 14

### Exercice 1

F401 porte sur `autre.py`, qui est hors plan, et `ruff-apres` vaut encore 1 après la correction de `ajouter.py`. Le défaut n'a pas été introduit par le pas. Le journal note F401, le chemin, et « hors plan, déjà présent ». On n'envoie pas au modèle l'ordre de modifier `autre.py` dans ce pas.

### Exercice 2

`assert 1 == 3` signifie que pytest a exécuté le test et que l'assertion a échoué. Un `pytest` introuvable ne produit pas cette ligne : l'outil n'a pas tourné. La reprise d'un test rouge modifie le code de production, pas le test protégé. La reprise d'un outil absent signale le contrat. Elle ne modifie pas `ajouter.py` pour compenser.

### Exercice 3

La durée change d'une machine à l'autre, et d'un lancement à l'autre, sans que le test change de sens. `1 passed` et le code 0 suffisent à dire que le test nommé est vert. Le journal dépend de ce fait, pas du chronomètre.

## Chapitre 15

### Exercice 1

Le fichier protégé a changé. Le pas est refusé même si pytest vaut 0. Le Chapitre 14, qui ne regarde que la couleur, accepterait ce vert. Il ne voit pas que l'assertion est passée de 3 à 1, c'est-à-dire à la valeur que le code faux renvoyait déjà.

### Exercice 2

Le harness archive la commande, le fichier, et le code de retour 1, sur le code d'avant le correctif. Si `nouveau-avant` valait 0, le test nouveau réussissait déjà sur le code ancien. Il ne caractériserait pas un comportement manquant. Le droit d'éditer les tests n'aurait pas de rouge à montrer.

### Exercice 3

`verts_mais_protege` contient `test_ajouter.py`, parce que son texte diffère de `avant`. Pytest à 0 ne compense pas. Le critère est le vert et l'absence de modification des tests protégés. Les deux doivent tenir.

## Chapitre 16

### Exercice 1

Le pas est le diff entier. `notes.env` est hors plan et contient `SECRET`. Le correctif de `ajouter.py` ne retire pas ces deux faits. Après `restore`, `ajouter.py` retrouve `return a` et `notes.env` n'existe plus. Le journal garde `revue` et `secret` vrai. Sans cette ligne, la restauration effacerait la seule trace de l'échec.

### Exercice 2

Le front du Chapitre 6 se calcule sur des mesures, pas sur un avis. L'avis peut être faux alors que `secret` est vrai. Il peut guider la reprise, par exemple en nommant d'où le fichier vient, ou attendre un humain. Il ne choisit pas le harness.

### Exercice 3

`refus: 0` est un refus d'édition : relire, ne pas renvoyer le même contexte. `FAILED` est un test rouge : modifier la production, pas le test protégé. `SECRET` est une revue : refaire le diff sans ce fichier, depuis le commit. Dans les trois cas, réessayer la même action telle quelle est interdit. Le classement précède la reprise.

## Chapitre 17

### Exercice 1

12,47 % a pour dénominateur 2 294 tâches. 18,00 % a pour dénominateur 300 tâches Lite, un sous-ensemble filtré, pas le même jeu. L'écart ne dit pas que l'agent a progressé de l'un à l'autre. « SWE-agent résout 12 % » omet le modèle, GPT-4 Turbo, le harness, et le jeu. Sans eux, le chiffre n'est pas celui de l'article.

### Exercice 2

Le premier essai vaut 0,8 et le maximum vaut 0,9. Promouvoir sur 0,8 ignore un essai à 0,7 et un essai à 0,9. Le calcul n'est pas Terminal-Bench 2 : les 0 et les 1 sont écrits dans la page, il n'y a pas 89 tâches, pas de terminal, pas le harness de Lee et al. Les cinq essais de l'artefact sont un autre protocole, sur un autre jeu.

### Exercice 3

Les tâches du fil ont été choisies par l'auteur du harness. Elles échouent là où les capteurs regardent, plus facilement qu'un problème ouvert par quelqu'un d'autre dans un dépôt non vu. SWE-bench part de problèmes et de *pull requests* réels. La règle du Chapitre 6 reste : le jeu de test ne choisit pas. Un essai de plus sur le jeu de recherche ne le remplace pas.
