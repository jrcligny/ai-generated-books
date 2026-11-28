# Construire un coding agent

Livre autonome, en français, pour un ingénieur qui exploite déjà des agents et veut construire un agent de code : une boucle, des outils, un bac à sable, une mesure, puis une boucle externe qui fait évoluer le *harness* pendant que le modèle reste figé. Les exemples suivent l'API Responses, avec un faux client, sans clé. Le fil technique est le même programme Python, repris de chapitre en chapitre, sans produit fictif.

Cinq parties, vingt-neuf chapitres. Les parties I à III sont rédigées. Le découpage de la suite, l'ordre retenu et les décisions de l'auteur sont dans le [plan](PLAN.md). Les conventions de style, tirées du guide O'Reilly et adaptées au français, sont dans [STYLE.md](STYLE.md). Ces deux fichiers sont des documents de travail : ils ne font pas partie du livre publié.

- [Préface](00-preface.md)

## Partie I. Poser le harness, puis le chercher

- [Ouverture de la partie I](01-partie1.md)
- [Chapitre 1. Ce qui entoure un modèle figé](02-ch01.md)
- [Chapitre 2. Une boucle que l'on peut arrêter et mesurer](03-ch02.md)
- [Chapitre 3. Bac à sable, outils et premier score](04-ch03.md)
- [Chapitre 4. Meta-Harness : une recherche sur le code du harness](05-ch04.md)
- [Chapitre 5. Écrire la boucle externe](06-ch05.md)
- [Chapitre 6. Le front de Pareto et le jeu de test](07-ch06.md)

## Partie II. Trouver où agir

- [Ouverture de la partie II](08-partie2.md)
- [Chapitre 7. Recherche littérale : ripgrep et glob](09-ch07.md)
- [Chapitre 8. Structure du code : tree-sitter, symboles et LSP](10-ch08.md)
- [Chapitre 9. Recherche sémantique par embeddings](11-ch09.md)
- [Chapitre 10. Carte du dépôt et graphe de code](12-ch10.md)
- [Chapitre 11. Sous-agents d'exploration](13-ch11.md)

## Partie III. Produire une modification qui passe

- [Ouverture de la partie III](14-partie3.md)
- [Chapitre 12. Planifier une modification](15-ch12.md)
- [Chapitre 13. Formats d'édition](16-ch13.md)
- [Chapitre 14. Exécution et boucles de retour](17-ch14.md)
- [Chapitre 15. TDD agentique](18-ch15.md)
- [Chapitre 16. Vérification, auto-revue et reprise](19-ch16.md)
- [Chapitre 17. SWE-bench, Terminal-Bench et un jeu à soi](20-ch17.md)

## Annexe et glossaire

Les solutions et le glossaire couvrent les parties I à III. Les chapitres suivants y seront ajoutés.

- [Annexe A. Solutions des exercices](36-annexe-a-solutions.md)
- [Glossaire français-anglais](38-glossaire.md)

## À venir

Ces fichiers ne sont pas rédigés. Le plan les décrit. Les préfixes 36 et 38 sont l'annexe et le glossaire, déjà écrits. Les fichiers à venir vont de 21 à 35. L'ordre de lecture est celui du tableau, pas le tri des noms.

| Fichier prévu | Pièce |
|---|---|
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

[Retour à la liste des livres](../README.md)
