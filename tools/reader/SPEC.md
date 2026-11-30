# Reader: specification

Status: current for `tools/reader` on `feat/reader`. This document describes what the code does; when one changes, change the other in the same pull request. Annotation journals, events and the annotation CI are specified in [`docs/annotations/SPEC.md`](../../docs/annotations/SPEC.md) (branch `docs/annotation-spec`), referred to below as **the annotation SPEC**. This document does not restate it.

Language rule: everything outside the books is in English (site chrome, labels, `aria-label`s, messages, comments, documentation, YAML keys and descriptions). Book content (chapters, glossaries, titles, callout labels) stays in the book language (French) and is never translated by the reader.

## 1. Goals

1. One renderer, `render(md) → { html, sourceMap }`, shared by the static site and the reading view of the annotation tool.
2. Every displayed character of an annotatable block maps back to a character of the `.md` source, so annotations anchor to the Markdown (annotation SPEC §5.2).
3. A static site on GitHub Pages: per-book contents, sidebar, previous / next, breadcrumb, glossary tooltips, cross-reference links, full-text search, light and dark themes.
4. Nothing is written to the chapters. Generated files are limited to the glossary page (from `glossary.yml`) and the initial configuration files (`init-*`).

## 2. Architecture

| Layer | Location | Technology | Role |
|---|---|---|---|
| Renderer | `src/render.ts`, `src/sourcemap.ts`, `src/text.ts` | unified (remark-parse, remark-gfm, remark-rehype, custom hast transforms, rehype-stringify), github-slugger | Pure function, no disk access, runs in Node and the browser |
| Loaders | `src/books.ts`, `src/glossary.ts`, `src/categories.ts` | yaml | Read the configuration files of section 4 |
| Site model | `src/site/model.ts` | — | `buildSiteModel({ root, base, repo, branch })`: renders every written piece once, computes URLs, previous / next, navigation tree, tooltip data, categories, statistics and broken cross-references. Framework-free, cached per options |
| Site | `web/` (Astro `srcDir`), `astro.config.mjs` | Astro 7 (static output), React 19 islands, Tailwind CSS 4, shadcn/ui (Radix), Pagefind, Mermaid | Pages, endpoints, chrome |
| Annotation helpers | `client/anchor.js`, `/assets/sourcemap.js` | Plain ES modules | DOM range ↔ block offsets ↔ source range |
| CLI | `src/cli/*.ts` | Node ≥ 22.18 (type stripping) | `check`, `report`, `gen-glossary`, `init-books`, `init-glossary` |

### 2.1 Why Astro with React islands

- The chapter HTML is static and must stay byte-identical to the output of `render()`: the source map counts the `textContent` of its blocks. Astro injects it with `set:html` and never hydrates it. A React single-page app would render the article through React, which risks touching the annotatable markup and needs client-side routing on GitHub Pages.
- Only the chrome needs interactivity, and shadcn/ui components are React: Astro hydrates them as islands (`client:load`, `client:idle`).
- Astro produces a plain static `dist/` with a configurable `base`, which GitHub Pages serves as is. shadcn/ui supports Astro officially (`components.json`, `@/` alias).

### 2.2 Components

shadcn/ui components live in `web/components/ui/` and are added with the shadcn CLI (`npx shadcn add <name>`, configuration in `components.json`, style `radix-nova`, base color neutral). The reader chrome in `web/components/reader/` composes them:

| Component | shadcn/ui parts | Hydration | Behaviour |
|---|---|---|---|
| `SiteHeader` | Sheet, Button, ScrollArea | `client:load` | Sticky header: menu button (below `lg`) opening a left Sheet with `NavTree`, site title, `SearchDialog`, `ThemeToggle` |
| `SideNav` | ScrollArea | `client:load` | Desktop sidebar (`lg` and up), sticky, scrolls the current item into view |
| `NavTree` | Collapsible | (inside the above) | Books › parts › pieces. The current book and part start open; the current page has `aria-current="page"` and an accent background; planned pieces are greyed, not links, labelled "planned". Titles carry `lang` of the book |
| `ThemeToggle` | DropdownMenu, Button | `client:load` | Light / Dark / System, see section 8 |
| `SearchDialog` | Command (cmdk) in CommandDialog, Button | `client:load` | `Ctrl K` / `⌘ K` or the header button; loads `<base>pagefind/pagefind.js` on first open; results show title, book and excerpt; "not available" message when the index is missing |
| `SiteBreadcrumb` | Breadcrumb | static | Books › book › part › piece |
| `Pager` | Button (`asChild`, outline) | static | Previous / next with the target piece title, at the top and bottom of each page; Contents link at the ends of a book |
| `GlossaryPopover` | Popover with a virtual anchor | `client:idle` | Tooltip for `a.gloss` links, see section 6.4 |

Layout: `web/layouts/Reader.astro`. Pages: `web/pages/index.astro` (home, from the root `README.md`), `web/pages/[book]/index.astro` (book home, from the book `README.md`, "Start reading" button), `web/pages/[book]/[chapter]/index.astro` (a piece).

### 2.3 Page structure

```html
<html lang="en">                       <!-- chrome language -->
  <head> … inline theme script (section 8) … </head>
  <body data-base data-book data-chapter>
    <header>…</header>  <aside>…</aside>
    <main id="content">
      <nav aria-label="Breadcrumb">…</nav>  <nav class="pager">…</nav>
      <article id="text" lang="fr" data-annotatable data-source="<book>/<file>.md"
               data-book data-chapter data-pagefind-body class="reader-prose prose …">
        … output of render(), unchanged …
      </article>
      <nav class="pager">…</nav>  <footer>View source on GitHub · Source map</footer>
    </main>
  </body>
</html>
```

Book content inside the chrome (titles in the navigation, breadcrumb, pager, search results, tooltips) carries `lang` of the book.

### 2.4 Endpoints

| URL (under the base path) | Content |
|---|---|
| `<book>/<piece>/page.json` | `{ book, chapter, source, title, headings, sourceMap }` |
| `<book>/glossary.json` | Tooltip data: `{ [entryId]: { term, en, definition, introduced, url, def: { url, title } \| null, see } }` (HTML strings) |
| `<book>/categories.json` | Resolved annotation categories of the book (section 4.6) |
| `assets/sourcemap.js` | `src/sourcemap.ts` with types stripped (`node:module` `stripTypeScriptTypes`) |
| `assets/anchor.js` | `client/anchor.js` |
| `pagefind/` | Search index (`pagefind --site dist --force-language fr`, only `[data-pagefind-body]`) |

## 3. URLs

- Base path: `READER_BASE` (default `/ai-generated-books/`), site origin `READER_SITE` (default `https://jrcligny.github.io`). Trailing slashes always, one `index.html` per directory.
- Home `/`, book `/<book>/`, piece `/<book>/<id>/` where `<id>` is the piece id of `book.yml`. Default ids, by role: `preface`, `part-1` (part opening), `chapter-4`, `conclusion`, `appendix-a`, `glossary`, else the slug of the title.
- An id is the URL: renaming it changes the URL; renaming a file does not (add the former name to `aliases`).
- Links between Markdown files (`NN-x.md#anchor`, including former names in `aliases`) are rewritten to the absolute page URL. Links to other repository files (`STYLE.md`, `PLAN.md`) go to `https://github.com/<repo>/blob/<branch>/<path>`. External links are kept.
- Heading anchors are those of github.com (github-slugger, duplicates suffixed `-1`, `-2`). Caption anchors: `#figure-2-1`, `#table-7-1`, `#example-3-1` (section 6.5).

## 4. Configuration files

All files are YAML. Keys and comments are in English; titles, terms and labels of the books stay in French. Unknown keys are ignored.

### 4.1 `books.yml` (repository root)

```yaml
books:
  - id: fondamentaux-machine-learning   # URL segment, stable
    title: Fondamentaux du Machine Learning
    lang: fr                            # BCP 47; default fr
    status: in-progress                 # complete | in-progress
    dir: fondamentaux-machine-learning  # folder, relative to the root
    style: STYLE.md                     # optional, style guide of the book
```

When absent: every folder with a `README.md` and `NN-*.md` files is a book (`init-books` writes the file).

### 4.2 `<book>/book.yml`

```yaml
caption_style: dot          # dot ("Figure 2-1. Title") | dash ("Figure 2-1 — Title")
parts:
  - id: front-matter        # front-matter | part-N | back-matter | planned
    title: null             # section title from the README (book language); null for front matter
    chapters:
      - id: chapter-2       # URL slug (section 3)
        file: 03-ch02.md    # relative to the book folder (future name when planned)
        number: 2           # chapter: integer; part: integer; appendix: letter
        title: "Chapitre 2. La régression linéaire : une somme pondérée"
        status: written     # written | planned
        aliases: []         # former file names
```

When absent: the structure is read from the book `README.md` (contents lists, and the « À venir » table for planned pieces, placed before the back matter). `npm run check` fails when `book.yml` and the README disagree on the sequence of pieces (file, title, status), when a `written` file is missing, on an invalid status, or on duplicate ids. `id` and `aliases` are free.

### 4.3 `<book>/glossary.yml`

Source of truth of the glossary. The glossary page (`file`) is generated from it by `npm run gen-glossary`; `npm run check` fails when they differ.

```yaml
schema: 1
file: 25-glossaire.md         # generated page
preamble: |                   # Markdown before the table (title, introduction, caption)
header: [Terme français, Terme anglais, Définition, Chapitre]
entries:
  - id: définition-doutil     # slug of the term; anchor on the glossary page
    term: définition d'outil  # table columns, raw Markdown, book language
    en: "*tool definition*"
    definition: Nom, description et paramètres d'un outil…
    introduced: chap. 4
    forms: [définitions d'outils]   # variants matched in the text (plain text)
    aliases: []                     # other names, matched case-sensitively
    case_sensitive: false           # true for acronyms and proper nouns
    link: auto                      # auto | first | never
    see: null                       # "→ voir" redirect: id of the target entry
postamble: |                  # Markdown after the table (notes, English-French index)
```

`init-glossary` filled `forms` with the plurals actually used in the book, `case_sensitive` for acronyms, `see` for « → voir » rows, and `link: first` for very common words (modèle, agent, outil, contexte, tour, cycle, exemple, variable, lot, cible, guide, prédiction, coût).

### 4.4 `<book>/reader.yml` (optional)

```yaml
glossary_link_density: chapter   # chapter | section | all | none
crossrefs: true                  # link textual cross-references
callouts:                        # bold callout label (book language) → type; merged with the defaults
  Point clé: key
```

Default callouts: `Point clé` → key, `Attention` / `Warning` → warning, `Note` → note, `Tip` → tip, `Sur le terrain` → field, `Pour aller plus loin` → further, `Zone d'incertitude` / `Attention — Zone d'incertitude` → uncertain, `Encadré` → sidebar.

### 4.5 `annotations/categories.base.yml`

Base annotation categories. Fields, base list and rules: annotation SPEC §6.1. Summary of the fields as read by `src/categories.ts`:

| Field | Required | Rule |
|---|---|---|
| `id` | yes | `^[a-z][a-z0-9_]*$`, English, stable |
| `label` | yes | English label shown in the UI |
| `label_fr` | no | French label |
| `color` | yes | Hex color |
| `default_action` | yes | Action of annotation SPEC §6.2 |
| `description` | no | When to use the category, in English |
| `deprecated` | no | `true`: valid for existing events, refused for new `created` events |

### 4.6 `<book>/annotation-categories.yml` (optional)

```yaml
extends: base            # base | none
add:
  - { id: math, label: Formula or calculation, label_fr: Formule ou calcul, color: "#4f46e5", default_action: verify }
remove: [cut]
override:
  style: { label: O'Reilly style }
```

`resolveCategories(base, book)`:

1. Start from the base list, or an empty list with `extends: none`. Any other `extends` value is an error.
2. `remove`: unknown id → error; `structure`, `fact_check` or `example` → error (protected, `PROTECTED_CATEGORIES`).
3. `override`: any field except `id`; unknown or removed id → error.
4. `add`: needs `id`, `label`, `color`, `default_action`; invalid or existing id → error.
5. The result must contain `structure`, `fact_check` and `example` (with `extends: none`, add them back).

`getCategories(bookId, root)` returns the resolved list; without the book file, the base list. Current per-book additions (proposals): `workshop` (construire-agent-conversationnel), `listing` (construire-coding-agent), `math` (fondamentaux-machine-learning).

## 5. Source map

### 5.1 Source normalisation

`normalizeSource(md)`: CRLF and CR → LF, then Unicode NFC. All positions refer to the normalised source. The rendering never changes the source text.

### 5.2 Blocks

- Annotatable blocks are the leaf blocks: `p`, `h1`–`h6`, `td`, `th`, `pre`, and `span.li-text` wrapping the inline content of a list item (nested lists stay outside it). Blocks never nest.
- Each block carries `data-sid="b<N>"` (unique in the page) and `data-src="<start>-<end>"` (UTF-16 range of the block in the source).
- Elements added by the renderer (heading anchor links, Mermaid SVG container) carry `data-generated` and contain no text inside a block. Glossary links and cross-references wrap source text without changing it. CSS adds no generated content inside blocks.

### 5.3 Format

```jsonc
{
  "version": 1,
  "source": "<book>/<file>.md",
  "unit": "utf16",
  "length": 18234,                       // length of the normalised source
  "blocks": [
    { "sid": "b12", "tag": "p", "start": 2100, "end": 2480, "length": 371,
      "runs": [[0, 2100, 55], [55, 2156, 20]] }   // [offset in block textContent, source start, length]
  ]
}
```

Invariant (tested on every page, before and after the Astro build): for every run `[o, s, l]` of a block, `block.textContent.slice(o, o + l) === source.slice(s, s + l)`, and `block.textContent.length === length`. Text without a run (decoded entities, escapes, collapsed whitespace) maps to no source position.

### 5.4 Conversions

- `renderedRangeToSource(map, source, startSid, startOffset, endSid, endOffset)` → `{ start, end, startCp, endCp, exact }`: UTF-16 and code point positions (annotation SPEC §5.2 counts code points) and the quote read from the source. A selection across emphasis includes the Markdown markers.
- `sourceRangeToRendered(map, start, end)` → `[{ sid, start, end }]`, to highlight an annotation.
- `client/anchor.js`: `rangeToBlockOffsets(range)`, `blockOffsetsToRange(root, sid, start, end)`, `pointToBlockOffset(node, offset)`.

## 6. Rendering rules

### 6.1 Markdown

CommonMark + GFM (tables, strikethrough, autolinks, task lists). No raw HTML is rendered from the chapters.

### 6.2 Glossary links

- Matching is done per text node, outside headings, code, existing links, captions, Mermaid sources and the glossary page itself.
- The longest match wins (« grand modèle de langage » over « modèle »), without overlaps or nested links.
- No-break spaces, thin spaces and straight or curly apostrophes are equivalent. Case is ignored unless `case_sensitive`; aliases are always case-sensitive. Accents count. Word boundaries are Unicode letters, digits, `_` and the hyphen: « Meta-Harness » does not contain « harness ».
- Density (`glossary_link_density`): `chapter` (default) links the first occurrence of each entry per page; `section` once per H2 section; `all` every occurrence; `none` disables links. Entry policy: `link: first` links only the first occurrence in the book (in reading order); `link: never` never links.
- `see: <id>`: occurrences link to the target entry.

### 6.3 Definitions

A term defined in the text as `**term** (*english*)` or `*term* (*english*)` gets the anchor `def-<id>` (highlighted when targeted). The tooltip links to this definition ("Defined in") and to the glossary entry.

### 6.4 Tooltips

- One shared Popover (`#gloss-tip`, `role="tooltip"`) anchored virtually on the hovered or focused `a.gloss`; the link itself stays plain HTML in the article.
- Opens on hover and keyboard focus (the link gets `aria-describedby="gloss-tip"`), closes on leave, blur or `Escape`. On touch screens, the first tap opens it, the second follows the link. Without JavaScript, the link leads to the glossary entry.
- Content: term (book language), English term, definition, "Glossary entry", "Defined in: …", "Introduced: …".

### 6.5 Captions

A paragraph made only of an emphasised `Figure|Tableau|Exemple <key>. Title` (or `— Title` with `caption_style: dash`) gets `class="caption caption-<figure|table|example>"` and the id `<figure|table|example>-<key>` in lower case (`table-g-1`).

### 6.6 Textual cross-references

Recognised in the book language and linked when the target piece is written; otherwise left as text:

| Text | Query | Target |
|---|---|---|
| « Chapitre 4 », « chap. 4 », « chapitres 7 et 8 » (lists with `,`, `et`, `à`, `ou`) | `chapter:4` | page of chapter 4 |
| « Figure 2-1 », « Tableau 7-1 », « Exemple 3-1 » | `figure:2-1` … | chapter page + caption anchor; prefix `G` → glossary page, a letter → appendix |
| « partie II » | `part:2` | part opening page |
| « annexe A » | `appendix:a` | appendix page |

A cross-reference inside the current page links to the anchor only. `npm run build` fails if any cross-reference points to a missing anchor.

### 6.7 Callouts

A blockquote whose first paragraph starts with a known bold label (section 4.4, exact or prefix match) gets `class="callout callout-<type>"`.

### 6.8 Mermaid

A ```` ```mermaid ```` block renders as `<div class="mermaid-block"><pre class="mermaid-src" data-sid …>source</pre><div class="mermaid-svg" data-generated></div></div>`. The browser draws the SVG in the generated container (Mermaid, `securityLevel: strict`), hides the source and adds a "Show diagram source" button. The source stays the annotatable block.

## 7. Search

Pagefind indexes only `article[data-pagefind-body]` (book text), with `--force-language fr` because the chrome is English but the content French. Metadata: `title`, `book`. The index is built after Astro (`npm run build`).

## 8. Themes

- Tokens: shadcn/ui CSS variables (oklch) in `web/styles/global.css`, `:root` for light and `.dark` for dark; Tailwind `dark:` variant bound to `.dark`. Reader content styles (`.reader-prose`: links, glossary links, definitions, captions, callouts, Mermaid) have variables for both themes. Typography: `@tailwindcss/typography` (`prose`, `dark:prose-invert`).
- Choice: `localStorage["reader-theme"]` = `light` | `dark`; absent = System (follows `prefers-color-scheme` live).
- No flash: an inline script in `<head>` reads the choice before first paint and sets `class="dark"` and `color-scheme` on `<html>`.
- `ThemeToggle` updates the class, `color-scheme` and storage, then dispatches `reader:themechange` (`detail: { dark }`). Mermaid redraws its diagrams with the `dark` or `default` theme on that event. Tooltips, dialogs and menus use the theme tokens.

## 9. Checks and CI

| Command | Fails when |
|---|---|
| `npm run check [-- --base <ref>]` | README ↔ `book.yml` mismatch (4.2); glossary page ≠ generation from `glossary.yml`; invalid category file or missing protected category (4.6); a `created` event of `<book>/.annotations/*.jsonl` whose top-level `category` is not in the book's resolved list; with `--base` (or `READER_BASE_REF`), a `created` event added since `<ref>` (lines absent from the multiset of lines at `<ref>`) whose category is `deprecated` |
| `npm test` | Unit tests: renderer, glossary, source map fidelity on every page, configuration, categories, site model |
| `npm run build` | A cross-reference points to a missing anchor; Astro or Pagefind error |
| `npm run test:dist` | Post-build: `lang` attributes, inline theme script, every `data-sid` block of every page matches `page.json` against the normalised source, pager and navigation markup, endpoints and search index present |

Only the top-level `category` of `created` events is read, as defined by the annotation event schema; other event types are not checked for categories. The other steps of annotation SPEC §10.2 (schema, format, append-only, consistency, SHA, re-anchoring, scope guard) belong to the `annot` tool, not to the reader.

Workflow: `ci/reader.yml` (to copy into `.github/workflows/`, see README "Publishing"). It runs on pull requests and pushes to `main`, checks out with full history, passes the merge base (pull request) or the previous commit (push) to `check --base`, then runs `test`, `build` and `test:dist`, and deploys `dist/` to GitHub Pages from `main`.

## 10. Accessibility

Skip link to `#content`; landmarks (`header`, `nav` "Books and chapters", breadcrumb, `nav` "Previous and next pages", `main`, `article`); `aria-current="page"` in the navigation; icon buttons have English `aria-label`s ("Open navigation", "Change theme", "Search the books"); Radix handles focus trapping in the Sheet, dialog and menus; heading anchors are labelled "Link to section: …".

## 11. Limits

- A glossary term split by a Markdown marker is not recognised (matching is per text node).
- Plurals are those of `forms`; no stemming.
- Decoded entities and escapes have no source position (coverage > 99 %, not 100 %).
- Mermaid diagram text is annotated on the diagram source, not in the SVG.
