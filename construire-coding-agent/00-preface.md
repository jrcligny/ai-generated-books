# Préface

Ce livre apprend à construire un *agent de code* (*coding agent*), puis à faire évoluer le programme qui l'entoure pendant que le modèle reste le même. Le score que vous publiez mesure ce couple. Changer de modèle sans dire ce qui l'entoure, ou changer l'entourage sans le mesurer, produit un chiffre que vous ne pouvez pas relire.

La partie I pose cet entourage, que le livre appelle un *harness*, et la boucle externe qui le cherche. La partie II lui donne de quoi trouver l'endroit où agir. La partie III rend la modification vérifiable. Les parties IV et V, encore au plan, apprennent à tenir le contexte et à laisser l'agent exécuter du code en production. Aucune ne suppose un produit fictif. Le fil est un programme Python repris de chapitre en chapitre.

## À qui s'adresse ce livre

Vous êtes ingénieur logiciel. Vous avez déjà en production une boucle d'agent, des outils, une passerelle de modèles, et un agent de code enfermé dans un bac à sable sur Kubernetes. Vous écrivez du Python, vous lisez un manifeste court, vous savez ce qu'est un appel d'outil.

Le livre ne reprend pas l'introduction aux modèles de langage, ni le cours sur MCP, ni un tutoriel Helm. *De l'assistant à l'agent* a nommé le harness pour un assistant conversationnel, et son chapitre 17 se sert d'un agent de code pour écrire ce harness. Ici, l'agent de code est l'objet. Le livre se lit seul. Aucun chapitre ne demande d'avoir lu l'autre.

Il vous faut lire un programme Python et suivre un appel HTTP décrit par un schéma. La partie I reste dans la bibliothèque standard. La partie II appelle en plus les outils nommés plus bas. Les listings n'importent pas le SDK OpenAI. Ils passent par un faux client, pour que la boucle soit rejouable sans clé. Remplacer ce faux client par un client réel demande une clé d'API : la préface et les chapitres le signalent, et aucun exemple ne le fait.

## Organisation

Cinq parties, vingt-neuf chapitres. L'ordre est celui du plan. Les parties I à III sont rédigées.

- La partie I, « Poser le harness, puis le chercher » (Chapitres 1 à 6), fixe le vocabulaire, écrit une boucle que l'on peut arrêter, enferme trois outils, lit la boucle externe publiée sous le nom Meta-Harness, l'écrit sur le fil, et choisit un candidat sans ouvrir le jeu de test.
- La partie II, « Trouver où agir » (Chapitres 7 à 11), compare la recherche littérale, la structure, les embeddings, la carte du dépôt et les sous-agents d'exploration.
- La partie III, « Produire une modification qui passe » (Chapitres 12 à 17), planifie, édite, branche les capteurs, protège les tests, reprend après un échec, et lit SWE-bench et Terminal-Bench.
- La partie IV, « Tenir le contexte » (Chapitres 18 à 23), mesure ce que la fenêtre cesse de voir, sélectionne, compacte, cache un préfixe, isole un sous-agent et range les instructions.
- La partie V, « Tenir l'agent en production » (Chapitres 24 à 29), traite les permissions, le Pod et la NetworkPolicy, MCP, les trajectoires, l'évaluation continue et la version déployée.

La lecture des parties rédigées est linéaire. L'annexe A donne les solutions des exercices des Chapitres 1 à 17. Le glossaire donne l'anglais des termes introduits en italique dans les parties I à III. Les questions de compréhension ne sont pas reprises en annexe : leur réponse est dans le chapitre.

## Exemples, code, conventions

Le fil n'a pas de nom de produit. Les tâches sont minimales : un contenu à retrouver, un fichier à lire, un remplacement à refuser, un score à ne pas mélanger avec un autre jeu. SWE-bench et Terminal-Bench 2 sont cités comme des bancs publiés. Aucun listing ne les lance.

Les listings de la partie I ont été exécutés avec Python 3.12.3 et la bibliothèque standard. Ceux de la partie II ajoutent ripgrep 14.1.0, Universal Ctags 5.9.0, tree-sitter 0.27.0, tree-sitter-python 0.25.0, ast-grep 0.51.3 et Pyright 1.1.414. Ceux de la partie III ajoutent pytest 9.2.0, Ruff 0.17.6 et mypy 2.4.1. Ils n'appellent pas de modèle. Quand une sortie suit un bloc, c'est la sortie obtenue. Les nombres affichés par Python utilisent un point. La prose utilise la virgule. `4.46` dans une sortie et 4,46 dans une phrase sont le même nombre.

Les appels de modèle suivent la forme de l'API Responses lue dans le guide d'appel de fonctions d'OpenAI au moment de cette rédaction : un outil dont le nom est au premier niveau, un élément `function_call`, un élément `function_call_output`. Le même guide documente aussi Chat Completions, et il indique que certains modèles récents n'acceptent les appels d'outils que sur Responses. Les listings restent sur Responses. Ils ne fixent pas un nom de modèle : le paramètre vaut `modele-fige`.

Trois degrés séparent ce que vous pouvez tenir d'un chiffre. *Établi* : un résultat dont le chapitre a ouvert la source, avec son jeu et sa métrique. *Pratique courante* : un geste d'ingénierie, sans expérience qui le tranche. *Zone d'incertitude* : un classement, un tarif, ou une estimation de dépôt. Un taux de passage Terminal-Bench est daté. Le mécanisme de la boucle, lui, se relit sans ce taux.

Les conventions typographiques, les encadrés Note, Tip et Warning, et les légendes sont celles de *STYLE.md*, à la racine de ce livre. Elles suivent le guide de style O'Reilly, avec les adaptations nécessaires au français.

## Comment ce livre a été écrit

Ce livre a été rédigé avec l'aide d'outils d'IA générative. Le plan, le choix des exemples et les relectures relèvent de son auteur. Les chiffres attribués à un article ou à un dépôt sont ceux de la source ouverte pour les écrire. Les sorties de code reproduites sous les listings sont celles obtenues en exécutant ces listings.
