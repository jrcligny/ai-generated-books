# Liseuse : rendu partagé des livres

Ce paquet transforme les chapitres Markdown en HTML. Le même rendu sert à deux usages :

1. le **site statique** publié sur GitHub Pages : sommaire, menu latéral, précédent / suivant, renvois au glossaire, recherche ;
2. la **vue de lecture de l'outil d'annotation** : chaque bloc rendu porte sa position dans le `.md`, et une source map par page relie chaque caractère affiché au caractère source. Les annotations restent ancrées au Markdown (SPEC annotations, §5.2), jamais au HTML.

Le rendu n'écrit jamais dans les chapitres. Les liens de glossaire, les renvois « le Chapitre 4 » et les ancres sont ajoutés au HTML seulement.

## Commandes

Node 22.18 ou plus (les sources TypeScript s'exécutent directement, sans compilation).

```sh
cd tools/reader
npm ci
npm run build            # site dans tools/reader/dist (+ index Pagefind)
npm test                 # tests, dont la fidélité texte rendu = slice du .md
npm run check            # contrôles CI : README ↔ book.yml, glossary.yml ↔ glossaire .md, catégories d'annotation
npm run gen-glossary     # régénère <livre>/NN-glossaire.md depuis <livre>/glossary.yml
npm run init-books       # crée books.yml et <livre>/book.yml depuis les README (une fois ; --force pour écraser)
npm run init-glossary    # crée <livre>/glossary.yml depuis le tableau existant (une fois ; --force)
```

Aperçu local : `npx serve dist` ou `python3 -m http.server -d dist`. Les infobulles et la recherche demandent un serveur HTTP, pas `file://`.

## API

```ts
import { render, renderedRangeToSource, sourceRangeToRendered, getCategories } from './tools/reader/src/index.ts';

const { html, sourceMap, source, title, headings, anchors, glossaryLinks, definitions } = render(markdown, {
  path: 'fondamentaux-machine-learning/03-ch02.md', // recopié dans sourceMap.source
  glossary: entries,                // entrées de glossary.yml (facultatif)
  glossaryHref: (id) => `../glossaire/#${id}`,
  glossaryState: { linkedInBook: new Set() }, // partagé entre les pages d'un livre (politique « first »)
  density: 'chapter',               // chapter | section | all | none
  resolveLink: (href) => '…',       // réécriture des liens .md ; null = laisser
  crossref: (q) => '…' | null,      // renvois textuels { type: chapitre|partie|annexe|figure|tableau|exemple, key }
  callouts: { 'Point clé': 'key' }, // libellé d'encadré → type CSS
  isGlossaryPage: false,
});
```

`render(md)` sans option fonctionne : rendu GFM, ancres de titres et source map, sans glossaire ni renvois. La fonction est pure (aucun accès disque) : elle tourne dans Node ou dans le navigateur derrière un bundler. Les chargeurs (`listBooks`, `loadBook`, `loadGlossary`, `getCategories`) lisent les fichiers du dépôt.

### Source map

```jsonc
{
  "version": 1,
  "source": "fondamentaux-machine-learning/03-ch02.md",
  "unit": "utf16",          // positions en unités UTF-16 sur la source normalisée (LF, NFC)
  "length": 18234,
  "blocks": [
    { "sid": "b12", "tag": "p", "start": 2100, "end": 2480, "length": 371,
      "runs": [[0, 2100, 55], [55, 2156, 20]] }   // [décalage dans le bloc, début source, longueur]
  ]
}
```

- Chaque bloc feuille du HTML (`p`, `h1`–`h6`, `td`, `th`, `pre`, et `span.li-text` pour le texte des items de liste) porte `data-sid` et `data-src="début-fin"`. Les blocs ne s'imbriquent pas.
- Les décalages d'un bloc sont comptés dans son `textContent`. Un segment `[o, s, l]` garantit que `textContent.slice(o, o+l) === source.slice(s, s+l)`. Les marques Markdown (`*`, `` ` ``, `> `, clôtures de code) ne sont pas dans le rendu et tombent entre deux segments.
- Ce que le rendu ajoute (ancres de titres, conteneur SVG des schémas) porte `data-generated` et n'ajoute aucun texte aux blocs. Les renvois de glossaire et les renvois textuels enveloppent le texte source sans le modifier.
- `page.json`, à côté de chaque page du site, contient `{ book, chapter, source, title, headings, sourceMap }`.
- La SPEC compte en points de code : `renderedRangeToSource` renvoie les deux unités (`start`/`end` en UTF-16, `startCp`/`endCp` en points de code) et la citation `exact` lue dans la source.

### Côté outil d'annotation

```js
import { rangeToBlockOffsets, blockOffsetsToRange } from '<site>/assets/anchor.js';
import { renderedRangeToSource, sourceRangeToRendered } from '<site>/assets/sourcemap.js';

// sélection → ancre source
const o = rangeToBlockOffsets(window.getSelection().getRangeAt(0));
const m = renderedRangeToSource(page.sourceMap, source, o.startSid, o.startOffset, o.endSid, o.endOffset);
// m.exact, m.startCp, m.endCp → TextQuoteSelector + TextPositionSelector (prefix/suffix lus dans la source)

// ancre source → surlignage
for (const { sid, start, end } of sourceRangeToRendered(page.sourceMap, a.start, a.end)) {
  const range = blockOffsetsToRange(document.querySelector('article'), sid, start, end);
}
```

`source` est le `.md` au commit affiché, normalisé (`normalizeSource` : LF puis NFC). Une sélection qui traverse une emphase produit une citation qui contient les marques (`*terme*`), comme le source. Avec @recogito/text-annotator, on convertit le `Range` DOM de la sélection par `rangeToBlockOffsets`, plutôt que d'utiliser ses sélecteurs calculés sur le HTML.

### Catégories d'annotation

`getCategories(bookId, root)` renvoie la liste résolue : `annotations/categories.base.yml`, modifié par `<livre>/annotation-categories.yml` :

```yaml
extends: base          # ou none
add:      [{ id: math, label: Formule ou calcul, color: "#4f46e5", default_action: verify, description: … }]
remove:   [cut]
override: { style: { label: Style O'Reilly, color: "#000" } }
```

Le site publie la liste dans `<livre>/categories.json`. `npm run check` échoue si un événement de `<livre>/.annotations/*.jsonl` porte une `category` absente de la liste du livre.

## Fichiers de configuration

| Fichier | Rôle | Si absent |
|---|---|---|
| `books.yml` (racine) | Livres publiés : `id`, `title`, `lang`, `status`, `dir`, `style` | Dossiers qui ont un `README.md` et des `NN-*.md` |
| `<livre>/book.yml` | `caption_style`, `parts[{ id, title, chapters[{ id, file, number, title, status: redige|planifie, aliases }] }]` | Structure lue dans le `README.md` du livre (listes et tableau « À venir ») |
| `<livre>/glossary.yml` | Source de vérité du glossaire ; le `.md` du glossaire en est généré | Pas de renvois de glossaire |
| `<livre>/reader.yml` | `glossary_link_density` (chapter), `crossrefs` (true), `callouts` (libellé → type) | Valeurs par défaut |
| `annotations/categories.base.yml` | Socle des catégories d'annotation | — |
| `<livre>/annotation-categories.yml` | `extends`, `add`, `remove`, `override` | Socle seul |

`book.yml` et le README doivent concorder : même suite de pièces (fichier, titre, statut). Le check le vérifie ; `id` et `aliases` sont libres. Un `id` est le slug d'URL : le renommer change l'URL, renommer un fichier ne la change pas (ajouter l'ancien nom à `aliases`).

### glossary.yml

```yaml
schema: 1
file: 25-glossaire.md         # fichier généré
preamble: |                   # Markdown avant le tableau (titre, introduction, légende)
header: [Terme français, Terme anglais, Définition, Chapitre]
entries:
  - id: définition-doutil     # slug du terme, ancre sur la page du glossaire
    term: définition d'outil  # colonnes du tableau, en Markdown brut
    en: "*tool definition*"
    definition: Nom, description et paramètres d'un outil…
    introduced: chap. 4
    forms: [définitions d'outils]   # variantes reconnues dans le texte
    aliases: []                     # autres noms, casse respectée
    case_sensitive: false           # true pour les sigles (API, MCP) et noms propres
    link: auto                      # auto | first | never
    see: null                       # renvoi « → voir » : id de l'entrée cible
postamble: |                  # Markdown après le tableau (notes, index anglais-français)
```

`init-glossary` a rempli `forms` avec les pluriels réellement employés dans le livre, `case_sensitive` pour les sigles, `see` pour les « → voir », et `link: first` pour les mots trop courants (modèle, agent, outil, exemple, variable, lot…).

## Règles de rendu

**Renvois au glossaire**

- 1re occurrence par chapitre (`density: chapter`). `link: first` : seulement la 1re occurrence du livre. `link: never` : jamais.
- Le terme le plus long l'emporte (« grand modèle de langage » plutôt que « modèle »), sans chevauchement.
- Les espaces insécables, les espaces fines et les apostrophes droites ou courbes sont équivalentes. La casse est ignorée, sauf `case_sensitive`. Les accents comptent. Les frontières de mot incluent le trait d'union : « Meta-Harness » ne contient pas « harness ».
- Jamais dans un titre, du code, un lien existant, une légende, un schéma ni la page du glossaire.
- Un terme défini dans le texte (`**terme** (*anglais*)` ou `*terme* (*anglais*)`) reçoit l'ancre `#def-<id>`. L'infobulle renvoie vers cette définition et vers l'entrée du glossaire.
- Infobulle : survol, focus clavier (`aria-describedby`), `Échap` pour fermer. Sur écran tactile, le 1er appui ouvre l'infobulle et le 2e suit le lien. Sans JavaScript, le lien mène au glossaire.

**Renvois textuels** : « le Chapitre 4 », « les chapitres 7 et 8 », « chap. 5 », « la Figure 2-1 », « le Tableau G-1 », « l'Exemple 3-1 », « la partie II », « l'annexe A » deviennent des liens quand la cible est rédigée. Le build signale tout renvoi vers une ancre absente.

**Navigation** : URLs par rôle (`/<livre>/preface/`, `/partie-2/`, `/chapitre-4/`, `/annexe-a/`, `/glossaire/`, `/conclusion/`). Les liens `NN-x.md#ancre` sont réécrits vers ces pages, les autres fichiers du dépôt (STYLE.md, PLAN.md) vers GitHub. Ancres de titres identiques à celles de github.com (github-slugger). Légendes : `#figure-2-1`, `#tableau-7-1`, `#exemple-3-1`.

**Encadrés** : une citation qui commence par un libellé en gras connu (« Point clé », « Attention », « Sur le terrain », « Encadré. … », « Note », « Tip », « Warning », « Pour aller plus loin », « Zone d'incertitude ») reçoit la classe `callout-<type>`.

**Mermaid** : la source reste dans un `<pre class="mermaid-src">` annotable. Le SVG est dessiné à côté par le navigateur, avec un bouton pour afficher la source.

## Publication

Le workflow [`ci/reader.yml`](ci/reader.yml) lance `check`, `test` et `build` sur chaque PR et chaque push. Sur `main`, il publie le site sur GitHub Pages.

Étapes manuelles, une seule fois :

1. Copier `tools/reader/ci/reader.yml` vers `.github/workflows/reader.yml` et le pousser. Il est rangé ici parce que le jeton qui a poussé cette branche n'a pas le droit `workflow` ; un push depuis votre poste ou l'éditeur web de GitHub suffit.
2. **Settings → Pages → Build and deployment → Source : GitHub Actions**. Sans ce réglage, le job `deploy` échoue. Le site est ensuite servi à `https://<owner>.github.io/ai-generated-books/`. Toutes les URLs sont relatives : aucun chemin de base à configurer.

## Limites connues

- Un terme de glossaire coupé par une marque Markdown (« modèle de *prompt* ») n'est pas reconnu : la recherche se fait nœud texte par nœud texte.
- Les pluriels sont ceux de `forms` ; il n'y a pas de racinisation générale.
- Les entités HTML et les échappements (`\*`) sont rendus, mais le caractère décodé n'est pas relié à la source : la couverture de la source map est supérieure à 99 % sur le dépôt, pas 100 %.
- Le texte d'un schéma Mermaid s'annote sur la source du schéma, pas dans le SVG.
