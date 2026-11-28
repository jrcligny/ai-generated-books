# Annexe A. Solutions des exercices

Cette annexe reprend les exercices dans l'ordre des chapitres. Les questions de compréhension n'y figurent pas : leur réponse est dans le chapitre. Les exercices des Chapitres 1 à 6 figurent ici. Ceux des chapitres suivants seront ajoutés quand ces chapitres seront rédigés.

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
