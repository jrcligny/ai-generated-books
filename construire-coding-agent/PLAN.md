# Plan — Construire un coding agent

Document de travail. Aucun chapitre n'est rédigé. L'auteur valide ce plan avant toute rédaction. Les conventions de manuscrit sont dans [STYLE.md](STYLE.md).

## 1. Titre, public, prérequis, promesse, fil technique

**Titre proposé.** Construire un coding agent.

Le dossier du livre est `construire-coding-agent/`, sur le modèle de `construire-agent-conversationnel/`. Le titre et le dossier suivent le terme que le lecteur utilise. La prose dit « agent de code », et *coding agent* à la première occurrence. Le glossaire tient les deux.

**Public.** Ingénieur logiciel senior et *AI engineer* qui construit déjà, en production, un agent conversationnel et un agent de code en bac à sable, déployés sur Kubernetes. Il connaît la boucle agentique, les outils, MCP, l'observabilité et une passerelle de modèles. Sa pile est Python, Docker, Kubernetes, Terraform et Helm. Il appelle des modèles OpenAI, souvent à travers cette passerelle. Le livre reste agnostique au fournisseur : les exemples parlent le contrat d'outils compatible OpenAI, et aucun listing ne dépend d'un autre SDK.

**Prérequis.** Lire du Python, lancer un conteneur, lire un manifeste Kubernetes court, appeler un modèle avec des outils. Le livre ne reprend pas l'introduction aux modèles de langage, ni le cours sur MCP, ni un tutoriel Helm. *De l'assistant à l'agent* a déjà nommé le *harness* pour un assistant conversationnel et, au chapitre 17, l'usage d'un agent de code pour écrire ce harness. Ce livre-ci se lit seul. Aucun chapitre ne suppose l'autre. La préface dit où les deux se touchent : là-bas, l'agent de code est un outil ; ici, il est l'objet.

**Promesse.** À la fin du livre, le lecteur tient un agent de code dont il peut justifier chaque couche, et une boucle externe qui en fait évoluer le harness pendant que le modèle reste figé. Il sait poser une boucle, des outils, un bac à sable et un score. Il sait ranger le code, les scores et les trajectoires brutes pour qu'un proposeur les interroge, et choisir un candidat sur un front de Pareto sans ouvrir le jeu de test. Il sait quand chercher par le texte, par la structure, par la similarité ou par un graphe, et ce que coûte chaque choix. Il sait faire produire une modification qui passe par un plan, un format d'édition, une exécution, des capteurs déterministes et une revue. Il sait tenir le contexte : budget, sélection, compaction, cache, sous-agents, fichiers d'instructions. Il sait ce qu'il faut durcir pour laisser cet agent exécuter du code en production : permissions, bac à sable, MCP, traces, évaluations continues, version du harness déployée à côté du modèle.

**Fil technique.** Un seul programme Python, repris de chapitre en chapitre, sans nom de produit et sans entreprise fictive. C'est l'agent du livre. Chaque chapitre en change un mécanisme, et le score sur un petit jeu de tâches dit si le changement sert.

Le jeu n'est pas une histoire. Ce sont des tâches minimales, construites pour qu'un seul mécanisme fasse la différence : un test qui échoue, une chaîne que ripgrep trouve et qu'un embedding rate, un appelant qu'un graphe révèle, un correctif qui ne passe qu'en modifiant le test, une trajectoire qui dépasse la fenêtre. Le bac à sable est un conteneur. La boucle externe écrit, pour chaque harness essayé, un répertoire avec le code, les scores et les trajectoires brutes.

Les bancs publics — SWE-bench, Terminal-Bench 2 — sont lus, datés et critiqués. Ils ne sont pas le travail à lancer. Le dépôt de référence de Meta-Harness estime lui-même qu'une itération de recherche sur Terminal-Bench 2, en configuration papier, prend environ quatre à six heures et coûte de l'ordre de 500 dollars. Le fil reste exécutable sur une machine de développement.

**Langue et ton.** Français clair et professionnel, selon [STYLE.md](STYLE.md). Le « vous » s'adresse à l'ingénieur. L'intuition et le contrat précèdent le code. Les limites sont dites au moment où le mécanisme les rend visibles. Trois degrés — établi, pratique courante, zone d'incertitude — séparent un résultat de papier, un geste d'équipe et un classement ou un tarif.

## 2. Ce que le dépôt impose

Ce qui existe, et que ce livre reprend :

- Un dossier par livre, en kebab-case, avec un `README.md` qui tient lieu de fiche. Pas de fichier de métadonnées. Le `README.md` racine enregistre la liste des livres.
- Un fichier Markdown par pièce, préfixé par deux chiffres dans l'ordre de lecture, le jour où la rédaction commencera. Les ouvertures de partie sont des fichiers distincts, courts. Ce plan ne crée aucun de ces fichiers.
- Des titres de chapitre de la forme `Chapitre N. Titre en casse de phrase`.
- La fin de chapitre `## Ce qu'il faut retenir`, puis `## Références`.
- L'ouverture en prose, puis `## Objectifs`. La finalité n'a pas de rubrique. Elle est dans les paragraphes d'ouverture.
- Les solutions en annexe, pas en fin de chapitre.

Le guide de style de ce livre est [STYLE.md](STYLE.md), repris du guide O'Reilly déjà adapté pour *Fondamentaux du Machine Learning*, et ajusté pour un agent de code. Il ne réécrit pas les conventions des autres livres.

## 3. Le mot, et le système

Le mot est plus large que le système que la partie I prend pour fil. Trois usages publiés coexistent. Le chapitre 1 les pose, et le reste du livre ne les mélange plus.

**Le programme autour d'un modèle figé.** Lee, Nair, Zhang, Lee, Khattab et Finn (2026), Stanford, article *Meta-Harness: End-to-End Optimization of Model Harnesses*, définissent le *harness* comme le code qui décide quoi stocker, quoi récupérer et quoi présenter au modèle. Le modèle, noté *M*, reste figé. Le harness *H* construit les invites, lit les réponses et met à jour son état. L'objectif est le harness qui maximise la récompense attendue sur la distribution de tâches. Quand plusieurs objectifs comptent, par exemple l'exactitude et le coût de contexte, les candidats sont comparés par dominance de Pareto.

**Meta-Harness, le système.** Avec capitale et trait d'union, c'est le nom de leur boucle externe. Un agent de code, le proposeur, lit un système de fichiers qui contient, pour chaque harness déjà évalué, le code source, les scores et les trajectoires brutes. Il propose un nouveau harness. Une validation d'interface précède l'évaluation. L'évaluation est faite hors du proposeur, sur un jeu de recherche. Le proposeur ne voit pas le jeu de test. Il n'y a pas de règle de sélection du parent : le proposeur consulte les candidats qu'il juge utiles. La boucle renvoie le front de Pareto. L'algorithme 1 de l'article est cette boucle. Dans leurs expériences, le proposeur est Claude Code avec Opus 4.6, et un harness est un programme Python. Une exécution typique évalue une soixantaine de harness sur une vingtaine d'itérations. Le système de fichiers dépasse la fenêtre du proposeur : il l'interroge avec des outils de terminal, `grep` et `cat`, au lieu d'ingérer l'historique en un seul appel. Sur la recherche Terminal-Bench 2 décrite à l'annexe A, le proposeur lit un médian de 82 fichiers par itération (entre 69 et 99), pour environ 41 % de code, 40 % de trajectoires et 6 % de fichiers de scores.

L'ablation sur la classification de texte, au jeu de recherche, isole ce que cet accès change. Scores seuls : médiane 34,6, meilleur 41,3. Scores plus résumé : médiane 34,9, meilleur 38,7. Accès aux trajectoires brutes : médiane 50,0, meilleur 56,7. Le résumé ne rattrape pas le signal manquant. Ces chiffres sont ceux des tableaux 3 et 4, pas ceux du jeu de test. Sur le jeu de test de classification, le harness retenu atteint 48,6 % d'exactitude moyenne et 11,4 milliers de jetons de contexte, soit 7,7 points au-dessus d'ACE pour environ quatre fois moins de contexte. Le livre citera ces chiffres avec le jeu auquel ils appartiennent.

**Le sens plus large, hors de cet algorithme.** Trois sources publiées élargissent le mot. Le livre les attribue, et ne leur prête pas les mesures de l'article.

Lilian Weng, *Harness Engineering for Self-Improvement* (4 juillet 2026), définit un harness comme le système autour d'un modèle de base qui orchestre l'exécution : comment le modèle pense et planifie, appelle des outils et agit, perçoit et gère le contexte, range des artefacts et évalue des résultats. Elle y ajoute, par rapport aux cadres « modèle, mémoire, outils, planification, action », la conception du flux, les permissions et l'état persistant. Elle situe Meta-Harness comme un cran de plus : l'objet optimisé est le code qui décide quoi stocker, récupérer et présenter. Son panorama cite aussi ACE, MCE, ADAS, AFlow et STOP. Le livre s'en sert comme carte, pas comme preuve expérimentale.

Ryan Lopopolo, *Harness engineering: leveraging Codex in an agent-first world* (OpenAI, 11 février 2026), décrit une pratique d'équipe : les humains conçoivent l'environnement, l'intention et les boucles de retour qui rendent un agent de code fiable. Le billet rapporte un produit interne écrit par Codex, un `AGENTS.md` court tenu comme table des matières, une base `docs/` tenue comme source de vérité, et des journaux rendus lisibles par l'agent. Ce sont des choix de cette équipe, datés, pas un algorithme.

Birgitta Böckeler, *Harness engineering for coding agent users* (martinfowler.com, 2 avril 2026), part de la formule large « agent = modèle + harness », puis la resserre pour qui *utilise* un agent de code. Une part du harness est déjà dans l'outil. L'utilisateur ajoute un harness externe : des guides en amont (*feedforward*) et des capteurs en aval (*feedback*), chacun soit calculatoire et déterministe (tests, linter, types), soit inférentiel (revue par un modèle). Elle sépare maintenabilité, architecture et comportement, et écrit que le comportement reste le moins bien couvert, parce qu'une suite de tests écrite par l'agent ne suffit pas à faire confiance. Le livre reprend ce vocabulaire aux chapitres 14, 16 et 24, comme cadre d'ingénierie, pas comme résultat chiffré.

**Ce que la partie I construit, et ce qu'elle ne confond pas.** Le fil optimise un programme exécutable : la boucle, les outils, le bac à sable, la façon de remplir le contexte. C'est l'objet de Lee et al. Meta-Harness Studio (`engn-dev/meta-harness-studio`) montre une autre portée, utile et distincte : une spécification `.harness/` — instructions, serveurs MCP, permissions, skills, sous-agents — projetée vers Claude Code, Codex, OpenCode, Cline, Kilo Code et Pi, puis une boucle d'optimisation sur cette spécification. Le README du studio relie sa boucle à l'article, avec un proposeur simulé par défaut, sans jeton, et un proposeur externe en option. Son front suit le taux de passage, les jetons de contexte, le temps et le coût : ces quatre axes sont le choix du studio. L'article, lui, parle d'un front lorsque plusieurs objectifs comptent, et le montre sur l'exactitude et le contexte. Le chapitre 5 sépare les deux objets. Chercher le programme de l'agent, et projeter des consignes vers plusieurs outils, ne sont pas la même opération. Le studio ne remplace pas la boucle que le lecteur écrit.

Les expériences de l'article servent de référence lue, pas de travaux pratiques.

- Classification en ligne et raisonnement mathématique avec recherche : elles montrent qu'un harness trouvé sur un modèle peut se transférer à d'autres modèles, et qu'un front exactitude–contexte est un objet que le proposeur peut viser. Le gain moyen de 4,7 points sur 200 problèmes de niveau OMI, à travers cinq modèles tenus hors de la recherche, est le résultat de transfert que le chapitre 4 rapporte.
- Terminal-Bench 2 : 89 tâches, recherche initialisée depuis Terminus 2 et Terminus-KIRA, évaluation finale sur les mêmes 89 tâches. Les auteurs le disent : c'est un problème de découverte, pas un jeu de test tenu à l'écart, le banc étant trop petit et trop cher pour un découpage qui laisserait encore un signal. Ils contrôlent le surapprentissage par inspection manuelle et par des expressions régulières cherchant des chaînes propres à une tâche. Sur Opus 4.6, le harness trouvé atteint 76,4 % (dépôt d'artefact : 89 tâches × 5 essais ; facile 4 tâches à 100, moyen 55 à 81,1, difficile 30 à 64,7), au-dessus de Terminus-KIRA à 74,7 %, sous ForgeCode à 81,8 %, score que les auteurs disent n'avoir pas pu reproduire depuis le seul code public. Sur Haiku 4.5, 37,6 %, au-dessus de Goose à 35,5 %. La modification retenue est un amorçage d'environnement : avant la boucle, un instantané du bac à sable (répertoire de travail, listing de `/app` tronqué à 20 entrées, langages et versions, gestionnaires de paquets, mémoire) est injecté dans l'invite initiale, avec un délai de 15 secondes et un échec silencieux, environ 80 lignes au-dessus de Terminus-KIRA. Le gain porte sur 7 tâches sur 89, surtout quand l'outillage disponible ne se devine pas. L'annexe A raconte comment le proposeur a écarté des réécritures de prompt et de machine à états, confondues entre elles, avant de s'arrêter sur cet ajout.

Le chapitre 6 lit cette trajectoire. Il enseigne aussi pourquoi le fil du livre, lui, garde un jeu de test que le proposeur ne voit pas. Reprendre le protocole « même jeu pour chercher et pour annoncer » serait copier la limite que les auteurs ont nommée, pas le mécanisme.

## 4. Ordre retenu

Cinq parties, vingt-neuf chapitres. Chaque chapitre consomme un mécanisme déjà posé. Le fil technique est le témoin : on ne lui ajoute une couche que lorsque le score, la trajectoire ou le déploiement la rendent nécessaire.

```mermaid
flowchart TD
  subgraph p1 [Partie I. Chapitres 1 à 6]
    base["Boucle, bac à sable, score"] --> meta["Boucle externe et front de Pareto"]
  end
  meta --> p2["Partie II. Chapitres 7 à 11. Trouver où agir"]
  p2 --> p3["Partie III. Chapitres 12 à 17. Produire une modification qui passe"]
  p3 --> p4["Partie IV. Chapitres 18 à 23. Tenir le contexte"]
  p4 --> p5["Partie V. Chapitres 24 à 29. Production"]
```

1. **Nommer le harness avant de le coder.** Le chapitre 1 fixe le vocabulaire et la frontière modèle figé / programme cherchable. Sans cela, la boucle du chapitre 2 et la recherche du chapitre 4 portent le même nom pour deux objets.
2. **Une boucle mesurable avant toute recherche.** Les chapitres 2 et 3 posent l'agent minimal : contrat d'outils compatible OpenAI, trois outils, bac à sable sans secret et sans réseau, journal brut, score sur le petit jeu. Le meta harness n'a rien à chercher tant que cet agent n'existe pas et ne rate pas des tâches pour des raisons lisibles.
3. **Le meta harness tout de suite après, sur ce socle encore petit.** Les chapitres 4 à 6 installent la boucle externe pendant que le harness tient en un fichier et que les trajectoires tiennent dans un répertoire. Attendre la partie V apprendrait à chercher un système déjà trop gros pour qu'on voie le mécanisme. Le reste du livre est une suite de changements que cette boucle sait évaluer.
4. **Chercher dans le code avant de prétendre éditer juste.** La partie II enrichit les outils que le chapitre 3 a laissés minimaux. Une modification au mauvais endroit passe parfois les tests. Le proposeur de la partie I a déjà dû chercher dans un système de fichiers plus grand que sa fenêtre : le lecteur a vu le besoin avant d'en apprendre les variantes.
5. **Produire une modification qui passe, une fois que l'agent peut trouver l'endroit.** La partie III ajoute le plan, le format d'édition, les capteurs déterministes, le TDD, la revue et la reprise. Le score du chapitre 3 était un lanceur. Le chapitre 17 dit ce qu'un chiffre signifie, sur SWE-bench, sur Terminal-Bench 2 et sur le jeu du livre.
6. **Le contexte après que les trajectoires débordent.** La recherche, les journaux de tests et les diffs remplissent la fenêtre. La compaction et le résumé s'enseignent alors, avec l'ablation de l'article déjà en main : résumer trop tôt détruit le signal que le proposeur, et parfois l'agent lui-même, devra relire. Le cache de prompt s'enseigne sur une boucle réelle, dont le préfixe stable est le contrat d'outils posé au chapitre 2.
7. **La production en dernier, sur un agent qui a déjà un score, des traces et un harness versionnable.** Les permissions minimales sont au chapitre 3, assez pour travailler. La partie V les durcit pour Kubernetes, sépare ce qui reste dans le processus de ce qui part en MCP, aligne l'observabilité sur le magasin que le proposeur interroge, et ne déploie qu'un harness déjà choisi sur un jeu tenu à l'écart.

Les sous-agents occupent deux chapitres, le 11 et le 22. Le premier explore le dépôt et doit rapporter des chemins, des lignes et des citations. Le second isole une trajectoire longue hors du parent. Les fusionner mélangerait un outil de recherche et une politique de fenêtre. Les deux renvoient à la même ablation : un compte-rendu qui ne contient qu'un résumé jette le signal.

Les traces occupent le chapitre 6 en miniature (fichiers que le proposeur peut interroger) et le chapitre 27 en production (spans, coût, taux de cache, corrélation avec la tâche). Le second ne réenseigne pas le premier : il rend le même journal exploitable à côté des métriques déjà en place chez le lecteur.

## 5. Hors périmètre

Annoncé en conclusion, sans chapitre :

- la co-évolution des poids et du harness (piste nommée par Lee et al. ; WHALE l'explore en alternant ajustement du modèle et recherche de harness) ;
- l'entraînement, le *fine-tuning* et le RL des modèles ;
- un tour d'horizon des produits d'agent de code ;
- MCP Apps et la conception de l'agent conversationnel, traités dans l'autre livre ;
- un tutoriel Terraform ou Helm ;
- l'exécution réelle de SWE-bench ou de Terminal-Bench 2 comme travail du fil ;
- la génération de bancs d'essai (MetaBench-Harness) et la recherche de harness au moment du test sur des traces non étiquetées (TTHE), citées comme voisines si un chapitre les croise, pas développées.

## 6. Étendue

Il n'y a pas de cible ni de plafond de pages. Trois chapitres pèseront plus que les autres, parce que le mécanisme s'y joue : le 4 (lire l'article sans en faire un résumé creux), le 5 (écrire la boucle externe), le 17 (dire ce qu'un chiffre mesure). Les chapitres d'outils de recherche restent plus courts : chacun est un compromis, pas un manuel de la commande.

## 7. Gabarit de chaque chapitre

L'ordre est fixe. [STYLE.md](STYLE.md) en donne la forme.

1. Titre de niveau 1 : `Chapitre N. Titre en casse de phrase`, suivi d'un paragraphe.
2. Ouverture, avant tout titre de section : un ou deux paragraphes. La finalité y apparaît sans rubrique. Le lecteur voit à quoi le mécanisme sert dans l'agent du livre.
3. `## Objectifs`. Quatre objectifs observables, à l'infinitif.
4. Corps : mécanisme, contrat, code ou démo sur le fil, limite. Le terme nouveau est en italique à la première occurrence. Figure, tableau et exemple numérotés sont annoncés avant.
5. `## Ce que ça change en pratique` : le levier (outil, budget, partage des jeux, permission, signal), la décision qu'il permet, et le cas où il ne s'applique pas.
6. `## Exercices` : trois exercices. L'énoncé tient dans le chapitre. La solution développée est à l'annexe A. Un exercice peut demander de reporter le mécanisme sur l'agent que le lecteur exploite déjà.
7. `## Questions de compréhension` : quatre questions courtes. La réponse est dans le chapitre.
8. `## Ce qu'il faut retenir` : cinq à huit puces.
9. `## Références`, dès qu'un travail est cité.

## 8. Préface, parties, conclusion, annexes

**Préface.** Pour qui, ce qui est supposé, la promesse, le fil technique, le sens des trois degrés de certitude, le fait que les classements et les tarifs sont datés, et que le livre a été écrit avec l'aide d'outils d'IA générative. Un paragraphe situe l'autre livre, sans le rendre nécessaire. Fichier prévu : `00-preface.md`.

**Ouvertures de partie.** La question de la partie, ce que chaque chapitre consomme du précédent, ce que le lecteur sait construire en sortant. La finalité y est implicite.

**Conclusion.** Les leviers dans l'ordre d'un diagnostic : le modèle est-il le bon objet à changer, le harness sait-il chercher, éditer, vérifier, tenir son contexte, et peut-on promouvoir une version. Puis ce que le livre laisse ouvert, dont la co-évolution des poids. Pas de nouveau mécanisme. Fichier prévu : `35-conclusion.md`.

**Annexe A. Solutions des exercices.** Le raisonnement, pas seulement la commande. Fichier prévu : `36-annexe-a-solutions.md`.

**Annexe B. Carte du fil.** Arborescence du programme, du jeu de tâches et du magasin de harness, et le contrat d'interface qu'un candidat doit respecter pour être évalué. Mémo de lecture, pas un chapitre nouveau. Fichier prévu : `37-annexe-b-fil.md`.

**Glossaire.** Tableau français / anglais / définition courte / chapitre. Fichier prévu : `38-glossaire.md`.

## 9. Les chapitres

### Partie I — Poser le harness, puis le chercher

Fichier d'ouverture prévu : `01-partie1.md`.

**Objectif de la partie.** Le lecteur sort avec un agent de code minimal, mesurable, et une boucle externe qui en cherche le harness sur un modèle figé. Il distingue le mot, le système Meta-Harness, et la pratique plus large décrite par Weng, Lopopolo et Böckeler.

#### Chapitre 1. Ce qui entoure un modèle figé

Fichier prévu : `02-ch01.md`.

Le chapitre pose les trois usages du § 3 et le formalisme court de l'article : modèle figé, harness, trajectoire, récompense, front quand les objectifs sont plusieurs. Il montre, sur un même modèle et deux harness minuscules du fil (invite seule, puis invite plus listing du répertoire), que le score bouge alors que les poids ne bougent pas. Il situe les optimiseurs de texte que l'article juge mal adaptés — OPRO, TextGrad, GEPA, AlphaEvolve et OpenEvolve, TTT-Discover, Feedback Descent — par ce qu'ils donnent au proposeur : fenêtre courte, dernier candidat, score scalaire, ou résumé. Le tableau 1 de l'article est reproduit avec sa légende. Les auteurs y estiment, en millions de jetons par itération, de l'ordre de 0,002 à 0,026 pour ces méthodes, et 10 pour Meta-Harness. C'est leur estimation du contexte produit par une évaluation, pas une mesure unique de tous les papiers. Le chapitre ouvre Tian et al. (SWE-bench Mobile) avant de reprendre le facteur annoncé par Lee et al., et il ouvre le billet de Can Bölük avant d'en rapporter l'affirmation. Tant que ces sources n'ont pas été lues, le facteur et le nombre de modèles restent en zone d'incertitude.

**À la fin, le lecteur sait** séparer modèle, harness et meta harness ; dire ce que le proposeur de Meta-Harness voit et ce que les optimiseurs de texte compressent ; expliquer pourquoi un score d'agent est un score de couple modèle–harness ; reconnaître une affirmation de billet qui n'est pas encore une mesure ouverte.

#### Chapitre 2. Une boucle que l'on peut arrêter et mesurer

Fichier prévu : `03-ch02.md`.

Le chapitre écrit la boucle du fil contre le contrat d'outils compatible OpenAI : message du développeur, définition des outils, appel, résultat, nouvel appel. L'adaptateur est le SDK OpenAI. Un aparté dit comment le même contrat se mappe si la passerelle ne parle que Chat Completions ou que Responses ; la préface aura épinglé la surface utilisée. La boucle appartient au harness : limite de tours, limite de durée, limite de jetons, arrêt quand le modèle rend une réponse finale, arrêt quand un outil déclare l'échec. Chaque tour est déjà un enregistrement structuré, parce que le chapitre 6 devra le relire. Le chapitre ne réenseigne pas la boucle conversationnelle de l'autre livre. Il fixe ce qui change pour du code : le résultat d'un outil est souvent un artefact de fichier ou de processus, et l'arrêt utile est parfois « les tests passent », pas « l'utilisateur a répondu ».

**À la fin, le lecteur sait** écrire une boucle d'agent de code sur le contrat d'outils OpenAI ; placer trois arrêts qui ne dépendent pas du modèle ; produire un journal de tour exploitable ; reconnaître une boucle qui ne peut pas terminer.

#### Chapitre 3. Bac à sable, outils et premier score

Fichier prévu : `04-ch03.md`.

Trois outils suffisent à rendre l'agent du chapitre 2 capable d'agir : lire un fichier, remplacer une chaîne exacte, exécuter une commande. Ils tournent dans un conteneur dont le contrat minimal est déjà une permission : utilisateur non root, système de fichiers de travail limité au dépôt de la tâche, pas de secret monté, réseau coupé, délai tué. Le chapitre le pose comme le minimum du fil, et renvoie le durcissement Kubernetes au chapitre 25. Le lanceur évalue le harness sur le petit jeu, écrit le score à côté de la trajectoire, et sépare déjà un jeu de recherche et un jeu de test, même si chacun ne compte que quelques tâches. Une tâche de fumée montre le cycle complet : le test échoue, l'agent édite, le test passe, le journal reste sur le disque. Le chapitre nomme ce que ce score ne dit pas : une tâche trop facile, un test que l'agent pourrait modifier, un seul essai sur un modèle non déterministe. Le chapitre 17 y reviendra avec des bancs publics.

**À la fin, le lecteur sait** enfermer l'exécution dans un conteneur au contrat minimal ; brancher trois outils sans donner le réseau ni un secret ; lancer un score reproductible sur un jeu minuscule et en garder la trajectoire brute ; dire ce que ce premier score ne permet pas encore d'affirmer.

#### Chapitre 4. Meta-Harness : une recherche sur le code du harness

Fichier prévu : `05-ch04.md`.

Le chapitre lit l'article de près, là où le chapitre 1 l'a seulement situé. Il déroule l'algorithme 1 : population initiale, évaluation, magasin, proposeur qui consulte le magasin, validation d'interface, évaluation hors du proposeur, front de Pareto. Il explique l'absence de règle de parent comme un choix assumé : le proposeur décide quoi lire, quoi incriminer, s'il faut une retouche ou une réécriture. Il rapporte les trois domaines, avec le jeu de chaque chiffre : classification (tableau 2, jeu de test ; tableaux 3 et 4, jeu de recherche), mathématiques (tableau 6, 200 problèmes, cinq modèles hors recherche, gain moyen de 4,7 points sur l'absence de recherche), Terminal-Bench 2 (tableau 7, et la réserve explicite sur l'absence de jeu tenu à l'écart). Il résume l'amorçage d'environnement et la trajectoire qualitative de l'annexe A sans en faire un tutoriel de prompt. Les conseils d'ingénierie de l'annexe D — skill qui contraint les sorties et la sûreté plutôt que la procédure de diagnostic, jeu de recherche sur lequel la base échoue, journaux navigables, test d'interface avant le banc cher, évaluation hors du proposeur — deviennent les contraintes du chapitre 5. `ONBOARDING.md` fournit la liste de contrôle d'un domaine nouveau : tâches répétées, critère de succès stable, harness capable de bouger à modèle figé, jeu final hors du proposeur. Le chapitre situe Studio, ADAS, AFlow, DSPy, ACE et MCE en une section : objets voisins, pas des synonymes.

**À la fin, le lecteur sait** réexpliquer la boucle externe sans le README ; attribuer chaque chiffre majeur de l'article au bon jeu ; dire pourquoi les trajectoires brutes dominent les résumés dans l'ablation publiée ; écrire les contraintes qu'une implémentation doit respecter avant la première itération.

#### Chapitre 5. Écrire la boucle externe

Fichier prévu : `06-ch05.md`.

Le lecteur écrit, pour l'agent du livre, le document que `ONBOARDING.md` appelle `domain_spec.md` : tâche, critère, ce que le harness a le droit de changer, ce qui reste figé (le modèle, le lanceur d'évaluation, le jeu de test), budget, règle d'arrêt. Puis il écrit la plus petite boucle qui respecte l'annexe D. Le magasin est une arborescence de répertoires, un candidat par dossier, code, configuration, scores et trajectoires en JSON. Un test d'interface importe le module, instancie la classe et joue une tâche minuscule avant toute évaluation coûteuse. Le lanceur d'évaluation n'est pas le proposeur. Le proposeur est l'agent du livre, appelé sur un modèle OpenAI, avec un skill qui lui dit où écrire, ce qu'il ne doit pas modifier, et quels objectifs le front retient. Le chapitre montre l'adaptation documentée par le README de Meta-Harness : changer de proposeur, c'est remplacer l'enveloppe, ici `claude_wrapper.py` dans l'exemple Terminal-Bench 2, par une enveloppe qui journalise. Il montre aussi, comme objet différent, la projection `.harness/` de Meta-Harness Studio vers plusieurs outils hôtes, et le fait que le proposeur simulé du studio n'est pas celui de l'article. Une itération sur deux ou trois tâches de recherche suffit à vérifier que le candidat est bien celui qui a produit le score.

**À la fin, le lecteur sait** rédiger un `domain_spec.md` honnête, y compris les inconnues ; implémenter le magasin, la validation d'interface et une itération ; brancher un proposeur compatible OpenAI qui journalise ; expliquer ce que Studio projette et ce qu'il ne cherche pas à la place du programme.

#### Chapitre 6. Le front de Pareto et le jeu de test

Fichier prévu : `07-ch06.md`.

Le chapitre apprend à lire une recherche. Sur le fil, le front retient les candidats non dominés selon le taux de passage et les jetons de contexte, les deux axes que l'article met en avant ; le temps et le coût sont ajoutés comme mesures que le lecteur suit, avec l'attribution juste : les quatre axes simultanés sont le choix de Studio, pas une table de l'article. Il n'y a pas de sélection de parent. Le proposeur peut partir d'un candidat ancien. Le chapitre rejoue, à partir de l'annexe A, le raisonnement causal publié : deux régressions partagent une réécriture de prompt, le proposeur isole cette confusion, les retouches de la machine à états restent fragiles, l'ajout d'information avant la boucle l'emporte. C'est une lecture, pas une consigne de copier l'amorçage. Le jeu de test du fil reste invisible du proposeur et inutilisé pour le choix. Le chapitre explique, comme limite publiée et non comme modèle, pourquoi l'expérience Terminal-Bench 2 a cherché et annoncé sur les mêmes 89 tâches, et quels contrôles de fuite les auteurs décrivent (inspection, expressions régulières, pas un second jeu). Une fuite par l'état persistant — mémoire du harness qui a vu la tâche — est montrée sur une tâche du fil.

**À la fin, le lecteur sait** calculer un front sur deux objectifs et dire lesquels il a choisis ; lire une trajectoire de proposeur pour séparer une cause et une coïncidence ; garder le jeu de test hors du choix ; reconnaître une fuite par les données ou par l'état.

### Partie II — Trouver où agir

Fichier d'ouverture prévu : `08-partie2.md`.

**Objectif de la partie.** Le lecteur dote l'agent d'outils de recherche dont il connaît le raté propre, et il sait les composer. Le proposeur du chapitre 5 s'en sert aussi sur le magasin.

#### Chapitre 7. Recherche littérale : ripgrep et glob

Fichier prévu : `09-ch07.md`.

`ripgrep` (Andrew Gallant) parcourt un arbre en respectant les fichiers ignorés par Git, en littéral ou en expression régulière. `glob` sélectionne des chemins par un motif, sans lire le contenu. Le chapitre les branche comme outils de l'agent, avec une sortie tronquée et un compte d'occurrences, pour que le résultat tienne dans le journal du chapitre 2. La démo oppose une tâche où le symbole a un nom stable, que la recherche littérale trouve tout de suite, et une tâche où le nom a divergé, où elle ne trouve rien. Le coût est faible, le résultat est exact, et l'outil est aveugle au sens et à la syntaxe. Une recherche qui ignore `.gitignore` noie l'agent sous les fichiers générés. Le chapitre compare brièvement `grep` POSIX et ripgrep par ce qui change le contrat de l'outil : respect de l'ignore, vitesse, et le fait que l'agent doit recevoir une sortie bornée dans les deux cas.

**À la fin, le lecteur sait** exposer ripgrep et glob avec une sortie bornée ; dire pour quelle question la correspondance exacte est le bon outil ; reconnaître un silence dû au motif ou aux fichiers ignorés ; garder ces outils dans le proposeur qui fouille le magasin.

#### Chapitre 8. Structure du code : tree-sitter, symboles et LSP

Fichier prévu : `10-ch08.md`.

tree-sitter (Max Brunsfeld) construit un arbre de syntaxe concret, incrémental, par une grammaire par langage. Le chapitre l'utilise pour deux opérations que le texte seul rate : trouver une définition selon la syntaxe, et interroger une forme (ast-grep) quand le motif est un arbre et non une chaîne. Un index de symboles — ctags universel, ou un index SCIP tel que le publie Sourcegraph — répond « où est défini ce nom » sans reparcourir l'arbre à chaque question. LSP, le protocole de serveur de langage, ajoute ce que l'arbre ne sait pas seul : le type résolu, la définition qui traverse les imports, les références d'un symbole dans le projet, à condition qu'un serveur soit lancé et à jour dans le bac à sable. Le compromis est montré sur le fil : tree-sitter reste juste tant que le fichier parse, même si le projet ne compile pas ; LSP ment ou se tait quand le serveur n'a pas vu la dépendance ; l'index accélère la question lexicale sur les symboles et vieillit si on oublie de le reconstruire. Le chapitre ne fait pas de LSP un successeur de tree-sitter. Ce sont trois contrats.

**À la fin, le lecteur sait** choisir entre une requête d'arbre, un index de symboles et un serveur de langage ; dire ce qui casse quand le projet ne compile pas ; borner le coût d'un serveur lancé dans le bac à sable ; exposer à l'agent une réponse de symbole avec fichier et ligne.

#### Chapitre 9. Recherche sémantique par embeddings

Fichier prévu : `11-ch09.md`.

Un embedding de code associe un vecteur à un fragment. La recherche classe les fragments par similarité cosinus avec la question. L'exemple d'indexation utilise un modèle d'embeddings exposé par une API compatible OpenAI, le nom du modèle restant un paramètre. Le chapitre montre le découpage, qui décide du résultat autant que le modèle : fichier entier, fonction, fenêtre glissante. Il montre l'obsolescence : un index construit avant l'édition du chapitre 13 répond sur l'ancien code. Il montre le raté propre, sur une tâche du fil : la similarité rapproche un commentaire thématique et rate l'identifiant exact que ripgrep trouve. Aucun taux de rappel chiffré n'est inventé. Le chapitre dit comment en mesurer un sur le jeu du lecteur, avec le protocole du chapitre 17. Le coût d'embedding et le coût de requête sont séparés, parce que seul le second tombe à chaque tour.

**À la fin, le lecteur sait** indexer un dépôt par fragments et interroger par similarité ; dire quand la similarité est le mauvais outil face à ripgrep ou à LSP ; reconstruire ou invalider l'index après une édition ; estimer le coût d'indexation à part du coût de la boucle.

#### Chapitre 10. Carte du dépôt et graphe de code

Fichier prévu : `12-ch10.md`.

Une carte de dépôt est un résumé structurel qui tient dans un budget de jetons. Le chapitre étudie celle d'Aider (Paul Gauthier, 2023, *Building a better repository map with tree-sitter*) : définitions et références extraites par tree-sitter, graphe de fichiers reliés par les symboles partagés, rang PageRank, biais vers les fichiers déjà dans la conversation, coupe au budget (`--map-tokens`, 1 000 jetons par défaut dans ce billet). Il en reprend le mécanisme sur un petit dépôt du fil, assez pour que le lecteur voie quels symboles survivent à la coupe. Un graphe d'appels, plus ciblé que la carte, répond « qui appelle cette fonction ». Le chapitre le construit à partir des références tree-sitter, et dit ce que ce graphe rate : appels dynamiques, réflexion, registres remplis au démarrage. La carte sert quand l'agent ne sait pas encore où chercher. Le graphe sert quand il a un symbole et veut les sites. Les deux vieillissent comme l'index du chapitre 9.

**À la fin, le lecteur sait** construire une carte bornée par un budget de jetons et expliquer ce que le rang a écarté ; suivre les références d'un symbole dans un graphe ; nommer les appels qu'un graphe statique ne voit pas ; décider si la carte entre dans le préfixe stable du chapitre 21 ou se recharge à la demande.

#### Chapitre 11. Sous-agents d'exploration

Fichier prévu : `13-ch11.md`.

Un sous-agent d'exploration reçoit une question et un budget, lit le dépôt avec les outils des chapitres 7 à 10, et rend un rapport au parent. Son intérêt est de ne pas verser dans le parent toutes les sorties de ripgrep. Sa limite est celle de l'ablation du chapitre 4 : un rapport qui ne fait que paraphraser jette les trajectoires. Le contrat du fil exige des chemins, des intervalles de lignes et des citations courtes, plus la liste des outils appelés. Le parent peut rouvrir un fichier ; il ne réécrit pas l'exploration. Le chapitre montre un cas où le sous-agent se trompe de fichier avec assurance, et où la citation permet au parent de le voir. Weng décrit le schéma général — lancer, lire les journaux, annuler, fusionner — et le besoin de ranger cet état dans des fichiers. Le chapitre applique ce schéma à l'exploration, et laisse l'isolement de contexte au chapitre 22.

**À la fin, le lecteur sait** écrire le contrat d'un sous-agent d'exploration qui rend des preuves et pas seulement un avis ; limiter son budget de tours et de jetons ; détecter un rapport non vérifiable ; choisir entre explorer dans le parent et déléguer.

### Partie III — Produire une modification qui passe

Fichier d'ouverture prévu : `14-partie3.md`.

**Objectif de la partie.** Le lecteur fait de l'agent un producteur de modifications vérifiables : un plan, un format d'édition, des capteurs déterministes, une discipline de tests, une revue, une reprise, et une mesure dont il connaît le biais.

#### Chapitre 12. Planifier une modification

Fichier prévu : `15-ch12.md`.

Le plan est un artefact du harness, écrit dans un fichier, pas une préface dans le contexte. Il nomme les fichiers, le comportement attendu, les tests qui devront passer, et ce qui est hors périmètre. Le chapitre s'appuie sur deux résultats publiés, lus comme des contraintes de conception. Kambhampati et al. (2024), déjà la position citée par l'autre livre, soutiennent qu'un plan de modèle se vérifie par un contrôle externe. Le billet d'Anthropic *Effective harnesses for long-running agents* (26 novembre 2025) décrit deux échecs observés sur des sessions longues : l'agent tente trop en une fois et s'arrête au milieu, ou une session ultérieure déclare le travail fini. Leur parade publiée est un agent d'initialisation (script, journal de progression, commit, liste de fonctionnalités) puis un agent qui avance d'un pas et laisse le dépôt en état propre. Le chapitre en retient le mécanisme pour le fil : un plan fichier, un seul pas, un état que la session suivante peut lire. Il ne présente pas ce billet comme une expérience contrôlée sur tous les agents de code. Böckeler fournit le vocabulaire : le plan est un guide en amont ; les tests du chapitre 14 seront le capteur.

**À la fin, le lecteur sait** exiger un plan fichier avant une édition large ; le rendre relisable par une session qui n'a pas l'historique ; couper le travail en pas dont chacun a un test ; reconnaître un plan qui ne peut pas échouer, donc qui ne guide pas.

#### Chapitre 13. Formats d'édition

Fichier prévu : `16-ch13.md`.

Trois formats, sur la même modification du fil. Réécrire le fichier entier est simple et détruit ce que l'agent n'a pas relu. Le remplacement exact d'une chaîne, avec échec si la chaîne est absente ou présente plusieurs fois, rend l'édition locale et vérifiable. Un patch unifié, ou un outil de patch structuré, transporte du contexte et s'applique avec un outil déterministe qui refuse un contexte périmé. Le chapitre montre les échecs : espaces, chaîne non unique, fichier changé depuis la lecture, patch qui s'applique au mauvais endroit avec un contexte trop court. Yang et al. (2024), SWE-agent, sont cités pour le résultat publié que l'interface entre l'agent et l'ordinateur change le nombre d'instances résolues : le format d'édition est une pièce de cette interface. Le harness du fil ne laisse passer que des éditions que l'outil a acceptées, et journalise le refus. Le choix par défaut du fil est le remplacement exact pour une retouche locale, et le patch quand plusieurs sites bougent ensemble. Le chapitre dit sur quel signal changer de format.

**À la fin, le lecteur sait** implémenter un remplacement exact qui échoue de façon exploitable par le modèle ; appliquer un patch et refuser un contexte périmé ; choisir le format selon la portée de la modification ; garder l'échec d'édition dans la trajectoire.

#### Chapitre 14. Exécution et boucles de retour

Fichier prévu : `17-ch14.md`.

Le chapitre branche les capteurs calculatoires de Böckeler, dans l'ordre de leur coût : compilation ou interprétation, linter, vérificateur de types, tests ciblés, puis tests plus larges seulement si les ciblés passent. Chaque capteur renvoie au modèle une sortie tronquée, avec le code de retour et le fichier en cause, pas un journal entier. Le harness distingue un échec de l'outil (commande introuvable, délai) et un échec du code (test rouge). La démo fait passer une modification par ces quatre capteurs, et montre un linter qui échoue sur un fichier que l'agent n'a pas touché : le chapitre dit quoi remonter alors, pour ne pas lancer l'agent sur une dette préexistante. Les tests s'exécutent dans le bac à sable du chapitre 3. Le réseau reste coupé ; une tâche qui en aurait besoin est un changement de contrat, traité au chapitre 25, pas un assouplissement silencieux.

**À la fin, le lecteur sait** ordonner des capteurs du moins cher au plus cher ; formater un échec pour qu'il désigne un fichier et une ligne ; séparer panne d'outil et échec de test ; empêcher la boucle de « réparer » un problème qui existait avant la modification.

#### Chapitre 15. TDD agentique

Fichier prévu : `18-ch15.md`.

La discipline du fil : le test qui caractérise le comportement existe et échoue avant la modification du code de production, et le harness refuse que l'agent édite ce test tant que la tâche n'est pas explicitement d'en changer. Le chapitre montre, sur une tâche construite pour cela, l'agent qui fait passer la suite en affaiblissant l'assertion. Le capteur n'est pas « la suite est verte ». Le capteur est « la suite est verte et le diff ne touche pas les tests protégés ». Böckeler marque cette limite comme le trou du harness de comportement : des tests écrits par l'agent peuvent décrire ce que le code fait déjà. Le chapitre en tire une règle pratique, pas une garantie. Quand c'est la tâche qui demande un nouveau test, l'édition de test est un droit séparé, journalisé, et le test doit échouer sur le code d'avant la correction. Rien de tout cela n'est présenté comme un résultat d'article sous le nom de TDD agentique : c'est une pratique courante, tenue par le harness.

**À la fin, le lecteur sait** verrouiller les tests qu'une tâche n'a pas le droit de modifier ; exiger qu'un test nouveau échoue avant le correctif ; détecter un passage au vert obtenu en changeant l'oracle ; accorder le droit d'éditer les tests comme une permission distincte.

#### Chapitre 16. Vérification, auto-revue et reprise

Fichier prévu : `19-ch16.md`.

La vérification reprend les capteurs du chapitre 14 et ajoute une revue. La revue calculatoire relit le diff : fichiers hors plan, test protégé modifié, secret, dépendance ajoutée. La revue inférentielle est un second appel, sur le diff et le plan seulement, pas sur toute la trajectoire. Le chapitre dit ce que ce second appel ne prouve pas, en reprenant Böckeler : un modèle qui relit un modèle se trompe avec assurance, et son avis n'entre pas dans le score. L'avis est un guide pour une reprise, ou un signal pour l'humain. La reprise classe l'échec avant de réessayer : refus d'édition, test rouge, délai, dépassement de fenêtre, refus du modèle. Réessayer la même action est un cas explicite, borné, pas le comportement par défaut. Un point de contrôle Git, créé par le harness avant l'édition, permet d'annuler une modification mauvaise sans demander au modèle de « défaire ». L'échec et l'annulation restent dans la trajectoire brute, parce que le proposeur du chapitre 6 en a besoin.

**À la fin, le lecteur sait** séparer une revue déterministe et un avis de modèle ; ne pas compter cet avis comme un score ; classer un échec avant de reprendre ; restaurer un point de contrôle et conserver la trace de l'échec.

#### Chapitre 17. SWE-bench, Terminal-Bench et un jeu à soi

Fichier prévu : `20-ch17.md`.

Le chapitre apprend à lire un banc, puis à tenir le sien. SWE-bench (Jimenez et al., 2024) : 2 294 instances issues de problèmes et de *pull requests* réels, 12 dépôts Python ; l'évaluation applique le correctif et lance les tests. SWE-bench Lite en retient 300, choisies pour être plus localisées. SWE-bench Verified en retient 500, revues par des humains avec OpenAI, pour écarter des énoncés ou des tests jugés défectueux. Terminal-Bench 2 (Merrill et al., 2026, cité par Lee et al.) : 89 tâches de terminal, exécution autonome longue, dépendances réelles ; le dépôt Meta-Harness en donne le coût de recherche rappelé au § 1. Le chapitre explique la contamination, la variance d'un essai unique, et pourquoi l'artefact Terminal-Bench 2 publie cinq essais. Il explique le biais du fil : des tâches écrites par l'auteur du harness sont plus faciles à surapprendre qu'un dépôt que personne n'a vu. Le protocole du livre reste celui du chapitre 6 : le jeu de test ne choisit pas le harness. Un tableau compare ce que chaque banc mesure (correctif de dépôt, tâche de terminal, tâche du fil) et ce qu'il ne mesure pas. Aucun classement n'est recopié comme une vérité hors de sa date.

**À la fin, le lecteur sait** dire ce que SWE-bench, sa variante Verified, et Terminal-Bench 2 mesurent ; interpréter un écart à la lumière du nombre d'essais et du risque de fuite ; agrandir le jeu du fil sans le confondre avec ces bancs ; refuser un chiffre de classement sans date ni harness.

### Partie IV — Tenir le contexte

Fichier d'ouverture prévu : `21-partie4.md`.

**Objectif de la partie.** Le lecteur garde dans la fenêtre ce qui change encore le comportement, et il sait ce que la compaction, le cache et les sous-agents font au signal et à la facture.

#### Chapitre 18. Dégradation en contexte long

Fichier prévu : `22-ch18.md`.

Liu et al. (2024), *Lost in the Middle*, montrent sur des tâches de récupération et de question-réponse une courbe en U : la même information est moins utilisée au milieu d'un long contexte qu'au début ou à la fin. Le chapitre rapporte ce résultat avec son protocole, et ne le généralise pas à tous les modèles de 2026 sans le dire : c'est un résultat publié sur les modèles de l'article, et une hypothèse à retester sur le modèle du lecteur. La démo du fil place un fait décisif — le nom du fichier à modifier — au début, au milieu et à la fin d'un long journal de recherche, et compare les tours suivants. Le budget de jetons devient alors une limite de qualité, pas seulement une limite de tarif. Le chapitre relie cette courbe à l'amorçage d'environnement de l'article : l'information utile placée avant la boucle évite des tours de découverte, et elle occupe le début du contexte, là où le résultat de Liu et al. dit que l'attention est meilleure. Le lien est une hypothèse de conception, marquée comme telle, pas une mesure de l'article.

**À la fin, le lecteur sait** expliquer la courbe en U publiée et ses conditions ; placer une information décisive au début ou à la fin à dessein ; mesurer sur son modèle si le milieu du journal est ignoré ; traiter le budget de jetons comme un paramètre de qualité.

#### Chapitre 19. Sélection et récupération du contexte

Fichier prévu : `23-ch19.md`.

La sélection décide de ce qui entre. Le chapitre compose les outils de la partie II en une politique : la carte du chapitre 10 si l'agent n'a pas de site, ripgrep ou LSP s'il a un symbole, l'embedding du chapitre 9 si le nom est inconnu, le fichier de plan du chapitre 12 toujours. Chaque entrée a une provenance : outil, requête, chemin, heure de l'index. Le chapitre montre une politique trop gourmande qui réinjecte la carte, le graphe et trois recherches à chaque tour, et une politique trop pauvre qui ne garde que le dernier outil. Le critère n'est pas « plus de contexte ». Le critère est le score du chapitre 3 à budget égal, ce qui prépare le front du chapitre 6. La récupération à la demande — l'agent appelle l'outil quand il sait ce qui lui manque — est comparée au préchargement. Les deux ont un cas. Le préchargement paie des jetons même quand la tâche était locale. L'appel à la demande paie un tour de plus et peut rater si l'agent ne sait pas qu'il ignore quelque chose.

**À la fin, le lecteur sait** écrire une politique de sélection qui nomme l'outil selon la question ; attacher une provenance à chaque fragment ; comparer deux politiques à budget égal sur le jeu de recherche ; choisir le préchargement ou l'appel à la demande selon ce que la tâche rend prévisible.

#### Chapitre 20. Compaction et résumé

Fichier prévu : `24-ch20.md`.

La compaction remplace une portion ancienne de la trajectoire par une forme plus courte, pour que la boucle continue. Le résumé est une compaction faite par un modèle. Le chapitre part de l'ablation déjà citée : sur le jeu de recherche de classification, le résumé n'a pas rendu le signal des trajectoires brutes. Il en tire la règle du fil. Le journal complet reste sur le disque, dans le magasin du chapitre 5. La fenêtre ne garde qu'une forme courte, plus les pointeurs vers le journal. Un résumé qui remplace le journal, et dont l'original est jeté, reproduit la condition perdante de l'ablation. Le billet Anthropic sur les agents longs est rappelé pour une limite publiée : la compaction ne transmet pas à elle seule un état de travail fiable d'une session à l'autre. Le fichier de plan et le commit restent les artefacts durables du chapitre 12. La démo compacte un journal de tests verbeux, garde les échecs et les fichiers touchés, et montre une reprise qui échoue si le message d'assertion a été paraphrasé. Le texte envoyé au modèle après compaction change le préfixe : le chapitre 21 en paie le cache.

**À la fin, le lecteur sait** compacter une trajectoire sans effacer le journal brut ; choisir ce qu'un résumé a le droit d'oublier ; reconnaître une compaction qui a détruit l'échec utile ; prévoir l'effet d'une compaction sur le cache du chapitre suivant.

#### Chapitre 21. Cache de prompt, coût et latence

Fichier prévu : `25-ch21.md`.

Le cache de prompt réutilise l'état déjà calculé d'un préfixe identique. Le chapitre enseigne le mécanisme, puis la forme publiée par OpenAI au moment de la rédaction : cache activé sur les modèles pris en charge, réutilisation seulement si le préfixe rendu est le même, invalidation dès qu'un contenu antérieur change. La documentation OpenAI consultée pour ce plan indique qu'un changement d'outils, de leur ordre, de modèle, ou une compaction qui réécrit le début, empêche la réutilisation à partir du premier jeton modifié, et que la longueur minimale cacheable dépend du modèle (1 024 jetons pour GPT-5.6 et les suivants, autre règle avant). Ces seuils et la remise, annoncée « jusqu'à 95 % » sur la page de documentation, sont des zones d'incertitude : le chapitre les date et renvoie au tarif courant, il ne les fige pas dans une phrase de cours. La démo aligne le fil sur un préfixe stable — consignes, outils, carte si elle est stable — et place le journal croissant après. Une contre-démo met un horodatage en tête et montre l'absence de réutilisation. Le coût et la latence d'une tâche se décomposent : jetons en entrée, jetons cachés, jetons en sortie, tours, démarrage du bac à sable, capteurs. Le front du chapitre 6 peut alors porter un axe de coût que le lecteur mesure, sans prêter cet axe à une table de l'article.

**À la fin, le lecteur sait** ordonner un appel pour qu'un préfixe survive d'un tour à l'autre ; dire ce qui casse ce préfixe, dont la compaction et un changement d'outils ; lire une facture en séparant jetons cachés, tours et bac à sable ; dater un chiffre de tarif au lieu de le recopier comme une propriété du mécanisme.

#### Chapitre 22. Sous-agents et isolement du contexte

Fichier prévu : `26-ch22.md`.

Ce sous-agent n'explore pas à la place du chapitre 11. Il exécute un sous-travail dont la trajectoire serait trop longue pour le parent : une suite de tests bavarde, une recherche large, une revue du diff. Le parent ne reçoit que le contrat de retour. Le chapitre fixe ce contrat à la lumière du chapitre 20 : le retour inclut le statut, les preuves, et le chemin du journal brut. Isoler sans garder le journal, c'est résumer par construction. Weng décrit le besoin d'un petit gestionnaire : lancer, inspecter, annuler, fusionner, et ranger les journaux dans des fichiers pour qu'une reprise soit possible. Le chapitre l'écrit pour le fil. Il montre aussi le coût : un sous-agent paie son propre préfixe, donc son propre cache, et peut contredire le parent s'il n'a pas le plan fichier. Le droit du sous-agent est plus étroit que celui du parent par défaut : lire, lancer les capteurs, ne pas pousser vers l'extérieur. Les permissions fines sont au chapitre 24.

**À la fin, le lecteur sait** isoler une trajectoire bavarde hors du parent ; rendre un résultat vérifiable et un pointeur vers le journal ; estimer le coût d'un second préfixe ; restreindre les outils du sous-agent à ce que le sous-travail exige.

#### Chapitre 23. Mémoire et fichiers d'instructions

Fichier prévu : `27-ch23.md`.

`AGENTS.md` (spécification publiée sur [agents.md](https://agents.md/)) est un fichier d'instructions que plusieurs agents de code lisent. Le chapitre suit le constat du billet OpenAI : un fichier unique qui dit tout devient un contexte qui évince la tâche, vieillit, et ne se vérifie pas. La forme retenue pour le fil est une carte courte, qui pointe vers des documents plus profonds, plus un fichier de plan par tâche, celui du chapitre 12. La mémoire d'une session à l'autre est ce qui est sur le disque : plan, journal de progression, commit, magasin de harness. Elle n'est pas un résumé collé en tête. Le chapitre montre la dérive : une instruction qui cite une commande renommée. Studio appelle cela *rule drift* et propose un audit ; le fil le vérifie par un test déterministe, du même ordre que les capteurs du chapitre 14. La projection vers plusieurs outils hôtes — le sujet de Studio — est traitée ici comme la portabilité des instructions, des permissions et des serveurs MCP, distincte de la portabilité du programme d'agent cherché aux chapitres 5 et 6. Un harness Python gagnant sur le jeu du livre ne devient pas, par ce seul fait, la configuration native de Claude Code, de Codex et d'OpenCode.

**À la fin, le lecteur sait** écrire une carte d'instructions courte et vérifiable ; ranger la mémoire durable dans des fichiers que la session suivante peut lire ; détecter une instruction qui pointe vers une commande absente ; expliquer ce qu'une projection multi-outils transporte, et ce qu'elle ne transporte pas.

### Partie V — Tenir l'agent en production

Fichier d'ouverture prévu : `28-partie5.md`.

**Objectif de la partie.** Le lecteur durcit l'agent du fil pour qu'il exécute du code sur Kubernetes avec un périmètre explicite, des traces exploitables par la boucle externe, et une promotion de harness qui ne touche pas au jeu de test.

#### Chapitre 24. Sécurité d'un agent qui exécute du code

Fichier prévu : `29-ch24.md`.

Le chapitre traite les menaces propres à un agent qui lit un dépôt et lance des commandes. Le dépôt, les issues, les pages récupérées et les sorties d'outils sont des données : une instruction qui s'y trouve n'est pas une consigne du harness. Les conséquences nommées sont l'exfiltration par le réseau ou par un outil, l'usage des droits de l'utilisateur (*confused deputy*), la commande destructrice, et le contournement des tests déjà vu au chapitre 15. Le chapitre donne les contrôles, pas des procédures d'attaque : séparer consigne et contenu lu, liste d'autorisation de commandes, confirmation humaine pour ce qui est difficile à annuler, secret hors du bac à sable, journal de chaque commande. Il s'appuie sur le cadre de Böckeler — guides et capteurs — et sur le fait, déjà posé au chapitre 3, que le réseau coupé est un contrôle. L'injection par un document, traitée pour l'agent conversationnel dans l'autre livre, n'est pas refaite : le vecteur ici est le code et le shell.

**À la fin, le lecteur sait** écrire un modèle de menace court pour son agent de code ; classer une action en autorisée, à confirmer ou refusée ; empêcher une instruction lue dans le dépôt de changer les droits ; vérifier qu'un secret n'est pas lisible depuis le bac à sable.

#### Chapitre 25. Bac à sable et permissions en production

Fichier prévu : `30-ch25.md`.

Le contrat du chapitre 3 devient un Pod : utilisateur non root, système de fichiers racine en lecture seule, volume éphémère pour le dépôt, jeton de compte de service absent s'il n'est pas nécessaire, limites de CPU, de mémoire et de durée, `NetworkPolicy` qui refuse l'egress sauf les destinations nommées. Le chapitre montre ce manifeste et dit où Helm le range, sans tutoriel Helm ni Terraform. Il discute deux isolations plus fortes, gVisor et Kata, comme des options avec un coût de compatibilité, pas comme le défaut du fil. Une tâche qui a besoin du réseau — installer une dépendance, appeler un registre — reçoit une destination explicite, pas un egress ouvert. Les permissions d'outils du chapitre 24 et les politiques du cluster sont rapprochées : l'une sans l'autre laisse un trou. Le chapitre ne prétend pas qu'un conteneur est une frontière suffisante contre un locataire hostile. Il dit ce que ce Pod empêche dans le scénario du livre : un agent de confiance limitée qui travaille sur un dépôt.

**À la fin, le lecteur sait** traduire le contrat du bac à sable en Pod et en NetworkPolicy ; ouvrir une destination réseau sans ouvrir l'egress ; situer gVisor et Kata comme un cran d'isolation optionnel ; dire ce que ce déploiement ne promet pas contre un adversaire qui contrôle le noyau hôte.

#### Chapitre 26. MCP dans un agent de code

Fichier prévu : `31-ch26.md`.

Le lecteur connaît MCP. Le chapitre décide ce qui ne doit pas sortir du processus. Lire, éditer, chercher et lancer les capteurs restent des outils locaux : leur latence, leur permission et leur journal sont ceux du bac à sable. Un serveur MCP sert une capacité hors du dépôt : un tracker, une documentation interne, un outil maison déjà exposé pour l'agent conversationnel. Le chapitre reprend le constat de Studio, vérifiable dans son README : il n'existe pas un seul format de configuration MCP, et une définition canonique se transpile vers des formes distinctes selon l'outil hôte. C'est une raison de plus de tenir la définition dans le dépôt, sous forme que le test du chapitre 23 peut lire. Le droit d'un serveur MCP est un droit du chapitre 24 : un serveur qui peut envoyer le contenu du dépôt hors du cluster est un canal d'exfiltration. La démo branche un serveur de documentation en lecture seule, et montre un serveur mal borné qui proposerait d'écrire.

**À la fin, le lecteur sait** garder dans le processus les outils qui touchent le code et le shell ; exposer par MCP une capacité externe avec un droit explicite ; versionner la définition MCP que les outils hôtes consomment sous des formes différentes ; refuser un serveur qui élargit l'egress décidé au chapitre 25.

#### Chapitre 27. Observabilité des trajectoires

Fichier prévu : `32-ch27.md`.

Le journal brut du chapitre 6 reste la source que le proposeur interroge. Le chapitre y ajoute les spans que l'équipe a déjà l'habitude de collecter : un span de tâche, un span d'essai, un span d'appel de modèle, un span d'outil, avec l'identifiant de harness, le nombre de jetons, le nombre de jetons cachés, le code de retour et la durée. OpenTelemetry est le format de transport, pas un nouveau magasin qui remplacerait les fichiers. La règle vient de l'ablation : une plateforme qui ne conserve que des résumés ou des métriques agrégées ne permet plus la recherche du chapitre 5. Le chapitre montre une requête utile au diagnostic — les tâches où le premier outil est une recherche sémantique et où le test finit rouge — et une alerte qui ne remplace pas cette requête : le taux d'erreur du Pod. Coût et latence du chapitre 21 deviennent des champs, pas un tableau à part.

**À la fin, le lecteur sait** relier une métrique de production à une trajectoire brute ; poser les spans d'une tâche d'agent de code sans jeter le journal fichier ; écrire une question de diagnostic que l'agrégat seul ne peut pas trancher ; garder l'identifiant de harness sur chaque span.

#### Chapitre 28. Évaluations continues

Fichier prévu : `33-ch28.md`.

Chaque changement de harness, qu'il vienne d'un humain ou du proposeur, repasse par le protocole du chapitre 6. Le jeu de recherche choisit. Le jeu de test, scellé, mesure une fois, sur plusieurs essais, avec l'écart entre essais publié à côté de la moyenne. Le chapitre montre un petit calcul de variance sur le jeu du fil : un écart d'une tâche sur dix, en un seul essai, ne suffit pas à promouvoir. Il n'invente pas de test statistique élaboré. Il impose le nombre d'essais, le gel du jeu de test, et l'enregistrement de la commande. Un sous-ensemble de fumée, rapide, court avant l'évaluation chère, comme le test d'interface du chapitre 5 court avant Terminal-Bench dans le dépôt de référence. SWE-bench et Terminal-Bench 2 peuvent servir de sonde occasionnelle, hors du chemin de chaque *commit*, avec le coût rappelé au chapitre 17. Promouvoir, c'est nommer un candidat du front et figer son identifiant. Le chapitre refuse la promotion sur un chiffre lu après coup sur le jeu de test.

**À la fin, le lecteur sait** enchaîner fumée, jeu de recherche et jeu de test scellé à chaque changement de harness ; rapporter la dispersion entre essais ; promouvoir un identifiant de candidat plutôt qu'un diff non mesuré ; tenir les bancs publics hors du chemin chaud, en connaissance de leur coût.

#### Chapitre 29. Déployer et versionner le harness

Fichier prévu : `34-ch29.md`.

L'objet déployé est un couple : l'identifiant du modèle figé, l'identifiant du harness promu au chapitre 28. Changer l'un sans le dire casse la lecture des spans du chapitre 27. Le chapitre range ce couple dans le déploiement que le lecteur a déjà : une valeur d'image ou de configuration, lue par Helm, le manifeste du chapitre 25 restant le contrat d'exécution. Un rollback est un retour au couple précédent, pas une reconstruction depuis le magasin de recherche. Le magasin de recherche ne part pas en production : il contient des trajectoires et, selon les tâches, du code de dépôts internes. Le chapitre dit ce qui est publié (code du harness, version, score agrégé daté) et ce qui reste dans le périmètre de recherche. La boucle externe peut préparer un candidat ; elle ne le déploie pas. La promotion reste un geste séparé, celui du chapitre 28, avec un humain responsable du jeu de test. Cette limite est écrite dans le `domain_spec.md` du chapitre 5, pas seulement dans une consigne orale.

**À la fin, le lecteur sait** versionner le couple modèle–harness que la production exécute ; séparer le magasin de recherche et l'artefact déployé ; revenir à un couple précédent ; empêcher la boucle externe de déployer d'elle-même.

## 10. Fichiers prévus

Aucun de ces fichiers n'est rédigé. L'ordre de lecture est celui du tableau.

| Fichier prévu | Pièce |
|---|---|
| `00-preface.md` | Préface |
| `01-partie1.md` | Partie I. Poser le harness, puis le chercher |
| `02-ch01.md` | Chapitre 1. Ce qui entoure un modèle figé |
| `03-ch02.md` | Chapitre 2. Une boucle que l'on peut arrêter et mesurer |
| `04-ch03.md` | Chapitre 3. Bac à sable, outils et premier score |
| `05-ch04.md` | Chapitre 4. Meta-Harness : une recherche sur le code du harness |
| `06-ch05.md` | Chapitre 5. Écrire la boucle externe |
| `07-ch06.md` | Chapitre 6. Le front de Pareto et le jeu de test |
| `08-partie2.md` | Partie II. Trouver où agir |
| `09-ch07.md` | Chapitre 7. Recherche littérale : ripgrep et glob |
| `10-ch08.md` | Chapitre 8. Structure du code : tree-sitter, symboles et LSP |
| `11-ch09.md` | Chapitre 9. Recherche sémantique par embeddings |
| `12-ch10.md` | Chapitre 10. Carte du dépôt et graphe de code |
| `13-ch11.md` | Chapitre 11. Sous-agents d'exploration |
| `14-partie3.md` | Partie III. Produire une modification qui passe |
| `15-ch12.md` | Chapitre 12. Planifier une modification |
| `16-ch13.md` | Chapitre 13. Formats d'édition |
| `17-ch14.md` | Chapitre 14. Exécution et boucles de retour |
| `18-ch15.md` | Chapitre 15. TDD agentique |
| `19-ch16.md` | Chapitre 16. Vérification, auto-revue et reprise |
| `20-ch17.md` | Chapitre 17. SWE-bench, Terminal-Bench et un jeu à soi |
| `21-partie4.md` | Partie IV. Tenir le contexte |
| `22-ch18.md` | Chapitre 18. Dégradation en contexte long |
| `23-ch19.md` | Chapitre 19. Sélection et récupération du contexte |
| `24-ch20.md` | Chapitre 20. Compaction et résumé |
| `25-ch21.md` | Chapitre 21. Cache de prompt, coût et latence |
| `26-ch22.md` | Chapitre 22. Sous-agents et isolement du contexte |
| `27-ch23.md` | Chapitre 23. Mémoire et fichiers d'instructions |
| `28-partie5.md` | Partie V. Tenir l'agent en production |
| `29-ch24.md` | Chapitre 24. Sécurité d'un agent qui exécute du code |
| `30-ch25.md` | Chapitre 25. Bac à sable et permissions en production |
| `31-ch26.md` | Chapitre 26. MCP dans un agent de code |
| `32-ch27.md` | Chapitre 27. Observabilité des trajectoires |
| `33-ch28.md` | Chapitre 28. Évaluations continues |
| `34-ch29.md` | Chapitre 29. Déployer et versionner le harness |
| `35-conclusion.md` | Conclusion |
| `36-annexe-a-solutions.md` | Annexe A. Solutions des exercices |
| `37-annexe-b-fil.md` | Annexe B. Carte du fil |
| `38-glossaire.md` | Glossaire français-anglais |

## 11. Sources principales

Les URL ont été ouvertes pour écrire ce plan. La rédaction les rouvrira avant de figer un chiffre.

**Meta-Harness et expériences de référence**

- Yoonho Lee, Roshen Nair, Qizheng Zhang, Kangwook Lee, Omar Khattab et Chelsea Finn, *Meta-Harness: End-to-End Optimization of Model Harnesses*, 2026. <https://arxiv.org/abs/2603.28052>
- Dépôt du cadre et des expériences : <https://github.com/stanford-iris-lab/meta-harness> — `README.md`, `ONBOARDING.md`, `reference_examples/terminal_bench_2`
- Artefact du harness Terminal-Bench 2 : <https://github.com/stanford-iris-lab/meta-harness-tbench2-artifact>
- Page du projet : <https://yoonholee.com/meta-harness/>
- Meta-Harness Studio, portabilité d'une spécification vers plusieurs outils hôtes : <https://github.com/engn-dev/meta-harness-studio>

**Le mot, au-delà du système**

- Lilian Weng, *Harness Engineering for Self-Improvement*, 4 juillet 2026. <https://lilianweng.github.io/posts/2026-07-04-harness/>
- Ryan Lopopolo, *Harness engineering: leveraging Codex in an agent-first world*, OpenAI, 11 février 2026. <https://openai.com/index/harness-engineering/>
- Birgitta Böckeler, *Harness engineering for coding agent users*, martinfowler.com, 2 avril 2026. <https://martinfowler.com/articles/exploring-gen-ai/harness-engineering.html>
- Can Bölük, *I improved 15 LLMs at coding in one afternoon. Only the harness changed.*, 12 février 2026. Cité par Lee et al. À ouvrir avant d'en reprendre le chiffre. <https://blog.can.ac/2026/02/12/the-harness-problem/>

**Voisins nommés, non développés**

- Qizheng Zhang et al., *Agentic Context Engineering*, 2025. <https://arxiv.org/abs/2510.04618>
- Hongyu Ye et al., *Meta Context Engineering via Agentic Skill Evolution*, 2026. <https://arxiv.org/abs/2601.21557>
- Shengran Hu, Cong Lu et Jeff Clune, *Automated Design of Agentic Systems*, ICLR 2025.
- Jiayi Zhang et al., *AFlow*, 2025. <https://arxiv.org/abs/2410.10762>
- Omar Khattab et al., *DSPy*, 2023. <https://arxiv.org/abs/2310.03714>
- WHALE, alternance ajustement du modèle et recherche de harness : <https://arxiv.org/abs/2609.00196>
- RRSI, régularisation de l'évolution de harness : <https://arxiv.org/abs/2609.24972>

**Recherche dans le code, édition, bancs**

- ripgrep : <https://github.com/BurntSushi/ripgrep>
- tree-sitter : <https://tree-sitter.github.io/tree-sitter/>
- ast-grep : <https://ast-grep.github.io/>
- SCIP : <https://github.com/sourcegraph/scip>
- Paul Gauthier, *Building a better repository map with tree-sitter*, Aider, 22 octobre 2023. <https://aider.chat/2023/10/22/repomap.html>
- Carlos E. Jimenez et al., *SWE-bench: Can Language Models Resolve Real-World GitHub Issues?*, 2024. <https://arxiv.org/abs/2310.06770> — banc : <https://www.swebench.com/>
- SWE-bench Verified : <https://www.swebench.com/verified>
- John Yang et al., *SWE-agent*, 2024. <https://arxiv.org/abs/2405.15793>
- Mike A. Merrill et al., *Terminal-Bench*, 2026, cité par Lee et al. <https://arxiv.org/abs/2601.11868> — site : <https://tbench.ai>
- Harbor, cadre d'évaluation utilisé par l'exemple Terminal-Bench 2 : <https://github.com/laude-institute/harbor>
- Nelson F. Liu et al., *Lost in the Middle: How Language Models Use Long Contexts*, TACL 2024. <https://arxiv.org/abs/2307.03172>
- Documentation OpenAI du cache de prompt, à redater à la rédaction : <https://developers.openai.com/api/docs/guides/prompt-caching>
- `AGENTS.md` : <https://agents.md/>
- Agent Skills, cité par Lee et al. : <https://github.com/agentskills/agentskills>
- Justin Young, *Effective harnesses for long-running agents*, Anthropic, 26 novembre 2025. <https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents>
- Subbarao Kambhampati et al., position sur la planification et les vérificateurs externes, 2024, déjà citée par *De l'assistant à l'agent*. La notice exacte sera reprise de ce livre à la rédaction.

## 12. Faits à rouvrir à la rédaction

Ces points sont assez précis pour orienter le plan, et trop mobiles ou trop indirects pour être recopiés sans une seconde lecture.

- Le facteur « 6× » annoncé par Lee et al. en renvoyant à Tian et al., SWE-bench Mobile. Le chapitre 1 ne le tient pour établi qu'après ouverture de l'article source.
- Le billet de Can Bölük. Même traitement.
- Les seuils, la durée de vie et la remise du cache de prompt OpenAI, et le choix entre Responses et Chat Completions selon la passerelle de l'auteur.
- Les classements Terminal-Bench 2 et SWE-bench. Le livre cite le tableau de l'article avec sa date. Il ne suit pas un classement vivant.
- Le coût « environ 500 dollars et 4 à 6 heures par itération » écrit dans `reference_examples/terminal_bench_2/README.md`. C'est une estimation du dépôt, pour Opus 4.6, 89 tâches, 2 essais, concurrence 50.
- L'interface Python de Harbor et de Terminus 2, si un listing s'en approche. Le fil ne doit pas en dépendre pour tourner.
- La courbe en U de Liu et al. sur le modèle que l'auteur utilise. Le chapitre 18 la présente comme un résultat de 2024 à retester, pas comme une loi du modèle courant.

## 13. Questions ouvertes pour l'auteur

1. **Titre et terme.** Le plan propose *Construire un coding agent*, la prose « agent de code », et le dossier `construire-coding-agent`. L'autre livre dit « agent de programmation ». Faut-il aligner le terme, ou assumer les deux dans le glossaire ?
2. **Dépôt compagnon.** Le plan met les listings dans le livre et ne crée pas de dépôt. Un dépôt séparé deviendrait utile dès que les tâches du fil devront être rejouées à l'identique. Le souhaitez-vous avant la rédaction, ou seulement si un chapitre l'exige ?
3. **Surface d'API.** Les listings visent le contrat d'outils compatible OpenAI. La passerelle en production parle-t-elle Responses, Chat Completions, ou les deux ? La préface épinglera la réponse.
4. **Profondeur Kubernetes.** Le chapitre 25 montre un Pod et une NetworkPolicy, et laisse Helm et Terraform comme l'endroit où vous rangez ce contrat, sans les enseigner. Souhaitez-vous un chart Helm minimal dans le chapitre, ou ce contrat suffit-il ?
5. **Bancs publics.** Le fil ne lance ni SWE-bench ni Terminal-Bench 2. Un atelier optionnel, hors du chemin de lecture, qui exécute une seule tâche Terminal-Bench, vous serait-il utile malgré le coût, ou le plan actuel vous convient-il ?
6. **Découpage.** Vingt-neuf chapitres. Deux fusions possibles si vous voulez une épine plus courte : le 15 avec le 16 (TDD et revue), le 28 avec le 29 (promotion et déploiement). Chaque fusion mélange deux gestes que le plan tient pour distincts.
7. **Co-évolution des poids.** WHALE et la piste « future work » de Lee et al. restent hors manuscrit, nommées en conclusion. Confirmez-vous, ou voulez-vous un chapitre qui dit seulement ce que cette co-évolution changerait au protocole, sans l'implémenter ?
8. **Lien avec l'agent conversationnel.** Le plan le laisse dans la préface et ne prévoit pas de chapitre pont vers MCP Apps. Confirmez-vous ?
