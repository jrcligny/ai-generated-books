# Review annotations: specification

Status: draft, schema version `1.0`. Nothing in the annotation pipeline is implemented yet, except what `tools/reader` provides (branch `feat/reader`, PR #22): the reading view, the source map, the category loader and the category checks. This document defines the format, the rules and the checks that the tooling and CI must follow.

Language: this specification, the JSON Schema and all technical documentation are in English. The books stay in French, so quoted text (`exact`, `prefix`, `suffix`) is French. Annotation comments (`body`, `acceptance_criteria`, `suggested_text`, thread replies) are editorial content and may be written in French.

Related files:

- [`annotation-event.schema.json`](annotation-event.schema.json): JSON Schema (draft 2020-12) for one journal line
- [`example.jsonl`](example.jsonl): sample journal on Chapter 2 of *Fondamentaux du Machine Learning*
- [`../../annotations/categories.base.yml`](../../annotations/categories.base.yml): base list of annotation categories (on `feat/reader`)
- [`../../tools/reader/SPEC.md`](../../tools/reader/SPEC.md): specification of the reader (renderer, source map, site URLs, endpoints, checks), on `feat/reader`
- [`../../tools/reader/README.md`](../../tools/reader/README.md): reader commands and usage, on `feat/reader`

## 1. Purpose

The books in this repository are AI-generated. Human review produces remarks on style, clarity, depth and structure. This system records them so that:

1. Each remark stays attached to the **passage** it targets, not to a line number, so that an edit elsewhere in the file neither moves nor invalidates it.
2. Remarks are stored as **JSONL**, versioned alongside the chapters.
3. Each remark carries a **category** from the book's closed list of categories (section 6.1).
4. A resolved remark records the **SHA of the commit** that addresses it.
5. Whenever a chapter changes, a **CI check** verifies that the remarks still open point to valid text.
6. If the passage of an unresolved annotation has been rewritten, a **human** is asked whether to keep, modify or resolve the annotation (section 9.7). CI lists the cases and blocks the merge until every one has been triaged; it never decides on its own.
7. Open remarks can be handed as-is to an AI that rewrites the text, then verified, without the AI editing outside the annotated passages.

### 1.1 Out of scope

- The code of the annotation tool and of the workflow: this spec fixes their behavior, with pseudo-code where useful.
- The look and feel of the reading view (shadcn/ui, light and dark themes): see [`tools/reader/SPEC.md`](../../tools/reader/SPEC.md).

## 2. Glossary

| Term | Meaning |
|---|---|
| Source | Markdown file of a chapter, e.g. `fondamentaux-machine-learning/03-ch02.md` |
| Annotation | One review remark, identified by a ULID, with its target, category and comment thread |
| Event | One journal line: creation, comment, re-anchoring, status change, resolution, reopening |
| Journal | Append-only JSONL file holding events |
| Projection | Current state of an annotation, computed by replaying its events |
| Anchor | What ties an annotation to its text: exact quote, context, indicative position, heading path, `base_sha` |
| `base_sha` | Commit at which the anchor was last placed or re-anchored |
| Batch | Set of annotations sent together to the AI for one rewrite |
| Zone | The Markdown extent used to detect a rewrite: for a passage, the enclosing block or blocks; for a section, chapter or book, the identity of that target (heading path, file, book), not its body (section 9.7) |
| Triage | Human choice, on an unresolved annotation whose passage changed, to keep, modify or resolve it (section 9.7) |
| Resolved category list | Categories available in one book: the base list modified by the book's file (section 6.1) |

## 3. File layout

```text
annotations/
  categories.base.yml          ← base category list shared by all books
<book>/
  02-ch01.md
  03-ch02.md
  STYLE.md
  annotation-categories.yml    ← per-book changes to the base list (optional)
  .annotations/
    02-ch01.jsonl              ← annotations whose targets are in 02-ch01.md
    03-ch02.jsonl
    _book.jsonl                ← book and cross_chapter scopes
docs/annotations/
  SPEC.md
  annotation-event.schema.json
.gitattributes                  ← **/.annotations/*.jsonl merge=union
.github/workflows/annotations.yml
```

### 3.1 One journal per chapter

Decision: **one JSONL file per source file**, with the same base name, in a `.annotations/` folder at the root of the book. The `book` and `cross_chapter` scopes go to `<book>/.annotations/_book.jsonl`.

Rationale:

- Merge conflicts happen when two branches append lines to the end of the same file. One journal per chapter limits this to branches that review the same chapter. One journal per book would conflict as soon as two chapters of the same book are reviewed in parallel.
- CI only reads the journals of modified sources. The cost of the check follows the size of the diff, not the size of the book.
- The journal sits next to its chapter and moves with it (section 9.6).
- The folder name starts with a dot so it does not show up in chapter listings or in tools that walk `*.md`.

One file per annotation would remove all conflicts, but would scatter thousands of small files and make human reading painful. It is not retained.

### 3.2 Conflict-free merges

Since the journal is append-only, both sides of a conflict must always be kept. The repository declares Git's built-in `union` merge driver:

```gitattributes
**/.annotations/*.jsonl merge=union
```

With `union`, Git keeps the lines of both branches without conflict markers. Line order is then no longer chronological. This has no effect, because the projection sorts events by `event_id` (section 7.3). The append-only check (section 10.3) is designed to tolerate this interleaving.

> **Warning**
>
> `merge=union` does not apply to merges made in the GitHub web interface, which refuses conflicts. A pull request that conflicts on a journal is updated locally (`git merge main`) or through the tool (`annot sync`), which applies the same rule.

## 4. Journal format

### 4.1 Line rules

1. One line = one event = one JSON object, terminated by `\n`.
2. UTF-8 encoding, no BOM, non-ASCII characters written as-is (no `\u00e9` escapes).
3. Keys sorted lexicographically at every level, compact separators (`,` and `:` without spaces). Each event therefore has exactly one serialization: two tools produce the same bytes for the same event.
4. No blank line, no comment.
5. **No existing line is ever modified or deleted.** Fixing a mistake means appending an event. CI enforces this (section 10.3).
6. Every line validates against [`annotation-event.schema.json`](annotation-event.schema.json).

Humans do not write these lines by hand: the tool produces them (section 13). Rule 5 applies to every author. The events that CI or the tool append on their own (`reanchored`, `resolution_recorded`) are appends too.

### 4.2 Common envelope

| Field | Type | Rule |
|---|---|---|
| `schema_version` | `"1.0"` | Schema version. An incompatible change bumps the major version. |
| `event_id` | ULID | Unique in the repository, monotonic per author. Provides a total order. |
| `annotation_id` | ULID | Annotation concerned. For `created`, equal to `event_id`. |
| `type` | enum | `created`, `commented`, `reanchored`, `status_changed`, `resolved`, `reopened`, `resolution_recorded`, `triaged` |
| `ts` | date-time | RFC 3339 in UTC (`Z`). Informational: `event_id` defines the order. |
| `actor` | object | `{kind: human|ai|ci, id, model?}`. `model` is required when `kind = ai`. |

### 4.3 Event types

| Type | Written by | Specific fields |
|---|---|---|
| `created` | Human or AI | `base_sha`, `scope`, `target` or `targets`, `category`, `action`, `severity`, `body`, and optionally `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`, `supersedes` |
| `commented` | Human or AI | `body`, and optionally `reply_to` (event_id), `verdict`, `batch_id`, `commit_sha` |
| `reanchored` | CI, tool or human | `base_sha`, `anchor_state` (`exact`, `drifted`, `orphaned`), `method`, `score`, `target` (except `orphaned`), `previous_base_sha`, `needs_triage`, `surrounding`, `triage_skip`, `target_index` (cross_chapter) |
| `status_changed` | Tool or human | `from`, `to` (`open`, `in_progress`), `reason`, `batch_id` |
| `resolved` | **Human** | `resolution_type`, `resolved_in_sha` (SHA or `pending`), `pr`, `duplicate_of`, `note` |
| `reopened` | Human | `reason` |
| `resolution_recorded` | CI | `resolved_event_id`, `resolved_in_sha`, `method`, `pr` |
| `triaged` | **Human** | `decision` (`keep`, `modify`, `resolve`); for `keep` and `modify`, `base_sha` and (for `keep`, always) `target`; for `modify`, any of `body`, `category`, `action`, `severity`, `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`; for `resolve`, the same fields as `resolved` |

`resolution_recorded` records the SHA of a resolution made before merge (section 8).

A `triaged` event with `decision: modify` may change `category`, `action`, `severity` or `body` of an annotation that needs triage (section 9.7). There is still no general recategorize event outside triage (question 8 in section 14).

## 5. Anchoring

### 5.1 Principle

Anchoring follows the [W3C Web Annotation](https://www.w3.org/TR/annotation-model/#selectors) model, the one Hypothesis uses. The quote is authoritative. The position is only a hint.

- `TextQuoteSelector`: `exact` (the passage), `prefix` and `suffix` (context of **32 code points** on each side, fewer at the edges of the file)
- `TextPositionSelector`: `start`, `end` (exclusive), indicative
- `heading_path`: enclosing headings, from `#` to the deepest, plain text without the hash signs
- `base_sha`: commit at which these values are exact

No line number is stored. A line added above shifts the positions, but the quote can still be found and CI updates the positions.

### 5.2 Reference text and capture from the rendered view

All positions and quotes refer to the **raw Markdown source** (not to the rendered HTML), after normalization:

1. UTF-8 decoding
2. Line endings converted to `\n`
3. Unicode NFC normalization

This is `normalizeSource` in `tools/reader/src/text.ts`. Positions are counted in **Unicode code points** (Python string indices).

Annotations are captured in the reading view of `tools/reader`, which renders the same HTML as the published site. The selection never produces an anchor on the HTML:

1. Each page ships a `page.json` with `{ book, chapter, source, title, headings, sourceMap }`, at `/<book>/<piece>/page.json` under the site base path, where `<piece>` is the piece id of `<book>/book.yml`: `preface`, `part-1`, `chapter-2`, `conclusion`, `appendix-a`, `glossary` (reader SPEC §2.4 and §3). For example, Chapter 2 of *Fondamentaux du Machine Learning* is `/ai-generated-books/fondamentaux-machine-learning/chapter-2/page.json`. Each leaf block of the HTML carries `data-sid`. The source map links each rendered character to a source character, in **UTF-16 code units** (`"unit": "utf16"`).
2. The DOM selection is converted with `rangeToBlockOffsets` (`client/anchor.js`, served as `/assets/anchor.js`) into block offsets, then with `renderedRangeToSource` (`src/sourcemap.ts`, served as `/assets/sourcemap.js`) into a source range.
3. `renderedRangeToSource` returns both units: `start` and `end` in UTF-16, `startCp` and `endCp` in code points, and `exact` read from the source. The journal stores **`startCp` and `endCp`**. `prefix` and `suffix` are read from the normalized source, never from the DOM.
4. To highlight an existing annotation, the tool converts its code-point positions back to UTF-16, then calls `sourceRangeToRendered`.

The conversion is mandatory even though the books contain no character outside the Basic Multilingual Plane today, where both units coincide. A quote that crosses emphasis contains the Markdown marks (`*term*`), like the source. Mermaid diagrams are annotated on their source (`pre.mermaid-src`), not in the SVG.

The `heading_path` ignores `#` lines inside fenced code blocks (```` ``` ````), including Mermaid blocks.

### 5.3 Quote length

- `exact` has at least 12 code points, or else non-empty `prefix` and `suffix`. The tool automatically extends a single-word selection.
- `exact` has at most 2,000 code points. Beyond that, the remark targets a section: `scope = section`.

### 5.4 Scopes

| `scope` | Target | Journal | Use |
|---|---|---|---|
| `passage` | `target`: `kind: passage`, `source`, `selector` | The source's | A sentence, a paragraph, a block |
| `section` | `target`: `kind: section`, `source`, `heading_path` | The source's | "This section lacks an example" |
| `chapter` | `target`: `kind: chapter`, `source` | The source's | "The chapter rushes to the closed form" |
| `book` | `target`: `kind: book`, `book` | `_book.jsonl` | "The book never explains why scikit-learn" |
| `cross_chapter` | `targets`: list of at least two passage, section or chapter targets | `_book.jsonl` | "The concept is used in Ch. 3, defined in Ch. 5" |

A depth remark must not be forced onto an arbitrary passage: choose the narrowest scope that stays honest.

## 6. Taxonomy

### 6.1 Categories: a closed list per book

Each book has its own closed list of categories, built from a shared base. The list lives in configuration files, not in the JSON Schema: adding a category is **not** a schema change. The schema only checks the shape of a category id (`^[a-z][a-z0-9_]*$`). CI checks that the id belongs to the book's resolved list (section 10.2).

#### Base list

`annotations/categories.base.yml`:

```yaml
categories:
  - id: clarify
    label: Clarify
    label_fr: À éclaircir
    color: "#2563eb"
    default_action: rewrite
    description: The target reader does not understand; opaque metaphor, logical leap
```

| Field | Required | Rule |
|---|---|---|
| `id` | Yes | `^[a-z][a-z0-9_]*$`, English, stable. Stored in the journal. |
| `label` | Yes | English label shown in the UI |
| `label_fr` | No | French label, for prompts and French-speaking reviewers |
| `color` | Yes | Hex color used to highlight the passage |
| `default_action` | Yes | One of the actions of section 6.2, preselected in the capture form |
| `description` | No | When to use the category, in English. Shown as help in the UI and passed to the AI. |
| `deprecated` | No | `true`: kept for existing events, refused for new annotations |

Base categories:

| `id` | `label` | `label_fr` | When | Removable |
|---|---|---|---|---|
| `style` | Style | Style | Voice, register, typography, agreement, a `STYLE.md` rule | Yes |
| `clarify` | Clarify | À éclaircir | The target reader does not understand; opaque metaphor, logical leap | Yes |
| `deepen` | Deepen | Approfondir | Correct but too short; the "why" or a limit is missing | Yes |
| `cut` | Cut | Couper | Redundant, off topic, filler | Yes |
| `fact_check` | Fact check | Vérifier un fait | Doubtful number, quote, code output or reference | **No** |
| `consistency` | Inconsistency | Incohérence | Contradicts another passage, another chapter or the glossary | Yes |
| `structure` | Structure | Structure | Order of ideas, sectioning, placement of a callout | **No** |
| `example` | Missing example | Manque d'exemple | Abstract notion without an example, figure or exercise | **No** |
| `terminology` | Terminology | Terminologie | Poorly chosen term, undefined, missing from the glossary | Yes |

`structure`, `fact_check` and `example` cannot be removed: the scope guard (section 11.7) relies on them to allow edits to headings, code blocks and Mermaid diagrams. A book may relabel them with `override`, not remove them.

#### Per-book file

`<book>/annotation-categories.yml` (optional; without it, the book uses the base list as-is):

```yaml
extends: base            # or none
add:
  - id: math
    label: Formula or calculation
    label_fr: Formule ou calcul
    color: "#4f46e5"
    default_action: verify
    description: Wrong or badly written formula, hand calculation that does not add up, unit
remove: [cut]
override:
  style: { label: O'Reilly style }
```

Resolution, as implemented by `resolveCategories` in `tools/reader/src/categories.ts`:

1. Start from the base list, or from an empty list if `extends: none`.
2. Apply `remove`. Removing an unknown id is an error.
3. Apply `override` (any field except `id`). Overriding an unknown or removed id is an error.
4. Append `add`. Adding an existing id is an error. Each added category needs `id`, `label`, `color` and `default_action`.
5. The resolved list must contain `structure`, `fact_check` and `example`. With `extends: none`, the book must add them back.

The site publishes each resolved list at `/<book>/categories.json` (for example `/ai-generated-books/construire-coding-agent/categories.json`), `deprecated` flag included. The capture form will read it: the form does not exist yet (section 14, question 1).

#### Retiring a category

The journal cannot be rewritten, so a category used by any event cannot simply disappear:

- Removing (or not re-adding after `extends: none`) a category that any event of the book's journals still uses makes the check **fail**.
- To stop using a category, set `deprecated: true` (through `override` for a base category). Existing events stay valid. A `created` event added after the change with that category makes the check fail (`npm run check -- --base <ref>`, section 10.2). The capture form, once built, must hide deprecated categories.

Current per-book additions on `feat/reader`, still proposals to be validated: `workshop` (*Construire un agent conversationnel*, gap between a chapter and the companion workshop repository), `listing` (*Construire un coding agent*, listing that does not run or does not match the text), `math` (*Fondamentaux du Machine Learning*, formula or calculation).

### 6.2 Expected actions

| `action` | What the AI does |
|---|---|
| `rewrite` | Rephrase the passage |
| `replace` | Apply `suggested_text` (required), possibly adjusted |
| `expand` | Add content at the same place |
| `condense` | Say the same thing in fewer words |
| `remove` | Remove the passage and reconnect the text |
| `add_example` | Add an example, figure or exercise at this place |
| `move` | Move the content (section scope or wider) |
| `verify` | Check, fix if needed, and explain |
| `decide` | No rewrite: a question for the author; the AI answers in the thread |

The category says **what is wrong**. The action says **what is expected**. They are kept separate so the prompt is deterministic. The action list is closed and part of the schema.

### 6.3 Severity

| `severity` | Meaning | Effect |
|---|---|---|
| `blocker` | Wrong or misleading | Must be resolved before publication |
| `major` | Clearly hinders understanding | Handled in the next batch |
| `minor` | Improves reading | Handled when a batch touches the area |
| `nit` | Detail | Grouped, never a batch on its own |

### 6.4 Optional fields

- `acceptance_criteria`: criterion the judge can check ("a reader with no linear algebra background understands why the inverse appears")
- `suggested_text`: proposed text, required with `action = replace`
- `style_rule`: the `STYLE.md` rule concerned, as `<book>/STYLE.md#<anchor>`, where the anchor is the GitHub slug of the heading (e.g. `fondamentaux-machine-learning/STYLE.md#listes`; the slug follows the French heading)
- `tags`: free kebab-case tags for sorting
- `supersedes`: annotation replaced by this one (re-creation after orphaning, section 9.6)

### 6.5 Provenance

Every event carries its `actor`. An annotation may be created by an AI reviewer (`kind: ai`, `model` set): it follows the same lifecycle, but only a human resolves it. The thread mixes humans and AI; `reply_to` answers a specific comment.

## 7. Lifecycle and projection

### 7.1 Three state dimensions

| Dimension | Values | Written by |
|---|---|---|
| `status` | `open`, `in_progress`, `resolved` | `created` (→ open), `status_changed`, `resolved`, `triaged` (resolve), `reopened` (→ open) |
| `anchor_state` | `exact`, `drifted`, `orphaned` | `created` (→ exact), `reanchored`, `triaged` (keep or modify → exact) |
| `triage` | `none`, `needed` | `created` (→ none), `reanchored` (`needs_triage` true → needed, false → none), `triaged` (→ none), `resolved` (→ none) |

Keeping `status` and `anchor_state` separate avoids losing "in progress" when an anchor drifts, and the reverse. `triage` is a third dimension so a passage change can demand a human decision without closing the remark or inventing a fourth `status`.

### 7.2 Allowed transitions

| From | Event | To |
|---|---|---|
| `open` | `status_changed` | `in_progress` |
| `in_progress` | `status_changed` | `open` |
| `open` or `in_progress` | `resolved` | `resolved` |
| `open` or `in_progress` | `triaged` with `decision: resolve` | `resolved` |
| `resolved` | `reopened` | `open` |

Triage dimension:

| From | Event | To |
|---|---|---|
| `none` | `reanchored` with `needs_triage: true` | `needed` |
| `needed` or `none` | `reanchored` with `needs_triage: false` | `none` |
| `needed` | `triaged` with `decision: keep` or `modify` | `none` (status unchanged; `anchor_state` becomes `exact`) |
| `needed` | `triaged` with `decision: resolve`, or `resolved` | `none`, and `status` becomes `resolved` |

- `resolved` and `triaged` are only accepted from a `human` actor. An AI comments and proposes; it does not close and it does not triage.
- `reopened` is only accepted on a `resolved` annotation, and sets `triage` to `none`.
- `status_changed` is only accepted if `from` equals the current status. It is rejected while `triage` is `needed` (the human must triage first).
- A `reanchored` on a `resolved` annotation is ignored by the projection and reported.
- A `triaged` event is only accepted when `triage` is `needed`. Confirming a drifted anchor that did not request triage (section 9.8) uses `reanchored` with `method: manual`.

### 7.3 Projection

```text
for each journal:
  events ← all lines, sorted by event_id
  for each event e, grouped by annotation_id:
    if e.type == created     : state ← new state(open, exact, none, target, base_sha)
    if e.type == commented   : state.thread.append(e)
    if e.type == reanchored  : if newer_anchor(e, state):
                                 state.target, state.base_sha, state.anchor_state ← e
                                 state.triage ← needed if e.needs_triage else none
    if e.type == status_changed : check state.triage == none and e.from == state.status ; state.status ← e.to
    if e.type == resolved    : state.status ← resolved ; state.triage ← none ; state.resolution ← e ; state.resolved_by ← e.actor
    if e.type == triaged     : check state.triage == needed and e.actor.kind == human
                               if e.decision in {keep, modify}:
                                 state.triage ← none ; state.anchor_state ← exact
                                 if e.target: state.target, state.base_sha ← e
                                 if e.decision == modify: apply any of body, category, action, severity, …
                               if e.decision == resolve:
                                 state.status ← resolved ; state.triage ← none ; state.resolution ← e ; state.resolved_by ← e.actor
    if e.type == reopened    : state.status ← open ; state.triage ← none ; state.resolution ← null
    if e.type == resolution_recorded : state.resolution.resolved_in_sha ← e.resolved_in_sha
```

`resolved_by` is not a stored field: it is the `actor` of the `resolved` event, or of the `triaged` event with `decision: resolve`.

### 7.4 Concurrency between branches

After a `union` merge, two branches may have appended conflicting events:

- **Two `reanchored`** for the same annotation: keep the one whose `base_sha` is the most recent ancestor of HEAD (`git merge-base --is-ancestor`). A `base_sha` missing from history (rewritten branch) is ignored. CI then appends a re-anchoring at HEAD, which settles it.
- **Two status changes**: `event_id` order applies. If a `status_changed` becomes invalid (its `from` no longer matches), the projection ignores it and CI emits a warning.
- **`resolved` and `commented`**: compatible; the comment joins the thread of a resolved annotation.
- **Two `triaged` events**, or a `triaged` and a `resolved`, for the same annotation: `event_id` order applies. The later decision wins, and CI emits a warning.


## 8. Resolution and commit SHA

### 8.1 The problem

We would like to record the resolution in the commit that fixes the text. But a commit's SHA is only known after the commit exists: it cannot be part of its own content. Moreover, this repository **squash-merges** its pull requests (as `main`'s history shows): branch commit SHAs disappear on merge. Referencing a branch commit would leave a SHA that cannot be found on `main`.

### 8.2 Chosen approach: `pending`, completed after merge

1. The fix is made on a branch (by the AI or by hand).
2. After reviewing the diff, the human resolves in the same pull request: a `resolved` event, or a `triaged` event with `decision: resolve` (section 9.7), with `resolved_in_sha: "pending"` and `pr: <number>`.
3. When merged into `main`, the post-merge job (section 10.6) finds each `pending` resolution in that push (`resolved`, or `triaged` with `decision: resolve`) and appends a `resolution_recorded` event with:
   - `method: pr_merge_commit`: the SHA of the pull request's merge commit (`merge_commit_sha` in the GitHub API), i.e. the squash commit that contains both the fix and the resolution
   - `method: blame` as a fallback (direct push to `main`, no pull request): the `main` commit that introduced the `resolved` or `triaged` line, found with `git blame` on the journal
4. The projection then exposes a real SHA. A `pending` resolution older than 7 days on `main` triggers a warning.

Why this approach: it works with any merge mode (squash, rebase, merge commit) and for a direct commit to `main`. The recorded SHA is always a `main` commit that contains both the fix and the decision. It asks no special discipline from the human.

### 8.3 When the SHA is known immediately

If the fix is already on `main` (fixed in an earlier pull request, or a resolution decided afterwards), the human sets `resolved_in_sha` directly to that `main` SHA. CI checks that it is an ancestor of `origin/main`.

### 8.4 Resolution types

| `resolution_type` | Meaning | `resolved_in_sha` points to |
|---|---|---|
| `fixed` | Fixed | The commit that contains the fix |
| `wontfix` | Declined, `note` required | The commit whose text was examined |
| `obsolete` | The passage is gone or the remark no longer applies | The commit where this was observed |
| `duplicate` | Duplicate, `duplicate_of` required | The current commit |

A `wontfix` annotation stays in the dataset (section 12): it is a useful negative signal.

## 9. Re-anchoring algorithm

### 9.1 When

For each `open` or `in_progress` annotation with a target in a source modified between its `base_sha` and HEAD. `resolved` annotations are not re-anchored.

### 9.2 Thresholds

| Parameter | Initial value | Role |
|---|---|---|
| `CONTEXT_LEN` | 32 code points | Length of `prefix` and `suffix` |
| `FUZZY_ACCEPT` | 0.75 | Minimum score for `drifted`; below it, `orphaned` |
| `SEARCH_WINDOW` | 2,000 code points | Fuzzy search window around the projected position |
| `RENAME_SIMILARITY` | 50% | Git rename detection threshold (`-M50%`) |
| `W_QUOTE`, `W_CONTEXT` | 0.7 and 0.3 | Weights of quote and context in the score |

The thresholds live in a configuration file (`docs/annotations/config.json`, to be created with the tool) and will be tuned on the first real cases.

### 9.3 Passage, step by step

Inputs: the anchor (`exact`, `prefix`, `suffix`, `start`, `end`, `heading_path`, `base_sha`), `old` = normalized source at `base_sha`, `new` = normalized source at HEAD.

1. **File.** Resolve the path at HEAD (section 9.6). If the file is deleted: `orphaned`, `method: deleted`. Stop.
2. **Shortcut.** If `old == new`: nothing to do. Stop.
3. **Position mapping.** Compute the character-level diff `old → new` with diff-match-patch (`diff_main`, then `diff_cleanupSemantic`). Map `start` and `end` with `diff_xIndex` to `start'` and `end'`. This is the character-level equivalent of a three-way merge: it follows what happened to the bytes around the quote, not to lines.
4. **Exact check.** If `new[start':end'] == exact`: `exact`, `method: exact`. Update positions, `prefix`, `suffix`, `heading_path`, `base_sha = HEAD`. Stop.
5. **Exact search.** List all occurrences of `exact` in `new`.
   - Exactly one: `exact`, `method: exact`.
   - Several: disambiguate (section 9.4); `method: disambiguated`.
   - Stop if found.
6. **Whitespace.** Redo step 5 on versions where every run of whitespace (spaces, line breaks, leading `> ` of Markdown quotes) is collapsed to one space, keeping a position map. Rewrapping a paragraph does not change its meaning: `exact`, `method: whitespace`, with `exact` updated to the new raw text. Stop if found.
7. **Fuzzy search.** In `new[start' − SEARCH_WINDOW : end' + SEARCH_WINDOW]`:
   - Find candidate starts with `match_main` on the first 32 code points of `exact` (the `Match_MaxBits` limit of diff-match-patch), and candidate ends on the last 32. Add the projected pair `(start', end')`.
   - For each candidate `[s, e)` whose length is between 0.5 and 2 times `len(exact)`:
     `score = W_QUOTE × sim(exact, new[s:e]) + W_CONTEXT × mean(sim(prefix, before), sim(suffix, after))`
     with `sim(a, b) = 1 − levenshtein(a, b) / max(len(a), len(b))`.
   - Best score ≥ `FUZZY_ACCEPT`: `drifted`, `method: fuzzy`, `score`, target = best candidate.
8. **Otherwise**: `orphaned`, no target.

Re-anchoring never turns `drifted` into `exact` by itself, whatever the score. Whether a result requests human triage depends on the scope (section 9.7): a rewritten passage does; a section, chapter or book does only when its identity changes, not when its body is edited. The human's `triaged` event is what promotes a drifted anchor to `exact` or closes the annotation. The only time a human confirms a drift with `reanchored` (`method: manual`) rather than `triaged` is when triage was not requested (section 9.8).

### 9.4 Duplicate quote

When `exact` occurs several times in `new`:

1. Keep the occurrences whose `prefix` and `suffix` match exactly.
2. If several or none remain, rank by `sim(prefix) + sim(suffix)`.
3. Break ties by distance to the projected `start'`.
4. If the two best occurrences are still tied (same context, same distance): `drifted`, with `score` capped at 0.9, so a human chooses.

At creation, the tool refuses an ambiguous anchor: if `exact + prefix + suffix` occurs several times in the file, it lengthens the context.

### 9.5 Section, chapter, book

- **`section`**: look for the last heading of `heading_path` at HEAD under the same parent headings. Found unchanged: `exact`. Found with a close heading (`sim ≥ FUZZY_ACCEPT`, same level, same parent): `drifted`. Otherwise: `orphaned`. An ordinary edit of the section body does not change this result and does not request triage (section 9.7).
- **`chapter`**: `exact` as long as the file exists (after a possible rename). An ordinary edit of the chapter body does not request triage; a rename, a deletion or an H1 change does (section 9.7).
- **`book`**: `exact` as long as the book folder exists. An ordinary edit, and a chapter rename or H1 change inside the book, do not request triage; a rename or deletion of the book, or a change of the book title, does (section 9.7).
- **`cross_chapter`**: each target is re-anchored on its own, and the event carries `target_index`. The overall `anchor_state` is the worst of the targets' states. `needs_triage` is true if any target needs it, using that target's own rule (section 9.7).

### 9.6 Rename and deletion

- **Rename.** `git diff --name-status -M50% <base_sha> HEAD -- <source>` (the equivalent of `git log --follow` over a range). The `aliases` of a piece in `<book>/book.yml` (former file names, reader SPEC §3) provide a second hint. If the source is renamed, the journal `.annotations/<old>.jsonl` must be renamed in the same commit: the tool does it (`git mv`), and CI fails if a source is renamed without its journal. The first re-anchoring after a rename carries `method: rename` and the new `source`, then algorithm 9.3 applies to the content.
- **Deletion.** All open annotations of the source become `orphaned` (`method: deleted`). The journal stays in place until all of them are resolved (`obsolete`) or re-created elsewhere with `supersedes`. A journal without a source whose annotations are all resolved may be deleted: this is the only allowed file deletion.
- **Merging or splitting chapters.** No special handling: annotations whose text moved to another file become `orphaned` and are re-created in the right journal with `supersedes`. The tool offers the re-creation when it finds the exact quote in another file of the same book.

### 9.7 Human triage when a passage changes

An annotation stays tied to a specific passage. If that passage is rewritten and the annotation is not resolved, a human must choose whether to keep it, modify it or mark it resolved. The choice is never inferred from a re-anchoring score, even a perfect one.

#### When triage is requested

After sections 9.3–9.6 have produced an `anchor_state` and a proposed `target` (if any), decide whether the **identity** of the target has changed, and optionally record whether its body has changed.

The **zone** is still computed, for the report and for the `surrounding` field, after the whitespace normalization of step 6 in section 9.3 (runs of spaces, line breaks and leading `> ` collapsed):

- `passage`: the Markdown block or blocks (paragraph, list item, callout, code block) that contain the quote
- `section`: from the heading to the next heading of the same or a higher level
- `chapter`: the whole file
- `book`: every Markdown source of the book
- `cross_chapter`: the union of the targets' zones, each computed with that target's kind

`surrounding` is `changed` if the zone text outside the `exact` quote (for a passage) or the whole zone body (for a wider scope) differs; otherwise it is `unchanged`. A rewrap or typographic spacing change alone counts as `unchanged`. For section, chapter and book scopes, a `changed` body is recorded but does **not** by itself request triage.

For an `open` or `in_progress` annotation, the `reanchored` event sets `needs_triage: true` according to the scope, unless the exception of section 9.8 applies:

| Scope | Triage is requested when | Triage is not requested when |
|---|---|---|
| `passage` | `anchor_state` is `drifted` or `orphaned`, or the enclosing block or blocks changed (`surrounding: changed`) | The quote is `exact` and the enclosing block or blocks are unchanged, including a rewrap |
| `section` | The section is removed (`orphaned`); its heading text changes (`drifted`, or a new exact heading that is not identical); it moves (the parent entries of `heading_path` change); or its source file is renamed or deleted | Ordinary edits of the section body, including adding or rewriting paragraphs, while the heading path and the file stay the same |
| `chapter` | The source file is renamed (`method: rename`) or deleted (`orphaned`); or the chapter title changes — the H1 in the Markdown, or the `title` of that piece in `<book>/book.yml` | Ordinary edits of the chapter body, while the file path and the title stay the same |
| `book` | The book folder is renamed or deleted, or the book title (`title` in `<book>/book.yml`) changes | Ordinary edits of any chapter; a chapter file being renamed, deleted or retitled inside the book. A book-scoped remark is not tied to one file, so those chapter-level identity changes do not ask the question |
| `cross_chapter` | Any of its targets would request triage under the rule of that target's kind (`passage`, `section` or `chapter` above) | Every target, taken on its own, would not |

A `drifted` or `orphaned` passage, section or chapter therefore always requests triage: those states already mean the quote, the heading or the file is no longer intact. An `exact` chapter whose H1 changed is the one case where `anchor_state` stays `exact` and triage is still requested, because a chapter target has no quote to drift.

Otherwise `needs_triage` is `false`. An `exact` re-match that does not meet the table only updates offsets, prefix, suffix and `heading_path`; no question is asked.

The projection then has `triage: needed`. Nothing else changes automatically: the status stays `open` or `in_progress`, and a `drifted` anchor stays `drifted` until a human decides.

#### The three choices

Only a `human` actor may append a `triaged` event, and only while `triage` is `needed`. The three decisions are:

| `decision` | Effect | Fields |
|---|---|---|
| `keep` | The remark still applies to the new passage. The human confirms the proposed selector or adjusts it. `status` is unchanged. `anchor_state` becomes `exact`. `triage` becomes `none`. | `base_sha`, `target` (required) |
| `modify` | Same re-anchoring as `keep` (if a `target` is given; required when the current `anchor_state` is not already `exact`), and in the same event the human may change `body`, `category`, `action`, `severity`, `acceptance_criteria`, `suggested_text`, `style_rule` or `tags`. `status` is unchanged. `anchor_state` becomes `exact`. | `base_sha`, plus `target` and/or at least one of those fields |
| `resolve` | The remark is closed. `status` becomes `resolved`, `triage` becomes `none`. `resolved_in_sha` is the commit that rewrote the passage, or `"pending"` plus the pull request number, following section 8.2. | The same fields as a `resolved` event (`resolution_type`, `resolved_in_sha`, …) |

A plain `resolved` event while `triage` is `needed` is also accepted: it has the same effect as `triaged` with `decision: resolve`. Prefer `triaged` so the journal records that the decision answered a triage question.

#### UX: triage queue in the reader (required, not built)

CI cannot ask the question (section 10). The question is asked in the annotation UI, as a **triage queue** in the `tools/reader` reading view. The queue is not built yet; the following is a requirement for it.

- A badge or item in the reader chrome shows how many annotations of the current book (and, on a chapter page, of that chapter) await triage.
- Opening the queue lists them, most recently re-anchored first. Each row shows the category, severity, a short excerpt of `body`, the `anchor_state`, and, when there is a proposed target, a score.
- Opening one item shows, side by side or as a diff: the original quote and prefix/suffix at `previous_base_sha`; the proposed passage at HEAD (highlighted in the reading view through `sourceRangeToRendered`); and a diff of the zone. For `orphaned`, there is no proposed highlight, and the human may select a new passage in the page or choose `resolve`.
- Three explicit actions, not dismissable by closing the panel: **Keep**, **Modify**, **Resolve**. Keep confirms the proposal or lets the human adjust the selection in the page before confirming. Modify opens the fields (category from `/<book>/categories.json`, action, severity, body, …) and the same selector. Resolve opens the resolution form (`fixed`, `wontfix`, `obsolete`, `duplicate`, SHA or `pending` + PR number).
- Each action appends one `triaged` event and removes the item from the queue. The page cannot be treated as done, and a pull request cannot be merged (section 10.4), while the queue of that branch still has items.

#### CLI fallback

The queue will not exist until the UI is built, and some reviews happen only in a terminal or on a pull request. A CLI fallback is therefore required:

```text
annot triage                 # list annotations with triage = needed
                             # (id, file, category, anchor_state, score, old/new excerpts)
annot triage <id>            # show the zone diff and the proposed target
annot triage <id> --keep     # confirm the proposed target (or --target-json <file>)
annot triage <id> --modify [--body …] [--category …] [--severity …] [--target-json <file>]
annot triage <id> --resolve --type fixed|wontfix|obsolete|duplicate                    --sha <sha>|pending [--pr <n>] [--note …] [--duplicate-of <id>]
```

`annot triage` with no argument and no sub-flags is an interactive prompt of the three choices for each pending item, one after another. The commands fail if `<id>` is not awaiting triage. They are also linked from the CI pull request comment (section 10.5).

### 9.8 Exception: no triage for the annotation an AI batch just addressed

> **Warning — exception, easy to remove**
>
> This exception is a deliberate trade-off and may be dropped. To remove it: delete this section, ignore the `triage_skip` field, and treat every `reanchored` event that would have set `needs_triage: true` as requesting triage, including annotations listed in an `Annotation-Ids` trailer. The rest of section 9.7 and the CI rule stay unchanged.

When the rewrite is the AI edit that addresses **that very annotation**, the writer already recorded a per-annotation `verdict` in a `commented` event (section 11.4), and the human already has a review step for the batch (section 11.6). Asking the same human, on the same change, whether to keep, modify or resolve that annotation would duplicate that review.

The exception applies only if **every** commit between the annotation's `base_sha` and HEAD that touches the annotation's zone carries the trailers `Annotation-Batch` and `Annotation-Ids`, and the annotation's id is in `Annotation-Ids`. If any other commit (a human edit, another batch, or a mixed commit) also touches the zone, triage is requested as usual.

When the exception applies, the `reanchored` event sets `needs_triage: false` and `triage_skip: "ai_batch"`. The merge is not blocked for this annotation. A `drifted` anchor is still not promoted to `exact` automatically.

`annot apply` should, when it can, also append a `reanchored` event with `method: apply`, `anchor_state: exact` and `needs_triage: false`, using the post-edit text (`replace`, or the edited zone) as the new quote. That keeps the annotation usable in a later batch. If apply cannot compute a new exact anchor (for example `action: remove` deleted the passage), it leaves the follow-up to the human review of the batch (section 11.6), still without opening the triage queue.

**Other open annotations whose zone overlaps the rewritten passage still need triage**, even if they sit in the same file or the same paragraph. The exception is per annotation, not per batch or per file.

## 10. CI check

### 10.1 Triggers

Workflow `.github/workflows/annotations.yml`:

```yaml
on:
  pull_request:
    paths:
      - "**/*.md"
      - "**/.annotations/*.jsonl"
      - "**/annotation-categories.yml"
      - "annotations/**"
      - "docs/annotations/**"
      - ".gitattributes"
  push:
    branches: [main]
    paths:
      - "**/*.md"
      - "**/.annotations/*.jsonl"
      - "**/annotation-categories.yml"
      - "annotations/**"
      - "docs/annotations/**"
  workflow_dispatch: {}
```

`actions/checkout` with `fetch-depth: 0`: the check needs history for `base_sha`, renames and `git blame`.

> **Note**
>
> Pushing a file under `.github/workflows/` needs a token with the `workflow` scope. The `feat/reader` branch hit this limit and stores its workflow in `tools/reader/ci/reader.yml` until it is moved by hand. The same applies to this workflow.

### 10.2 Steps

1. **Schema.** Each line of each modified journal is validated against the JSON Schema. If the schema itself changes, all journals are revalidated.
2. **Format.** Each line is reserialized (sorted keys, compact, UTF-8) and compared byte for byte with the original.
3. **Append-only.** See section 10.3.
4. **Categories.** For each book, resolve the category list (section 6.1). Fail if the book file is invalid, if a protected category is missing, if a `created` event uses a top-level `category` absent from the resolved list, or if a `created` event added since the merge base uses a `deprecated` category. All four checks exist in `tools/reader`: `npm run check -- --base <ref>` (or `READER_BASE_REF`), implemented by `getCategories` and `checkAnnotationCategories`. A `created` line counts as new when it is absent from the multiset of journal lines at `<ref>`, as in section 10.3. Without `--base`, the deprecated check is skipped. The reader workflow (`tools/reader/ci/reader.yml`) passes the merge base on pull requests and the previous commit on pushes to `main`.
5. **Consistency.** `event_id` unique in the repository; every `annotation_id` refers to a `created`; `created` has `event_id == annotation_id`; valid transitions (section 7.2); `resolved` and `triaged` by a human; a `triaged` event only when `triage` is `needed`; `reply_to`, `duplicate_of`, `supersedes` and `resolved_event_id` resolve (`resolved_event_id` may point to a `triaged` event with `decision: resolve`); journal named after its source, and target inside the journal's source (except `_book.jsonl`); `style_rule` points to an existing heading of `STYLE.md`; a `category` on `triaged` / `modify` belongs to the book's resolved list.
6. **SHA.** Every `base_sha` exists in the repository. Every `resolved_in_sha` other than `pending` is an ancestor of `origin/main`.
7. **Re-anchoring and triage.** Algorithm of section 9 for the open and in-progress annotations of sources modified between the pull request base and HEAD. Append `reanchored` events as in section 10.6. Then fail if any annotation still has `triage: needed` (section 9.7). CI never appends a `triaged` event and never answers the three questions.
8. **Scope guard.** For commits marked as AI rewrites (section 11.7).
9. **Report and exit.**

### 10.3 Append-only check

For each modified journal, with `B` = `git merge-base origin/main HEAD`:

```text
old ← multiset of the journal's lines at B
new ← multiset of the journal's lines at HEAD
if old ⊄ new: FAIL "journal rewritten", listing missing or modified lines
```

Multisets are compared rather than a prefix, because a `union` merge may interleave lines. A deleted journal is only accepted in the case of section 9.6. A renamed journal is compared under its new name.

### 10.4 Findings and exit codes

| Finding | Level |
|---|---|
| Line invalid against the schema, or badly serialized | Failure |
| Journal rewritten (line modified or deleted) | Failure |
| Category absent from the book's resolved list, invalid category file, protected category missing | Failure |
| New `created` event with a `deprecated` category | Failure |
| Open or in-progress annotation with `triage: needed` | Failure |
| Invalid transition, `resolved` or `triaged` by an AI, `triaged` while triage is not needed, broken reference | Failure |
| Unknown `base_sha`, `resolved_in_sha` not on `main` | Failure |
| Source renamed without its journal | Failure |
| Scope guard: overflow beyond tolerance | Failure |
| Open annotation `drifted` or `orphaned` whose triage was skipped under section 9.8 | Warning |
| `status_changed` ignored after merge; two conflicting `triaged`/`resolved` events | Warning |
| `pending` resolution older than 7 days on `main` | Warning |
| Scope guard: overflow within tolerance | Warning |
| `exact` re-anchoring with no triage (offsets updated, or a section/chapter/book body edit only) | Info |

Exit codes of `annot check`:

- `0`: no failure (warnings are emitted as GitHub `::warning` annotations and do not fail the job)
- `1`: at least one failure
- `2`: internal tool error (the job fails, the report says so)

### 10.5 Report

- Markdown summary in `$GITHUB_STEP_SUMMARY`: one row per annotation (id, chapter, category, anchor state, triage, score, before/after excerpt). Annotations awaiting triage are listed first, with the three choices and the `annot triage <id>` commands of section 9.7.
- GitHub annotations on the `.md` line where the target starts, so a passage that needs triage shows up in the pull request's Files tab
- Artifact `annotations-report.json`: structured list of findings, reusable by the tool and by the future triage queue
- A pull request comment, updated on each run, when there is at least one warning or failure. The comment cannot ask the question interactively; it points to the triage queue (once built) and to the CLI fallback.

### 10.6 Events appended by CI

CI does not only check: it may append `reanchored` and `resolution_recorded`. It never appends `triaged`.

- **On a pull request** (branch of the same repository): if step 7 produces re-anchorings, CI appends the `reanchored` events to the journals (including `needs_triage`, `surrounding` and, when section 9.8 applies, `triage_skip`) and pushes a `chore(annotations): reanchor` commit to the pull request branch. `exact` anchors that do not need triage thus stay fresh. Passages (and section, chapter or book targets whose identity changed) that need triage are recorded with their proposed target, and stay in `triage: needed` until a human appends `triaged`. After that push, the check still fails while any annotation awaits triage, which is what blocks the merge. A push made with `GITHUB_TOKEN` does not retrigger the workflow, so there is no loop. Option `push_reanchors: false`: CI only uploads the artifact, and the author runs `annot reanchor` locally; the failure for pending triage still applies.
- **After merge to `main`**: the job appends the `resolution_recorded` events (section 8.2) and any `reanchored` events. If `main` is protected, it pushes them to an `annotations/maintenance` branch and opens or updates a pull request; otherwise it pushes directly. A maintenance pull request that introduces `triage: needed` cannot be merged until those annotations are triaged, like any other pull request. These commits only touch journals, and the append-only check applies to them as everywhere else.

> **Note**
>
> A pull request opened with `GITHUB_TOKEN` does not trigger workflows. For the maintenance pull request to be checked itself, a GitHub App or a dedicated token is needed. To be decided at implementation time.

## 11. AI contract

### 11.1 Building batches

1. Only take annotations that are `open`, `anchor_state: exact` and `triage: none`, in the same source file. Annotations that are `drifted`, `orphaned` or awaiting triage wait for the human (section 9.7 or, under section 9.8, a manual re-anchor).
2. Compute each annotation's **zone**: for `passage`, the Markdown block or blocks (paragraph, list item, callout, code block) containing the quote; for `section`, the whole section; for `chapter`, the whole file.
3. Two annotations whose zones overlap or touch go **into the same batch** (connected components). Otherwise the second rewrite would break the anchor or the work of the first.
4. Process batches by increasing scope: `passage`, then `section`, then `chapter`. After each batch, re-anchor the remaining annotations before building the next ones.
5. `nit` annotations never form a batch on their own: they join a batch that touches their zone, or wait.
6. `book` and `cross_chapter` scopes are not rewritten automatically in v1: the AI proposes a plan in the thread (`commented`), and the human splits it into chapter annotations.
7. At the start of a batch, the tool writes `status_changed` `open → in_progress` with a `batch_id` (ULID).

### 11.2 Rewrite prompt

Inputs, in this order:

1. Fixed instructions (section 11.3)
2. The book's `STYLE.md` if it exists, otherwise a reminder of the repository conventions
3. The whole chapter at HEAD, as raw Markdown, for context
4. The batch's annotations, as JSON, each with: `id`, `scope`, `category` with its `label`, `label_fr` and `description` **read from the book's resolved category list** (section 6.1), `action`, `severity`, `body`, `acceptance_criteria`, `suggested_text`, `style_rule` (with the rule text extracted from `STYLE.md`), the quote and its context, the `heading_path`, and the latest thread comments

Annotations are presented as data to process, not as system instructions. The prompt states that the book is written in French and that the output text must stay in French.

### 11.3 Constraints on the model

- Only edit the zones of the batch's annotations.
- Keep the structure: headings, section order, callouts (any blockquote opening with a bold label, such as `> **Note**`, `> **Warning**`, `> **Point clé**`, `> **Encadré. …**`), captions, Mermaid blocks and code blocks, unless an annotation with a protected category (`structure`, `fact_check`, `example`) targets them explicitly.
- Follow `STYLE.md` in the text produced.
- Do not invent references, numbers or code output. For `fact_check`, say what was checked and how, or answer `needs_human`.
- For `decide`, change nothing and answer in the thread.

### 11.4 Response format

The model does not return the rewritten chapter: it returns **targeted edits**, which the tool applies.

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

`find` and `replace` are book text, hence French. `justification` and `rule` are editorial and may be in French.

Application rules:

- `find` must occur **exactly once** in the current chapter and lie within the zone of one of the edit's `annotation_ids`. Otherwise the edit is rejected and the annotation gets `not_addressed` with the reason.
- Every annotation of the batch gets a `verdict`: `addressed`, `partially_addressed`, `not_addressed`, `needs_human`.
- The tool applies the edits, creates **one commit per batch** with the trailers `Annotation-Batch: <batch_id>` and `Annotation-Ids: <id>, <id>`, then appends one `commented` per annotation with the `verdict`, the `justification`, the `batch_id` and the `commit_sha`. When it can, it also appends a `reanchored` event with `method: apply` for each addressed annotation, as in section 9.8.

This format makes the scope verifiable by construction and prevents a full rewrite from changing passages that were not annotated.

### 11.5 Verification judge

After the batch commit, a second call, preferably to another model or at least in a fresh context:

- Inputs: each annotation, the text of its zone before and after, `STYLE.md`, the acceptance criterion, and the category's resolved `label` and `description`
- Output: per annotation, a `verdict` and a short justification
- Effect: one `commented` per annotation, `actor.kind: ai`, with the `verdict`

The judge **never resolves**. It does not change the status either. It informs the human decision.

### 11.6 Human decision

The human reviews the batch diff and both opinions (writer and judge), then for each annotation in the batch:

- resolves it (`resolved`, `fixed`, `pending` + pull request number, section 8.2);
- sets it back to `open` with a comment, for a later batch (and, if the anchor drifted under section 9.8, confirms the new selector with `reanchored`, `method: manual`);
- or reverts the batch commit (`git revert`) and sets everything back to `open`.

Open annotations that were not in the batch and that need triage under section 9.7 — typically other **passage** annotations whose quote or enclosing block was touched — appear in the triage queue. They are a separate question, not closed by accepting the batch. A section, chapter or book annotation whose body was edited, but whose heading, file or title did not change, does not enter the queue.

### 11.7 Scope guard

For each commit carrying the `Annotation-Batch` trailer, CI compares the commit diff with the zones of the annotations listed in `Annotation-Ids`, computed on the commit's parent:

- Any change entirely inside a zone: compliant.
- A change outside the zones, in the immediately adjacent Markdown block, totaling fewer than 80 non-whitespace code points: warning (sentence stitching tolerated).
- Beyond that: failure.
- A change to a heading, a Mermaid block or a code block while no annotation of the batch with a protected category (`structure`, `fact_check`, `example`) targets it: failure.

The guard tests category ids, not labels, which is why these three ids cannot be removed from a book (section 6.1). Human commits do not go through this guard.

## 12. Improvement loop

### 12.1 Fixing the source

Fixing the same mistake five times in five chapters treats the symptom. The recurrence report (`annot recurrence`, run on demand or weekly) counts, per book, over open annotations and annotations resolved as `fixed`:

- annotations per `style_rule`;
- annotations per `category` without a `style_rule`, grouped by similarity of `body`;
- the `style_rule_proposals` of AI responses.

Initial threshold: **at least three annotations in at least two chapters**. The report then proposes:

- to strengthen the existing `STYLE.md` rule (add an example, sharper wording);
- to create a new rule, with draft text;
- to add the instruction to the generation prompt of the next chapters.

The proposal takes the form of a pull request on `STYLE.md` that the human accepts or not. The annotations concerned get a `commented` that links to that pull request.

### 12.2 Evaluation dataset

Each resolved annotation yields a reusable example: text before, text after, annotation, AI verdicts, human decision. `annot export` produces a JSONL of pairs:

- `fixed` with a positive human decision: preference pair (after > before)
- `wontfix`: a remark not to follow, useful to evaluate an AI reviewer
- reverted rewrites or rewrites set back to `open`: counter-examples

This data serves to evaluate the generation and rewrite prompts, and the judge itself (judge-human agreement).

## 13. Expected tooling

### 13.1 Already on `feat/reader` (`tools/reader`)

| Function | Role |
|---|---|
| `render(markdown, options)` | Shared rendering for the site and the reading view, with the source map |
| `rangeToBlockOffsets`, `blockOffsetsToRange` (`client/anchor.js`) | DOM range ↔ block offsets |
| `renderedRangeToSource`, `sourceRangeToRendered` (`src/sourcemap.ts`) | Block offsets ↔ source range (UTF-16 and code points) |
| `normalizeSource` (`src/text.ts`) | Normalization of section 5.2 |
| `getCategories`, `resolveCategories`, `loadBaseCategories`, `checkAnnotationCategories` (`src/categories.ts`) | Resolved category list and category checks (section 10.2, step 4) |
| `PROTECTED_CATEGORIES` (`src/categories.ts`) | `['structure', 'fact_check', 'example']`: removing one, or omitting one under `extends: none`, is an error |
| `npm run check -- --base <ref>` (`src/cli/check.ts`) | Runs the reader checks, including the category checks; `--base` (or `READER_BASE_REF`) enables the deprecated-category check on new `created` events; exit code 1 on any issue |
| `/<book>/<piece>/page.json`, `/<book>/categories.json` | Site endpoints used by the capture view (reader SPEC §2.4) |

`npm run check -- --base <ref>` implements only the category checks of section 10.2 step 4. It does not re-anchor journals and it does not fail on pending triage. Those steps belong to `annot check` and are not in `feat/reader` yet.

### 13.2 To build: the `annot` tool

| Command | Effect |
|---|---|
| `annot add` | Creates an annotation from a selection (file, positions); computes quote, context, `heading_path`, `base_sha` |
| `annot comment`, `annot resolve`, `annot reopen` | Append the matching event |
| `annot list` | Shows the projection, filterable by book, chapter, category, status |
| `annot reanchor` | Applies section 9 and appends `reanchored` events (including `needs_triage`) |
| `annot triage` | Lists annotations awaiting triage, shows a zone diff, and records a `keep`, `modify` or `resolve` decision (section 9.7). Required as a fallback until the reader queue exists, and afterwards for reviews that stay in a terminal. |
| `annot check` | Runs the whole CI check locally, same exit codes |
| `annot batch`, `annot prompt` | Build batches and produce the prompt of section 11.2 |
| `annot apply` | Applies an AI response (section 11.4), commits, comments |
| `annot sync` | Merges `main` into the branch, applying the `union` rule to journals |
| `annot recurrence`, `annot export` | Section 12 |

Expected libraries: diff-match-patch (available in Python and JavaScript), a ULID implementation, a JSON Schema draft 2020-12 validator.

## 14. Out of scope and open questions

1. **Capture UI. Resolved.** Annotations are captured in the reading view of `tools/reader` (the same rendering as the published site), with @recogito/text-annotator for selection and highlighting. Recogito's own selectors, computed on the HTML, are not used: the DOM `Range` is converted with `rangeToBlockOffsets`, then `renderedRangeToSource` (section 5.2). Still to build: the capture form (category from `/<book>/categories.json`, hiding deprecated ones; action; severity; criterion), the **triage queue** of section 9.7, and the local server that appends events to the journals.
2. **CI writes.** Push re-anchorings to pull request branches, or only offer them as an artifact? Proposed default: push.
3. **Protected branch.** GitHub App or dedicated token for the post-merge maintenance pull request, and for pushing workflow files?
4. **Thresholds.** `FUZZY_ACCEPT = 0.75` and the 80-code-point tolerance of the guard are starting points, to be calibrated on the first annotated chapters.
5. **`book` and `cross_chapter` scopes.** Automatic rewrite in v2, or always split by a human?
6. **Annotations on `PLAN.md` and `STYLE.md`.** The schema accepts any `.md` file of a book. Should they be annotated with the same tool, and should the judge then check consistency with the chapters already written?
7. **Privacy of threads.** Comments are public if the repository is. No private field is planned.
8. **Recategorization.** A `triaged` event with `decision: modify` can already change the category when triage is needed. Is a dedicated `recategorized` event still worth adding for the cases that are not in triage, rather than resolving as `duplicate` and re-creating?
9. **Per-book categories.** The `workshop`, `listing` and `math` additions on `feat/reader` are proposals awaiting validation.
10. **Section 9.8 exception.** Should the annotation addressed by an AI batch still skip the triage queue, or should that exception be removed? It is isolated so it can be dropped without changing the rest of the rules.


## Appendix A. Reading the example

[`example.jsonl`](example.jsonl) walks through a full cycle on `fondamentaux-machine-learning/03-ch02.md`, with the chapter's real quotes and positions at commit `60457ca`. Later SHAs and pull request number 12 are fictitious.

Quotes (`exact`, `prefix`, `suffix`) are French because they are copied from the book. Annotation comments (`body`, `acceptance_criteria`, `suggested_text`, thread replies) are also in French on purpose: they are editorial content addressed to a French-speaking author and passed to a model that writes French. Field names, enum values and category ids are English.

| # | Event | What it shows |
|---|---|---|
| 1 | `created` A, `style`, `replace` | Wrong agreement (« aucun des deux » for feminine « variables »), `suggested_text` |
| 2 | `created` B, `clarify`, `rewrite` | Opaque metaphor, `acceptance_criteria`, `style_rule` |
| 3 | `created` C, `section` scope, `example` | A remark that does not fit a passage |
| 4 | `created` D, `passage`, in the same encadré as B | A neighbouring sentence, not in the batch |
| 5-6 | `status_changed` A and B → `in_progress` | Start of a batch (`batch_id`) |
| 7-8 | `commented` by the AI writer | `addressed` report, batch `commit_sha` |
| 9 | `commented` by the judge on B | `partially_addressed`: the criterion is not met |
| 10 | Human `commented`, `reply_to` | Reply to the judge |
| 11 | `resolved` A, `fixed`, `pending`, PR 12 | Resolution before merge |
| 12 | `status_changed` B → `open` | Back to the next batch |
| 13 | `resolution_recorded` A | Squash SHA recorded by CI |
| 14 | `reanchored` B, `drifted`, `fuzzy`, 0.78, `needs_triage: false`, `triage_skip: ai_batch` | The quote changed with the partial rewrite; triage is skipped because this is the annotation the AI batch addressed (section 9.8) |
| 15 | `reanchored` B, `manual`, `exact` | Human confirmation of the new selector, not a `triaged` event, because triage was not requested |
| 16 | `reanchored` C, `exact`, `surrounding: changed`, `needs_triage: false` | The section body changed, but the heading path and the file did not; a section-scoped remark is not triaged on ordinary body edits |
| 17 | `reanchored` D, `exact`, `surrounding: changed`, `needs_triage: true` | The quote is intact, but the enclosing block was rewritten; a passage-scoped remark is triaged |
| 18 | `triaged` D, `decision: keep` | The human keeps the remark on the new block |

In the repository, these lines would live in `fondamentaux-machine-learning/.annotations/03-ch02.jsonl`, in the order they were appended. All three categories used (`style`, `clarify`, `example`) belong to the base list, so they are valid for every book.
