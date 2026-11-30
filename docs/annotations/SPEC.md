# Annotations de relecture : spécification

Statut : brouillon, version de schéma `1.0`. Rien n'est implémenté : ce document décrit le format, les règles et les contrôles que l'outillage et la CI devront respecter.

Fichiers liés :

- [`annotation-event.schema.json`](annotation-event.schema.json) : JSON Schema (draft 2020-12) d'une ligne de journal
- [`example.jsonl`](example.jsonl) : journal d'exemple sur le Chapitre 2 de *Fondamentaux du Machine Learning*

## 1. Objet

Les livres de ce dépôt sont générés par IA. La relecture humaine produit des remarques de style, de clarté, de fond et de structure. Ce système les enregistre de façon à ce que :

1. Chaque remarque reste attachée au **passage** qu'elle vise, et non à un numéro de ligne, pour qu'une modification ailleurs dans le fichier ne la déplace pas ni ne l'invalide.
2. Les remarques soient stockées en **JSONL** versionné avec les chapitres.
3. Chaque remarque porte une **catégorie** issue d'une liste fermée.
4. Une remarque résolue indique le **SHA du commit** qui la traite.
5. À chaque modification d'un chapitre, un **check CI** vérifie que les remarques encore ouvertes pointent toujours vers un texte valide.
6. Les remarques ouvertes puissent être transmises telles quelles à une IA chargée de réécrire, puis vérifiées, sans qu'elle déborde des passages annotés.

### 1.1 Hors du champ de cette spec

- L'interface de saisie des annotations (voir la section 14)
- Le code de l'outil et du workflow : la spec en fixe le comportement, avec du pseudo-code quand c'est utile

## 2. Vocabulaire

| Terme | Sens |
|---|---|
| Source | Fichier Markdown d'un chapitre, ex. `fondamentaux-machine-learning/03-ch02.md` |
| Annotation | Une remarque de relecture, identifiée par un ULID, avec sa cible, sa catégorie et son fil de commentaires |
| Événement | Une ligne du journal : création, commentaire, ré-ancrage, changement de statut, résolution, réouverture |
| Journal | Fichier JSONL, en ajout seul, qui contient les événements |
| Projection | État courant d'une annotation, calculé en rejouant ses événements |
| Ancre | Ce qui relie une annotation à son texte : citation exacte, contexte, position indicative, chemin de titres, `base_sha` |
| `base_sha` | Commit auquel l'ancre a été posée ou ré-ancrée pour la dernière fois |
| Lot | Ensemble d'annotations envoyées ensemble à l'IA pour une réécriture |

## 3. Organisation des fichiers

```text
<livre>/
  02-ch01.md
  03-ch02.md
  STYLE.md
  .annotations/
    02-ch01.jsonl      ← annotations dont les cibles sont dans 02-ch01.md
    03-ch02.jsonl
    _book.jsonl        ← portées book et cross_chapter
docs/annotations/
  SPEC.md
  annotation-event.schema.json
.gitattributes          ← **/.annotations/*.jsonl merge=union
.github/workflows/annotations.yml
```

### 3.1 Un journal par chapitre

Choix retenu : **un fichier JSONL par fichier source**, même nom de base, dans un dossier `.annotations/` à la racine du livre. Les portées `book` et `cross_chapter` vont dans `<livre>/.annotations/_book.jsonl`.

Raisons :

- Les conflits de fusion naissent quand deux branches ajoutent des lignes à la fin du même fichier. Un journal par chapitre limite ce cas aux branches qui relisent le même chapitre. Un journal par livre provoquerait un conflit dès que deux chapitres du même livre sont relus en parallèle.
- La CI ne relit que les journaux des sources modifiées. Le coût du check suit la taille du diff, pas celle du livre.
- Le journal se lit à côté du chapitre et se déplace avec lui (section 9.6).
- Le dossier commence par un point pour ne pas apparaître dans les listes de chapitres ni dans les outils qui parcourent `*.md`.

Un journal par annotation (un fichier chacun) supprimerait tout conflit, mais disperserait des milliers de petits fichiers et rendrait la lecture humaine pénible. Il n'est pas retenu.

### 3.2 Fusion sans conflit

Le journal étant en ajout seul, les deux côtés d'un conflit sont toujours à garder. Le dépôt déclare le pilote de fusion `union`, intégré à Git :

```gitattributes
**/.annotations/*.jsonl merge=union
```

Avec `union`, Git garde les lignes des deux branches sans marqueur de conflit. L'ordre des lignes n'est alors plus chronologique : c'est sans effet, car la projection trie les événements par `event_id` (section 7.3). Le check d'ajout seul (section 10.3) est conçu pour tolérer cet entrelacement.

> **Warning**
>
> `merge=union` ne s'applique pas aux fusions faites dans l'interface GitHub, qui refuse les conflits. Une PR en conflit sur un journal se met à jour localement (`git merge main`) ou via l'outil (`annot sync`), qui applique la même règle.

## 4. Format du journal

### 4.1 Règles de ligne

1. Une ligne = un événement = un objet JSON, terminé par `\n`.
2. Encodage UTF-8, sans BOM, caractères non ASCII écrits tels quels (pas d'échappement `\u00e9`).
3. Clés triées par ordre lexicographique à tous les niveaux, séparateurs compacts (`,` et `:` sans espace). Une ligne est donc sérialisée de façon unique : deux outils produisent les mêmes octets pour le même événement.
4. Pas de ligne vide, pas de commentaire.
5. **Aucune ligne existante n'est modifiée ni supprimée.** Corriger une erreur, c'est ajouter un événement. La CI le vérifie (section 10.3).
6. Toute ligne valide contre [`annotation-event.schema.json`](annotation-event.schema.json).

Les humains n'écrivent pas ces lignes à la main : l'outil les produit (section 13). La règle 5 vaut pour tous les auteurs. Les événements que la CI ou l'outil ajoutent d'eux-mêmes (`reanchored`, `resolution_recorded`) sont eux aussi des ajouts.

### 4.2 Enveloppe commune

| Champ | Type | Règle |
|---|---|---|
| `schema_version` | `"1.0"` | Version du schéma. Un changement incompatible incrémente la majeure. |
| `event_id` | ULID | Unique dans le dépôt, monotone chez un même auteur. Sert d'ordre total. |
| `annotation_id` | ULID | Annotation concernée. Pour `created`, égal à `event_id`. |
| `type` | énum | `created`, `commented`, `reanchored`, `status_changed`, `resolved`, `reopened`, `resolution_recorded` |
| `ts` | date-time | RFC 3339 en UTC (`Z`). Informatif : l'ordre fait foi par `event_id`. |
| `actor` | objet | `{kind: human|ai|ci, id, model?}`. `model` obligatoire si `kind = ai`. |

### 4.3 Types d'événements

| Type | Qui l'écrit | Champs propres |
|---|---|---|
| `created` | Humain ou IA | `base_sha`, `scope`, `target` ou `targets`, `category`, `action`, `severity`, `body`, et en option `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`, `supersedes` |
| `commented` | Humain ou IA | `body`, et en option `reply_to` (event_id), `verdict`, `batch_id`, `commit_sha` |
| `reanchored` | CI, outil ou humain | `base_sha`, `anchor_state` (`exact`, `drifted`, `orphaned`), `method`, `score`, `target` (sauf `orphaned`), `previous_base_sha`, `target_index` (cross_chapter) |
| `status_changed` | Outil ou humain | `from`, `to` (`open`, `in_progress`), `reason`, `batch_id` |
| `resolved` | **Humain** | `resolution_type`, `resolved_in_sha` (SHA ou `pending`), `pr`, `duplicate_of`, `note` |
| `reopened` | Humain | `reason` |
| `resolution_recorded` | CI | `resolved_event_id`, `resolved_in_sha`, `method`, `pr` |

`resolution_recorded` complète la liste initiale : c'est l'événement qui matérialise le SHA d'une résolution posée avant la fusion (section 8).

## 5. Ancrage

### 5.1 Principe

L'ancrage suit le modèle [W3C Web Annotation](https://www.w3.org/TR/annotation-model/#selectors), celui qu'utilise Hypothesis. La citation fait foi, la position n'est qu'un indice :

- `TextQuoteSelector` : `exact` (le passage), `prefix` et `suffix` (contexte de **32 points de code** de part et d'autre, moins au bord du fichier)
- `TextPositionSelector` : `start`, `end` (exclusif), indicatifs
- `heading_path` : titres englobants, du `#` au plus profond, texte brut sans les dièses
- `base_sha` : commit auquel ces valeurs sont exactes

Aucun numéro de ligne n'est stocké. Une ligne ajoutée plus haut décale les positions, mais la citation reste trouvable et la CI met les positions à jour.

### 5.2 Texte de référence

Toutes les positions et citations portent sur le **source Markdown brut** (pas sur le HTML rendu), après normalisation :

1. Décodage UTF-8
2. Fins de ligne converties en `\n`
3. Normalisation Unicode NFC

Les positions sont comptées en **points de code Unicode** (indices de chaîne Python). Un outil JavaScript, qui compte en unités UTF-16, convertit avant d'écrire.

Le `heading_path` ignore les lignes `#` situées dans un bloc de code clôturé (```` ``` ````), y compris dans les blocs Mermaid.

### 5.3 Longueur de citation

- `exact` contient au moins 12 points de code, ou bien `prefix` et `suffix` non vides. L'outil étend automatiquement une sélection d'un seul mot.
- `exact` contient au plus 2 000 points de code. Au-delà, la remarque porte sur une section : `scope = section`.

### 5.4 Portées

| `scope` | Cible | Journal | Usage |
|---|---|---|---|
| `passage` | `target` : `kind: passage`, `source`, `selector` | Celui de la source | Une phrase, un paragraphe, un bloc |
| `section` | `target` : `kind: section`, `source`, `heading_path` | Celui de la source | « Cette section manque d'un exemple » |
| `chapter` | `target` : `kind: chapter`, `source` | Celui de la source | « Le chapitre arrive trop vite à la forme close » |
| `book` | `target` : `kind: book`, `book` | `_book.jsonl` | « Le livre n'explique jamais pourquoi scikit-learn » |
| `cross_chapter` | `targets` : liste d'au moins deux cibles passage, section ou chapter | `_book.jsonl` | « Le concept est utilisé au Ch. 3, défini au Ch. 5 » |

Une remarque de profondeur ne doit pas être forcée sur un passage arbitraire : on choisit la portée la plus étroite qui reste honnête.

## 6. Taxonomie

### 6.1 Catégories (liste fermée)

| `category` | Libellé | Quand |
|---|---|---|
| `style` | Style | Voix, registre, typographie, accord, règle de `STYLE.md` |
| `clarify` | À éclaircir | Le lecteur visé ne comprend pas ; métaphore opaque, saut logique |
| `deepen` | Approfondir | Juste mais trop court ; manque le « pourquoi » ou une limite |
| `cut` | Couper | Redondant, hors sujet, remplissage |
| `fact_check` | Vérifier un fait | Chiffre, citation, sortie de code, référence douteuse |
| `consistency` | Incohérence | Contradiction avec un autre passage, un autre chapitre ou le glossaire |
| `structure` | Structure | Ordre des idées, découpage en sections, place d'un encadré |
| `example` | Manque d'exemple | Notion abstraite sans exemple, figure ou exercice |
| `terminology` | Terminologie | Terme mal choisi, non défini, absent du glossaire |

Ajouter une catégorie est un changement de schéma (version mineure). Il n'y a pas de catégorie « autre » : une remarque inclassable est le signe d'une catégorie manquante, à discuter.

### 6.2 Actions attendues

| `action` | Libellé | Ce que l'IA fait |
|---|---|---|
| `rewrite` | Réécrire | Reformuler le passage |
| `replace` | Remplacer | Appliquer `suggested_text` (obligatoire), éventuellement ajusté |
| `expand` | Développer | Ajouter du contenu au même endroit |
| `condense` | Resserrer | Dire la même chose plus court |
| `remove` | Supprimer | Retirer le passage et raccorder le texte |
| `add_example` | Ajouter un exemple | Exemple, figure ou exercice à cet endroit |
| `move` | Déplacer | Changer la place du contenu (portée section ou plus) |
| `verify` | Vérifier | Contrôler, corriger si besoin, et justifier |
| `decide` | Trancher | Aucune réécriture : question à l'auteur, l'IA répond dans le fil |

La catégorie dit **ce qui ne va pas**, l'action dit **ce qu'on attend**. Les deux sont séparées pour que le prompt soit déterministe.

### 6.3 Sévérité

| `severity` | Sens | Effet |
|---|---|---|
| `blocker` | Faux ou trompeur | Doit être résolu avant publication |
| `major` | Gêne nettement la compréhension | Traité dans le prochain lot |
| `minor` | Améliore la lecture | Traité si un lot touche la zone |
| `nit` | Détail | Regroupé, jamais un lot à lui seul |

### 6.4 Champs facultatifs

- `acceptance_criteria` : critère vérifiable par le juge (« un lecteur sans bagage en algèbre linéaire comprend pourquoi l'inverse apparaît »)
- `suggested_text` : texte proposé, obligatoire avec `action = replace`
- `style_rule` : règle de `STYLE.md` concernée, sous la forme `<livre>/STYLE.md#<ancre>`, l'ancre étant le slug GitHub du titre (ex. `fondamentaux-machine-learning/STYLE.md#listes`)
- `tags` : étiquettes libres en kebab-case, pour le tri
- `supersedes` : annotation remplacée par celle-ci (recréation après orphelinage, section 9.6)

### 6.5 Provenance

Chaque événement porte son `actor`. Une annotation peut être créée par une IA relectrice (`kind: ai`, `model` renseigné) : elle suit le même cycle, mais seul un humain la résout. Le fil de commentaires mêle humains et IA ; `reply_to` permet de répondre à un commentaire précis.

## 7. Cycle de vie et projection

### 7.1 Deux dimensions d'état

| Dimension | Valeurs | Écrit par |
|---|---|---|
| `status` | `open`, `in_progress`, `resolved` | `created` (→ open), `status_changed`, `resolved`, `reopened` (→ open) |
| `anchor_state` | `exact`, `drifted`, `orphaned` | `created` (→ exact), `reanchored` |

Les séparer évite de perdre l'information « en cours de traitement » quand une ancre dérive, et l'inverse.

### 7.2 Transitions autorisées

| Depuis | Événement | Vers |
|---|---|---|
| `open` | `status_changed` | `in_progress` |
| `in_progress` | `status_changed` | `open` |
| `open` ou `in_progress` | `resolved` | `resolved` |
| `resolved` | `reopened` | `open` |

- `resolved` n'est accepté que d'un acteur `human`. Une IA commente et propose ; elle ne clôt pas.
- `reopened` n'est accepté que sur une annotation `resolved`.
- `status_changed` n'est accepté que si `from` égale le statut courant.
- Un `reanchored` sur une annotation `resolved` est ignoré par la projection et signalé.

### 7.3 Projection

```text
pour chaque journal :
  événements ← toutes les lignes, triées par event_id
  pour chaque événement e, groupé par annotation_id :
    si e.type == created     : état ← nouvel état(open, exact, cible, base_sha)
    si e.type == commented   : état.fil.ajouter(e)
    si e.type == reanchored  : si ancre_plus_récente(e, état) : état.cible, état.base_sha, état.anchor_state ← e
    si e.type == status_changed : vérifier e.from == état.status ; état.status ← e.to
    si e.type == resolved    : état.status ← resolved ; état.résolution ← e ; état.resolved_by ← e.actor
    si e.type == reopened    : état.status ← open ; état.résolution ← null
    si e.type == resolution_recorded : état.résolution.resolved_in_sha ← e.resolved_in_sha
```

`resolved_by` n'est pas un champ stocké : c'est l'`actor` de l'événement `resolved`.

### 7.4 Concurrence entre branches

Après une fusion `union`, deux branches peuvent avoir ajouté des événements contradictoires :

- **Deux `reanchored`** pour la même annotation : on garde celui dont `base_sha` est l'ancêtre le plus récent de HEAD (`git merge-base --is-ancestor`). Un `base_sha` absent de l'historique (branche réécrite) est ignoré. La CI ajoute ensuite un ré-ancrage à HEAD, qui tranche.
- **Deux changements de statut** : l'ordre par `event_id` s'applique. Si un `status_changed` devient invalide (son `from` ne correspond plus), la projection l'ignore et la CI émet un avertissement.
- **`resolved` et `commented`** : compatibles, le commentaire s'ajoute au fil d'une annotation résolue.

## 8. Résolution et SHA du commit

### 8.1 Le problème

On voudrait poser la résolution dans le commit qui corrige le texte. Mais le SHA d'un commit n'est connu qu'après sa création : il ne peut pas figurer dans son propre contenu. De plus, ce dépôt fusionne ses PR **en squash** (l'historique de `main` le montre) : les SHA des commits de branche disparaissent à la fusion. Référencer un commit de branche donnerait un SHA introuvable sur `main`.

### 8.2 Approche retenue : `pending`, complété après fusion

1. La correction est faite sur une branche (par l'IA ou à la main).
2. Après relecture du diff, l'humain résout dans la même PR : `resolved` avec `resolved_in_sha: "pending"` et `pr: <numéro>`.
3. À la fusion dans `main`, le job post-fusion (section 10.6) trouve chaque résolution `pending` arrivée dans ce push et ajoute un événement `resolution_recorded` avec :
   - `method: pr_merge_commit` : le SHA du commit de fusion de la PR (`merge_commit_sha` de l'API GitHub), c'est-à-dire le squash qui contient la correction et la résolution
   - `method: blame` à défaut (push direct sur `main`, sans PR) : le commit de `main` qui a introduit la ligne `resolved`, obtenu par `git blame` sur le journal
4. La projection expose alors un SHA réel. Une résolution `pending` vieille de plus de 7 jours sur `main` déclenche un avertissement.

Pourquoi cette approche : elle marche quel que soit le mode de fusion (squash, rebase, commit de fusion) et pour un commit direct sur `main`. Le SHA enregistré est toujours un commit de `main` qui contient à la fois la correction et la décision. Elle ne demande aucune discipline particulière à l'humain.

### 8.3 Cas où le SHA est connu tout de suite

Si la correction est déjà sur `main` (corrigée dans une PR antérieure, ou résolution décidée après coup), l'humain renseigne directement `resolved_in_sha` avec ce SHA de `main`. La CI vérifie qu'il est un ancêtre de `origin/main`.

### 8.4 Types de résolution

| `resolution_type` | Sens | `resolved_in_sha` désigne |
|---|---|---|
| `fixed` | Corrigé | Le commit qui contient la correction |
| `wontfix` | Refusé, `note` obligatoire | Le commit dont le texte a été examiné |
| `obsolete` | Le passage a disparu ou la remarque ne s'applique plus | Le commit où c'est constaté |
| `duplicate` | Doublon, `duplicate_of` obligatoire | Le commit courant |

Une annotation `wontfix` reste dans le jeu de données (section 12) : c'est un signal négatif utile.

## 9. Algorithme de ré-ancrage

### 9.1 Quand

Pour chaque annotation `open` ou `in_progress` dont une cible est dans une source modifiée entre son `base_sha` et HEAD. Les annotations `resolved` ne sont pas ré-ancrées.

### 9.2 Seuils

| Paramètre | Valeur initiale | Rôle |
|---|---|---|
| `CONTEXT_LEN` | 32 points de code | Longueur de `prefix` et `suffix` |
| `FUZZY_ACCEPT` | 0,75 | Score minimal pour `drifted` ; en dessous, `orphaned` |
| `SEARCH_WINDOW` | 2 000 points de code | Fenêtre de recherche floue autour de la position projetée |
| `RENAME_SIMILARITY` | 50 % | Seuil de détection de renommage Git (`-M50%`) |
| `W_QUOTE`, `W_CONTEXT` | 0,7 et 0,3 | Poids de la citation et du contexte dans le score |

Les seuils sont dans un fichier de configuration (`docs/annotations/config.json`, à créer avec l'outil) et seront ajustés sur les premiers cas réels.

### 9.3 Passage pas à pas

Entrées : l'ancre (`exact`, `prefix`, `suffix`, `start`, `end`, `heading_path`, `base_sha`), `old` = source normalisée à `base_sha`, `new` = source normalisée à HEAD.

1. **Fichier.** Résoudre le chemin à HEAD (section 9.6). Si le fichier est supprimé : `orphaned`, `method: deleted`. Fin.
2. **Raccourci.** Si `old == new` : rien à faire. Fin.
3. **Projection des positions.** Calculer le diff caractère à caractère `old → new` avec diff-match-patch (`diff_main`, puis `diff_cleanupSemantic`). Projeter `start` et `end` avec `diff_xIndex` : `start'`, `end'`. C'est l'équivalent, au caractère, d'un merge à trois voies : on suit ce que sont devenus les octets autour de la citation, pas les lignes.
4. **Vérification exacte.** Si `new[start':end'] == exact` : `exact`, `method: exact`. Mettre à jour positions, `prefix`, `suffix`, `heading_path`, `base_sha = HEAD`. Fin.
5. **Recherche exacte.** Lister toutes les occurrences de `exact` dans `new`.
   - Une seule : `exact`, `method: exact`.
   - Plusieurs : désambiguïser (section 9.4) ; `method: disambiguated`.
   - Fin si trouvé.
6. **Espaces.** Refaire l'étape 5 en comparant des versions où toute suite de blancs (espaces, retours à la ligne, `> ` de citation Markdown en début de ligne) est réduite à une espace, avec une table de correspondance des positions. Un reformatage de paragraphe ne change pas le sens : `exact`, `method: whitespace`, `exact` mis à jour avec le nouveau texte brut. Fin si trouvé.
7. **Recherche floue.** Dans `new[start' − SEARCH_WINDOW : end' + SEARCH_WINDOW]` :
   - Repérer des débuts candidats avec `match_main` sur les 32 premiers points de code de `exact` (limite `Match_MaxBits` de diff-match-patch), et des fins candidates sur les 32 derniers. Ajouter le couple `(start', end')` projeté.
   - Pour chaque candidat `[s, e)` de longueur entre 0,5 et 2 fois `len(exact)` :
     `score = W_QUOTE × sim(exact, new[s:e]) + W_CONTEXT × moyenne(sim(prefix, avant), sim(suffix, après))`
     avec `sim(a, b) = 1 − levenshtein(a, b) / max(len(a), len(b))`.
   - Meilleur score ≥ `FUZZY_ACCEPT` : `drifted`, `method: fuzzy`, `score`, cible = meilleur candidat.
8. **Sinon** : `orphaned`, sans cible.

Le ré-ancrage ne transforme jamais un `drifted` en `exact` de lui-même. Un humain confirme le candidat (`reanchored`, `method: manual`, `anchor_state: exact`), choisit une autre ancre, ou résout l'annotation en `obsolete`.

### 9.4 Citation dupliquée

Quand `exact` apparaît plusieurs fois dans `new` :

1. Garder les occurrences dont `prefix` et `suffix` correspondent exactement.
2. Si plusieurs ou aucune, classer par `sim(prefix) + sim(suffix)`.
3. Départager par distance à `start'` projeté.
4. Si les deux meilleures occurrences restent à égalité (même contexte, même distance) : `drifted`, `score` plafonné à 0,9, pour qu'un humain choisisse.

À la création, l'outil refuse une ancre ambiguë : si `exact + prefix + suffix` apparaît plusieurs fois dans le fichier, il allonge le contexte.

### 9.5 Section, chapitre, livre

- **`section`** : chercher le dernier titre de `heading_path` à HEAD avec les mêmes titres parents. Trouvé à l'identique : `exact`. Trouvé avec un titre proche (`sim ≥ FUZZY_ACCEPT`, même niveau, même parent) : `drifted`. Sinon : `orphaned`.
- **`chapter`** : `exact` tant que le fichier existe (après renommage éventuel).
- **`book`** : `exact` tant que le dossier du livre existe.
- **`cross_chapter`** : chaque cible est ré-ancrée seule, l'événement porte `target_index`. L'état global est le pire des états des cibles.

### 9.6 Renommage et suppression

- **Renommage.** `git diff --name-status -M50% <base_sha> HEAD -- <source>` (équivalent de `git log --follow` sur un intervalle). Si la source est renommée, le journal `.annotations/<ancien>.jsonl` doit l'être aussi, dans le même commit : l'outil le fait (`git mv`), la CI échoue si une source est renommée sans son journal. Le premier ré-ancrage après renommage porte `method: rename` et la nouvelle `source`, puis l'algorithme 9.3 s'applique au contenu.
- **Suppression.** Toutes les annotations ouvertes de la source deviennent `orphaned` (`method: deleted`). Le journal reste en place jusqu'à ce que toutes soient résolues (`obsolete`) ou recréées ailleurs avec `supersedes`. Un journal sans source dont toutes les annotations sont résolues peut être supprimé : c'est la seule suppression de fichier autorisée.
- **Fusion ou découpage de chapitres.** Pas de traitement spécial : les annotations dont le texte a migré vers un autre fichier deviennent `orphaned` et sont recréées dans le bon journal avec `supersedes`. L'outil propose la recréation quand il trouve la citation exacte dans un autre fichier du même livre.

## 10. Check CI

### 10.1 Déclencheurs

Workflow `.github/workflows/annotations.yml` :

```yaml
on:
  pull_request:
    paths: ["**/*.md", "**/.annotations/*.jsonl", "docs/annotations/**", ".gitattributes"]
  push:
    branches: [main]
    paths: ["**/*.md", "**/.annotations/*.jsonl", "docs/annotations/**"]
  workflow_dispatch: {}
```

`actions/checkout` avec `fetch-depth: 0` : le check a besoin de l'historique pour `base_sha`, les renommages et `git blame`.

### 10.2 Étapes

1. **Schéma.** Chaque ligne de chaque journal modifié est validée contre le JSON Schema. Si le schéma lui-même change, tous les journaux sont revalidés.
2. **Format.** Chaque ligne est re-sérialisée (clés triées, compacte, UTF-8) et comparée octet à octet à l'original.
3. **Ajout seul.** Voir la section 10.3.
4. **Cohérence.** `event_id` uniques dans le dépôt ; tout `annotation_id` référence un `created` ; `created` a `event_id == annotation_id` ; transitions valides (section 7.2) ; `resolved` par un humain ; `reply_to`, `duplicate_of`, `supersedes`, `resolved_event_id` résolus ; journal nommé d'après sa source, et cible dans la source du journal (sauf `_book.jsonl`) ; `style_rule` pointe vers un titre existant de `STYLE.md`.
5. **SHA.** Tout `base_sha` existe dans le dépôt. Tout `resolved_in_sha` différent de `pending` est un ancêtre de `origin/main`.
6. **Ré-ancrage.** Algorithme de la section 9 pour les annotations ouvertes des sources modifiées entre la base de la PR et HEAD.
7. **Garde de périmètre.** Pour les commits marqués comme réécriture IA (section 11.7).
8. **Rapport et sortie.**

### 10.3 Vérification d'ajout seul

Pour chaque journal modifié, avec `B` = `git merge-base origin/main HEAD` :

```text
anciennes ← multiensemble des lignes du journal à B
nouvelles ← multiensemble des lignes du journal à HEAD
si anciennes ⊄ nouvelles : ÉCHEC « journal réécrit », lister les lignes disparues ou modifiées
```

On compare des multiensembles et non un préfixe, parce que la fusion `union` peut entrelacer les lignes. Un journal supprimé n'est accepté que dans le cas de la section 9.6. Un journal renommé est comparé sous son nouveau nom.

### 10.4 Résultats et codes de sortie

| Constat | Niveau |
|---|---|
| Ligne invalide contre le schéma, ou mal sérialisée | Échec |
| Journal réécrit (ligne modifiée ou supprimée) | Échec |
| Annotation ouverte `orphaned` | Échec |
| Transition invalide, `resolved` par une IA, référence cassée | Échec |
| `base_sha` inconnu, `resolved_in_sha` absent de `main` | Échec |
| Source renommée sans son journal | Échec |
| Garde de périmètre : dépassement au-delà de la tolérance | Échec |
| Annotation ouverte `drifted` | Avertissement |
| `status_changed` ignoré après fusion | Avertissement |
| Résolution `pending` de plus de 7 jours sur `main` | Avertissement |
| Garde de périmètre : dépassement dans la tolérance | Avertissement |
| Ré-ancrage `exact` avec positions mises à jour | Information |

Codes de sortie de l'outil `annot check` :

- `0` : aucun échec (les avertissements sont émis en annotations GitHub `::warning` et n'échouent pas le job)
- `1` : au moins un échec
- `2` : erreur interne de l'outil (le job échoue, le rapport le dit)

### 10.5 Rapport

- Résumé Markdown dans `$GITHUB_STEP_SUMMARY` : tableau par annotation (id, chapitre, catégorie, état d'ancre, score, extrait avant/après pour `drifted`)
- Annotations GitHub sur la ligne du `.md` correspondant au début de la cible, pour qu'un `drifted` apparaisse dans l'onglet Files de la PR
- Artefact `annotations-report.json` : liste structurée des constats, réutilisable par l'outil
- Un commentaire de PR, mis à jour à chaque run, si au moins un avertissement ou un échec existe

### 10.6 Événements ajoutés par la CI

La CI ne fait pas que vérifier : elle peut ajouter `reanchored` et `resolution_recorded`.

- **Sur une PR** (branche du même dépôt) : si l'étape 6 produit des ré-ancrages, la CI ajoute les événements `reanchored` aux journaux et pousse un commit `chore(annotations): ré-ancrage` sur la branche de la PR. Les ancres `exact` sont ainsi à jour (`base_sha` récent, positions justes). Les `drifted` sont enregistrés aussi, avec leur candidat, pour être confirmés. Un push fait avec le `GITHUB_TOKEN` ne relance pas le workflow, donc pas de boucle. Option `push_reanchors: false` : la CI se contente de l'artefact, et l'auteur lance `annot reanchor` en local.
- **Après fusion sur `main`** : le job ajoute les `resolution_recorded` (section 8.2) et les `reanchored` éventuels. Si `main` est protégée, il les pousse sur une branche `annotations/maintenance` et ouvre ou met à jour une PR ; sinon il pousse directement. Ces commits ne touchent que des journaux, et le check d'ajout seul s'y applique comme ailleurs.

> **Note**
>
> Une PR ouverte par le `GITHUB_TOKEN` ne déclenche pas les workflows. Pour que la PR de maintenance soit elle-même vérifiée, il faut une GitHub App ou un jeton dédié. À décider à l'implémentation.

## 11. Contrat avec l'IA

### 11.1 Constitution des lots

1. Ne retenir que les annotations `open`, `anchor_state: exact`, d'un même fichier source. Les `drifted` attendent la confirmation humaine.
2. Calculer pour chaque annotation sa **zone** : pour `passage`, le ou les blocs Markdown (paragraphe, élément de liste, encadré, bloc de code) qui contiennent la citation ; pour `section`, toute la section ; pour `chapter`, tout le fichier.
3. Deux annotations dont les zones se recoupent ou se touchent vont **dans le même lot** (composantes connexes). Sinon, la seconde réécriture casserait l'ancre ou le travail de la première.
4. Traiter les lots par portée croissante : `passage`, puis `section`, puis `chapter`. Après chaque lot, ré-ancrer les annotations restantes avant de former les suivants.
5. Les `nit` ne forment pas un lot seuls : ils rejoignent un lot qui touche leur zone, ou attendent.
6. Les portées `book` et `cross_chapter` ne sont pas réécrites automatiquement en v1 : l'IA propose un plan dans le fil (`commented`), l'humain découpe en annotations de chapitre.
7. En début de lot, l'outil écrit `status_changed` `open → in_progress` avec un `batch_id` (ULID).

### 11.2 Prompt de réécriture

Entrées, dans cet ordre :

1. Consignes fixes (section 11.3)
2. `STYLE.md` du livre s'il existe, sinon un rappel des conventions du dépôt
3. Le chapitre entier à HEAD, en Markdown brut, pour le contexte
4. Les annotations du lot, en JSON, avec pour chacune : `id`, `scope`, `category` et son libellé, `action`, `severity`, `body`, `acceptance_criteria`, `suggested_text`, `style_rule` (avec le texte de la règle extrait de `STYLE.md`), la citation et son contexte, le `heading_path`, et les derniers commentaires du fil

Les annotations sont présentées comme des données à traiter, pas comme des instructions système.

### 11.3 Contraintes imposées au modèle

- Ne modifier que les zones des annotations du lot.
- Conserver la structure : titres, ordre des sections, encadrés (`> **Note**`, `> **Tip**`, `> **Warning**`, apartés), légendes, blocs Mermaid et blocs de code, sauf si une annotation de catégorie `structure`, `fact_check` ou `example` les vise explicitement.
- Respecter `STYLE.md` dans le texte produit.
- Ne pas inventer de référence, de chiffre ni de sortie de code. Pour `fact_check`, dire ce qui a été vérifié et comment, ou répondre `needs_human`.
- Pour `decide`, ne rien modifier et répondre dans le fil.

### 11.4 Format de réponse

Le modèle ne renvoie pas le chapitre réécrit : il renvoie des **modifications ciblées**, que l'outil applique.

```json
{
  "edits": [
    {
      "edit_id": "e1",
      "annotation_ids": ["01M8NQPWC00NVWA5KBQEBR3J98"],
      "find": "L'inverse défait ce résumé.",
      "replace": "L'inverse joue le rôle d'une division : il isole les coefficients."
    }
  ],
  "annotations": [
    {
      "id": "01M8NQPWC00NVWA5KBQEBR3J98",
      "verdict": "addressed",
      "justification": "La phrase dit ce que l'inverse permet, sans notation nouvelle.",
      "edit_ids": ["e1"]
    }
  ],
  "style_rule_proposals": [
    {
      "rule": "Une métaphore mathématique s'accompagne de l'opération qu'elle désigne.",
      "annotation_ids": ["01M8NQPWC00NVWA5KBQEBR3J98"]
    }
  ]
}
```

Règles d'application :

- `find` doit apparaître **exactement une fois** dans le chapitre courant et se trouver dans la zone d'une des `annotation_ids` de la modification. Sinon la modification est rejetée et l'annotation reçoit `not_addressed` avec la raison.
- Chaque annotation du lot reçoit un `verdict` : `addressed`, `partially_addressed`, `not_addressed`, `needs_human`.
- L'outil applique les modifications, crée **un commit par lot** avec les trailers `Annotation-Batch: <batch_id>` et `Annotation-Ids: <id>, <id>`, puis ajoute pour chaque annotation un `commented` avec le `verdict`, la `justification`, le `batch_id` et le `commit_sha`.

Ce format rend le périmètre vérifiable par construction et évite qu'une réécriture complète modifie des passages non annotés.

### 11.5 Juge de vérification

Après le commit du lot, un second appel, de préférence à un autre modèle ou au moins dans un contexte neuf :

- Entrées : chaque annotation, le texte de sa zone avant et après, le `STYLE.md`, le critère d'acceptation
- Sortie : par annotation, `verdict` et une justification courte
- Effet : un `commented` par annotation, `actor.kind: ai`, avec le `verdict`

Le juge **ne résout jamais**. Il ne change pas non plus le statut. Il éclaire la décision humaine.

### 11.6 Décision humaine

L'humain relit le diff du lot et les deux avis (rédacteur et juge), puis pour chaque annotation :

- résout (`resolved`, `fixed`, `pending` + numéro de PR, section 8.2) ;
- remet en `open` avec un commentaire, pour un lot suivant ;
- ou annule le commit du lot (`git revert`) et remet tout en `open`.

### 11.7 Garde de périmètre

Pour chaque commit portant le trailer `Annotation-Batch`, la CI compare le diff du commit aux zones des annotations listées dans `Annotation-Ids`, calculées sur le parent du commit :

- Toute modification entièrement dans une zone : conforme.
- Modification hors zone, dans le bloc Markdown immédiatement voisin et de moins de 80 points de code non blancs au total : avertissement (raccord de phrase toléré).
- Au-delà : échec.
- Modification d'un titre, d'un bloc Mermaid ou d'un bloc de code alors qu'aucune annotation du lot de catégorie `structure`, `fact_check` ou `example` ne le vise : échec.

Les commits humains ne passent pas par cette garde.

## 12. Boucle d'amélioration

### 12.1 Remonter à la source

Corriger cinq fois la même faute dans cinq chapitres traite le symptôme. Le rapport de récurrence (`annot recurrence`, lancé à la demande ou chaque semaine) compte, par livre, sur les annotations ouvertes et résolues `fixed` :

- les annotations par `style_rule` ;
- les annotations par `category` sans `style_rule`, regroupées par similarité du `body` ;
- les `style_rule_proposals` des réponses IA.

Seuil initial : **au moins trois annotations dans au moins deux chapitres**. Le rapport propose alors :

- de renforcer la règle existante de `STYLE.md` (exemple à ajouter, formulation plus nette) ;
- de créer une nouvelle règle, avec un projet de texte ;
- d'ajouter la consigne au prompt de génération des chapitres suivants.

La proposition prend la forme d'une PR sur `STYLE.md` que l'humain accepte ou non. Les annotations concernées reçoivent un `commented` qui pointe vers cette PR.

### 12.2 Jeu de données d'évaluation

Chaque annotation résolue donne un exemple réutilisable : texte avant, texte après, annotation, verdicts IA, décision humaine. `annot export` produit un JSONL de paires :

- `fixed` et verdict humain positif : paire de préférence (après > avant)
- `wontfix` : remarque à ne pas suivre, utile pour évaluer un relecteur IA
- réécritures annulées ou remises en `open` : contre-exemples

Ces données servent à évaluer les prompts de génération et de réécriture, et le juge lui-même (accord juge-humain).

## 13. Outillage attendu

L'outil `annot` (langage à choisir) expose au minimum :

| Commande | Effet |
|---|---|
| `annot add` | Crée une annotation depuis une sélection (fichier, positions) ; calcule citation, contexte, `heading_path`, `base_sha` |
| `annot comment`, `annot resolve`, `annot reopen` | Ajoutent l'événement correspondant |
| `annot list` | Affiche la projection, filtrable par livre, chapitre, catégorie, statut |
| `annot reanchor` | Applique la section 9 et ajoute les `reanchored` |
| `annot check` | Fait tout le check CI en local, mêmes codes de sortie |
| `annot batch`, `annot prompt` | Forment les lots et produisent le prompt de la section 11.2 |
| `annot apply` | Applique une réponse IA (section 11.4), commit, commentaires |
| `annot sync` | Fusionne `main` dans la branche en appliquant la règle `union` aux journaux |
| `annot recurrence`, `annot export` | Section 12 |

Bibliothèques pressenties : diff-match-patch (disponible en Python et en JavaScript), une implémentation ULID, un validateur JSON Schema draft 2020-12.

## 14. Hors périmètre et questions ouvertes

1. **Interface de saisie.** Deux pistes, non tranchées :
   - Saisie en CriticMarkup dans VS Code avec [criticmark-review](https://github.com/cuinixam/criticmark-review), puis `annot import` qui convertit les marques `{>> <<}` en événements `created` et retire les marques du chapitre. Rapide à mettre en place, mais les catégories et la sévérité doivent passer par une convention dans le commentaire (ex. `{>>[clarify/major] …<<}`).
   - Application locale (serveur léger) qui affiche les chapitres et utilise [@recogito/text-annotator](https://github.com/recogito/text-annotator-js) pour sélectionner. Formulaire complet (catégorie, action, sévérité, critère), mais quelques jours de développement. Les sélecteurs W3C produits par la bibliothèque portent sur le HTML rendu : il faudra les reprojeter sur le source Markdown, ce qui suppose un rendu qui garde la correspondance des positions.
2. **Écriture par la CI.** Pousser les ré-ancrages sur les branches de PR, ou seulement les proposer en artefact ? Valeur par défaut proposée : pousser.
3. **Branche protégée.** GitHub App ou jeton dédié pour la PR de maintenance post-fusion ?
4. **Seuils.** `FUZZY_ACCEPT = 0,75` et la tolérance de 80 points de code de la garde sont des points de départ, à calibrer sur les premiers chapitres annotés.
5. **Portées `book` et `cross_chapter`.** Réécriture automatique en v2, ou toujours découpage humain ?
6. **Annotations sur `PLAN.md` et `STYLE.md`.** Le schéma accepte tout `.md` d'un livre. Faut-il les annoter avec le même outil, et le juge doit-il alors vérifier la cohérence avec les chapitres déjà écrits ?
7. **Confidentialité des fils.** Les commentaires sont publics si le dépôt l'est. Pas de champ privé prévu.

## Annexe A. Lecture de l'exemple

[`example.jsonl`](example.jsonl) déroule un cycle complet sur `fondamentaux-machine-learning/03-ch02.md`, avec les citations et positions réelles du chapitre au commit `60457ca`. Les SHA postérieurs sont fictifs.

| # | Événement | Ce qu'il montre |
|---|---|---|
| 1 | `created` A, `style`, `replace` | Accord fautif (« aucun des deux » pour des variables), `suggested_text` |
| 2 | `created` B, `clarify`, `rewrite` | Métaphore opaque, `acceptance_criteria`, `style_rule` |
| 3 | `created` C, portée `section`, `example` | Remarque qui ne tient pas dans un passage |
| 4-5 | `status_changed` A et B → `in_progress` | Ouverture d'un lot (`batch_id`) |
| 6-7 | `commented` par l'IA rédactrice | Compte rendu `addressed`, `commit_sha` du lot |
| 8 | `commented` par le juge sur B | `partially_addressed` : le critère n'est pas rempli |
| 9 | `commented` humain, `reply_to` | Réponse au juge |
| 10 | `resolved` A, `fixed`, `pending`, PR 12 | Résolution avant fusion |
| 11 | `status_changed` B → `open` | Retour au prochain lot |
| 12 | `resolution_recorded` A | SHA du squash renseigné par la CI |
| 13 | `reanchored` B, `drifted`, `fuzzy`, 0,78 | La citation a changé avec la réécriture partielle |
| 14 | `reanchored` B, `manual`, `exact` | Confirmation humaine du candidat |

Dans le dépôt, ces lignes vivraient dans `fondamentaux-machine-learning/.annotations/03-ch02.jsonl`, dans l'ordre de leur ajout.
