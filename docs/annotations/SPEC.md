# Review annotations: specification

Status: draft, schema version `1.0`. The annotation service described here is not implemented yet. Only what `tools/reader` provides exists (branch `feat/reader`, PR #22): the renderer, the source map, the category loader and the static category checks. This document defines the architecture, the data model, the rules and the integrations that the service must follow.

Architecture in one sentence: **a Postgres database owned by an annotation service is the source of truth; the service reads the books from GitHub, renders them with the same reader as the GitHub Pages site, receives GitHub webhooks, and reports to pull requests through a GitHub check run; JSONL exists only as an export format.** Annotations are not stored in the book repository.

Language: this specification, the JSON Schema and all technical documentation are in English. The books stay in French, so quoted text (`exact`, `prefix`, `suffix`) is French. Annotation comments (`body`, `acceptance_criteria`, `suggested_text`, thread replies) are editorial content and may be written in French.

Related files:

- [`annotation-event.schema.json`](annotation-event.schema.json): JSON Schema (draft 2020-12) for one event. It is the contract of the `payload` column of the events table and of every line of a JSONL export.
- [`example.jsonl`](example.jsonl): sample **export** on Chapter 2 of *Fondamentaux du Machine Learning* (Appendix A)
- [`../../annotations/categories.base.yml`](../../annotations/categories.base.yml): base list of annotation categories (on `feat/reader`)
- [`../../tools/reader/SPEC.md`](../../tools/reader/SPEC.md): specification of the reader (renderer, source map, site URLs, endpoints, annotation-app mode), on `feat/reader`
- [`../../tools/reader/README.md`](../../tools/reader/README.md): reader commands and usage, on `feat/reader`

## 1. Purpose

The books in this repository are AI-generated. Human review produces remarks on style, clarity, depth and structure. This system records them so that:

1. Each remark stays attached to the **passage** it targets, not to a line number, so that an edit elsewhere in the file neither moves nor invalidates it.
2. Remarks are stored as **events in Postgres**, the source of truth, in an append-only table (section 4). They are not stored in the book repository. **JSONL is an export format** for the AI that improves the text and for archive snapshots (section 15).
3. Each remark carries a **category** from the book's closed list of categories (section 6.1).
4. A resolved remark records the **SHA of the commit on the default branch** that addresses it.
5. Whenever a chapter changes, on the default branch or in a pull request, the service re-anchors the remarks still open and reports through a **GitHub check run** (section 10).
6. If the passage of an unresolved annotation has been rewritten, a **human** is asked whether to keep, modify or resolve the annotation (section 9.7). The check run lists the cases and blocks the merge until every one has been triaged; the service never decides on its own.
7. Open remarks can be handed as-is to an AI that rewrites the text, then verified, without the AI editing outside the annotated passages (section 11).

### 1.1 Out of scope

- The code of the service, the Helm chart and the Terraform modules: this spec fixes their behavior and gives outlines and pseudo-code where useful (sections 13 and 16).
- The look and feel of the reading view (shadcn/ui, light and dark themes): see [`tools/reader/SPEC.md`](../../tools/reader/SPEC.md).
- The choice of the object storage provider and of the secret-provisioning tool (section 17).

## 2. Glossary

| Term | Meaning |
|---|---|
| Source | Markdown file of a chapter, e.g. `fondamentaux-machine-learning/03-ch02.md` |
| Annotation | One review remark, identified by a ULID, with its target, category and comment thread |
| Event | One immutable fact about an annotation: creation, comment, re-anchoring, status change, resolution, reopening, triage. One row of the `events` table |
| Events table | Append-only Postgres table holding every event: the source of truth |
| Projection | Current state of an annotation, computed by applying its events. Stored in the `annotations` table, rebuildable from the events |
| Export | A JSONL file produced from the events table (section 15). Never read back as truth, except by `annot import` into an empty database |
| Service | The annotation service: API, webhook receiver, workers and reading view (section 3) |
| Default branch | The branch annotations anchor to (`main`) |
| Mirror | Bare git clone of the repository kept by the service, to read text at any SHA |
| Evaluation | Dry-run of the re-anchoring rules on the merge result of a pull request. It writes nothing to the events table (section 10.3) |
| Staged event | A human decision made on a pull request, kept apart from the events table until the pull request is merged (section 8.2) |
| Anchor | What ties an annotation to its text: exact quote, context, indicative position, heading path, `base_sha` |
| `base_sha` | Default-branch commit at which the anchor was last placed or re-anchored |
| Batch | Set of annotations sent together to the AI for one rewrite |
| Zone | The Markdown extent used to detect a rewrite: for a passage, the enclosing block or blocks; for a section, chapter or book, the identity of that target (heading path, file, book), not its body (section 9.7) |
| Triage | Human choice, on an unresolved annotation whose passage changed, to keep, modify or resolve it (section 9.7) |
| Resolved category list | Categories available in one book: the base list modified by the book's file (section 6.1) |

## 3. Architecture

### 3.1 Decisions

| # | Decision | Consequence |
|---|---|---|
| D1 | Postgres is the source of truth. | One append-only `events` table; all state is derived from it (section 4). |
| D2 | JSONL is an export format only. | `annot export`, nightly snapshots, and `example.jsonl` as a sample (section 15). |
| D3 | Annotations do not live in the book repository. | No `<book>/.annotations/`, no `merge=union`, no append-only CI step, no annotation commits, no journal renames. |
| D4 | The service runs on the owner's k3s cluster, reachable from the internet. | GitHub webhooks can reach it. It is an exposed service: hardened ingress and authentication (sections 13 and 14). |
| D5 | One renderer. | The reading view of the service is the reader of `tools/reader` in app mode, the same `render()` as the GitHub Pages site (reader SPEC §12). |
| D6 | The service only reads the repository. | GitHub App without write permissions on contents. Pull requests of the AI are opened by another identity (section 11.4). |
| D7 | The default branch is the only baseline. | Annotations anchor to default-branch commits. Pull request heads are evaluated by dry-run (section 10). |
| D8 | Humans decide. | Unchanged: triage, resolution and reopening are human only. |
| D9 | The check run is a gate, not the mechanism. | State is persisted from the default branch whether or not the check ran (section 10.6). |

Why not keep JSONL in the repository (the previous design): the journals needed `merge=union` plus conflict rules between branches, a CI that re-anchored and pushed commits, a squash-merge workaround with a post-merge job, comments public with the repository, and no way to query. A database removes those problems; what it costs is an exposed service to operate, which the owner already does with Kubernetes, Helm and Terraform.

### 3.2 Components

```text
                        GitHub  (repo, GitHub App, OAuth for humans)
                          │  ▲
       webhooks (HMAC)    │  │  check runs, git fetch, collaborator lookups
                          ▼  │  (installation token, short-lived)
 Internet ──▶ Traefik ingress (TLS, cert-manager) ──▶ annot-app  (Deployment)
                                                        │  API, webhook receiver, reading view (reader, app mode)
                                                        ▼
                                                     Postgres (CloudNativePG) ◀── annot-worker (Deployment)
                                                        │                          jobs: evaluate, advance, materialize
                                                        ▼                          git mirror (emptyDir)
                                     WAL + base backups, JSONL snapshots ──▶ object storage
```

| Component | Role |
|---|---|
| `annot-app` | HTTP: reading view and triage UI (reader in app mode), JSON API, webhook endpoint, OAuth callback, export endpoint. Stateless. |
| `annot-worker` | Consumes the Postgres job queue: advance the default branch, evaluate pull requests, materialize merges, post check runs, reconcile. May run in the same image as `annot-app` with another entrypoint. |
| Postgres | Events, projections, staged decisions, evaluations, webhook log, jobs, sessions, tokens. |
| Mirror | Bare clone (`git clone --mirror`) used to read Markdown and configuration at a given SHA (section 5.5). A cache, rebuildable. |
| CronJobs | Reconciliation, JSONL snapshot, materialized view refresh (section 13.1). |
| GitHub App | Identity of the service towards GitHub (section 10.1). |

Technology constraints: TypeScript on Node ≥ 22 so the service imports `tools/reader` as is (`render`, `normalizeSource`, source map functions, `getCategories`); Postgres ≥ 16; the job queue is Postgres (`FOR UPDATE SKIP LOCKED`), no Redis or broker.

### 3.3 Where each thing lives

| Data | Lives in | Why |
|---|---|---|
| Chapters, `book.yml`, `glossary.yml`, `STYLE.md`, `books.yml` | Git repository | They are the books |
| `annotations/categories.base.yml`, `<book>/annotation-categories.yml` | Git repository, next to each book | Book configuration: reviewed in pull requests, versioned with the text (section 6.1) |
| Events and projections of annotations | Postgres | Source of truth |
| Staged decisions, evaluations, webhook log, jobs, sessions, API tokens | Postgres | Operational state |
| Text at a given SHA | Mirror (cache) | Derived from git |
| Re-anchoring thresholds, check name, limits | Helm values (ConfigMap) | Service configuration (section 9.2) |
| Backups and JSONL snapshots | Object storage | Section 15 |
| Secrets | Kubernetes Secrets | Section 13.4 |

### 3.4 API surface

All JSON endpoints are under `/api/v1`. Clients send the type-specific fields of an event; **the service sets** `schema_version`, `event_id`, `ts`, `actor` (from the authenticated principal, section 14.2) and, for service events, `base_sha`. The completed event is validated against the JSON Schema before it is stored.

| Method and path | Purpose |
|---|---|
| `GET /<book>/<piece>/?ref=<sha\|pr/N>` | Reading view with highlights and capture (reader SPEC §12). `ref` defaults to the processed default-branch SHA |
| `GET /<book>/<piece>/page.json?ref=…`, `GET /<book>/categories.json?ref=…` | Reader endpoints (reader SPEC §2.4), served dynamically at `ref` |
| `GET /triage`, `GET /triage?pr=N` | Triage queue of the default branch, or of a pull request (section 9.7) |
| `GET /api/v1/annotations?book&chapter&status&category&triage&anchor_state` | Projection, filtered |
| `POST /api/v1/annotations` | `created` |
| `POST /api/v1/annotations/{id}/events` | `commented`, `status_changed`, `resolved`, `reopened`, `triaged`, and `reanchored` with `method: manual` |
| `GET /api/v1/annotations/{id}` | Projection and events of one annotation |
| `POST /api/v1/batches`, `POST /api/v1/batches/{id}/results` | Build a batch, ingest AI results (section 11) |
| `GET /api/v1/export.jsonl?…` | Export (section 15.1) |
| `POST /api/v1/prs/{n}/evaluate` | Re-run the evaluation of a pull request |
| `POST /webhooks/github` | GitHub webhooks (section 10.1) |
| `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout` | Human sign-in (section 14.1) |
| `GET /healthz`, `GET /readyz`, `GET /metrics` | Operations (section 13.7) |

## 4. Data model

### 4.1 Tables

| Table | Content | Mutability |
|---|---|---|
| `repos` | Repository id, owner, name, default branch, installation id | Config |
| `events` | Every event (section 4.2) | **Append-only** |
| `annotations` | Projection: one row per annotation (section 4.4) | Maintained by the write path only |
| `staged_events` | Decisions made on an open pull request, not yet materialized (section 8.2) | Updated until merge or close |
| `pr_evaluations` | Result of a dry-run per (pull request, head SHA, default-branch SHA) | Insert, then status update |
| `repo_state` | `processed_sha`: last default-branch commit the service re-anchored to | Updated under lock |
| `webhook_deliveries` | Every received `X-GitHub-Delivery`, its state and attempts (section 4.7) | Updated |
| `jobs` | Work queue (section 3.2) | Updated |
| `batches` | AI batches: id, annotations, state, PR (section 11) | Updated |
| `users`, `sessions`, `api_tokens` | Humans, sessions, hashed machine tokens (section 14) | Updated |

### 4.2 The events table

```sql
CREATE TABLE events (
  seq            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id       text   NOT NULL UNIQUE CHECK (event_id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  annotation_id  text   NOT NULL CHECK (annotation_id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  repo_id        bigint NOT NULL REFERENCES repos(id),
  book           text   NOT NULL,
  payload        jsonb  NOT NULL,            -- the event, exactly as the JSON Schema defines it,
                                             -- without seq and recorded_at
  -- generated from the payload, so they can never disagree with it
  type           text GENERATED ALWAYS AS (payload->>'type') STORED,
  actor_kind     text GENERATED ALWAYS AS (payload->'actor'->>'kind') STORED,
  actor_id       text GENERATED ALWAYS AS (payload->'actor'->>'id') STORED,
  -- columns outside the contract
  actor_user_id  bigint REFERENCES users(id),  -- GitHub numeric id, for human actors
  delivery_id    text,                         -- X-GitHub-Delivery that caused the event, if any
  dedupe_key     text UNIQUE,                  -- idempotency key of events written by the service
  recorded_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (payload->>'event_id' = event_id),
  CHECK (payload->>'annotation_id' = annotation_id),
  CHECK (type IN ('created','commented','reanchored','status_changed','resolved','reopened','triaged')),
  CHECK (coalesce(payload->>'resolved_in_sha','') <> 'pending')   -- 'pending' is for staged events only
);
CREATE INDEX events_annotation_idx ON events (annotation_id, seq);
CREATE INDEX events_book_type_idx  ON events (repo_id, book, type, seq);

CREATE FUNCTION events_immutable() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'events is append-only'; END $$;
CREATE TRIGGER events_no_update BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION events_immutable();
CREATE TRIGGER events_no_truncate BEFORE TRUNCATE ON events
  FOR EACH STATEMENT EXECUTE FUNCTION events_immutable();
REVOKE UPDATE, DELETE, TRUNCATE ON events FROM annot_app;
```

Rules:

1. **Append-only.** An error is fixed by appending an event, never by editing a row. This is enforced three ways: privileges of the application role, triggers, and the absence of any code path that updates `events`. The only deletion is a documented administrative redaction, which needs the table owner role, not the application role (section 17).
2. **The payload is the contract.** Every payload validates against [`annotation-event.schema.json`](annotation-event.schema.json) before insertion. `seq` and `recorded_at` are database columns and are added to the event only in exports.
3. **No `pending` in the table.** A placeholder resolution lives only in `staged_events` (section 8.2). Every `resolved_in_sha` in `events` is a real commit SHA.
4. **Humans never write rows.** All writes go through the function of section 4.5.

### 4.3 Common envelope and event types

| Field | Type | Rule |
|---|---|---|
| `schema_version` | `"1.0"` | Schema version. An incompatible change bumps the major version. |
| `event_id` | ULID | Unique. Generated by the service. Not used for ordering. |
| `annotation_id` | ULID | Annotation concerned. For `created`, equal to `event_id`. |
| `type` | enum | `created`, `commented`, `reanchored`, `status_changed`, `resolved`, `reopened`, `triaged` |
| `ts` | date-time | RFC 3339 in UTC (`Z`). When the decision or observation happened. Informational. |
| `actor` | object | `{kind: human\|ai\|service, id, model?}`. `model` is required when `kind = ai`. |
| `seq`, `recorded_at` | integer, date-time | Export only: position in the table and insertion time. `recorded_at` differs from `ts` for staged decisions (section 10.5). |

| Type | Written by | Specific fields |
|---|---|---|
| `created` | Human or AI | `base_sha`, `scope`, `target` or `targets`, `category`, `action`, `severity`, `body`, and optionally `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`, `supersedes` |
| `commented` | Human or AI | `body`, and optionally `reply_to` (event_id), `verdict`, `batch_id`, `commit_sha` (informational: a branch commit may disappear on squash merge) |
| `reanchored` | **Service**, or human (`method: manual`) | `base_sha`, `anchor_state` (`exact`, `drifted`, `orphaned`), `method`, `score`, `target` (except `orphaned`), `previous_base_sha`, `needs_triage`, `surrounding`, `triage_skip`, `target_index` (cross_chapter) |
| `status_changed` | Service (batch start), AI or human | `from`, `to` (`open`, `in_progress`), `reason`, `batch_id` |
| `resolved` | **Human** | `resolution_type`, `resolved_in_sha` (a SHA; `pending` only while staged), `pr`, `duplicate_of`, `note` |
| `reopened` | **Human** | `reason` |
| `triaged` | **Human** | `decision` (`keep`, `modify`, `resolve`); for `keep` and `modify`, `base_sha` and (for `keep`, always) `target`; for `modify`, any of `body`, `category`, `action`, `severity`, `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`; for `resolve`, the same fields as `resolved` |

`resolution_recorded` no longer exists: the final SHA is written when the decision is materialized at merge (section 8.2), so no second event is needed.

A `triaged` event with `decision: modify` may change `category`, `action`, `severity` or `body` of an annotation that needs triage (section 9.7). There is still no general recategorize event outside triage (section 17, question 9).

The schema enforces who may write what: `triaged`, `resolved` and `reopened` need `actor.kind = human`; `reanchored` needs `service` or `human`.

### 4.4 Projections

`annotations` holds one row per annotation, updated **in the same transaction** as the event insert, by the write path only:

| Column | Source |
|---|---|
| `annotation_id`, `repo_id`, `book`, `scope`, `created_at`, `created_by` | `created` |
| `status`, `anchor_state`, `triage` | Section 7.1 |
| `target`, `targets`, `base_sha`, `source` (denormalized path, for filtering) | `created`, latest `reanchored` or `triaged` |
| `category`, `action`, `severity`, `body`, `acceptance_criteria`, `suggested_text`, `style_rule`, `tags` | `created`, then `triaged` with `modify` |
| `resolution` (jsonb: `resolution_type`, `resolved_in_sha`, `pr`, `resolved_by`, …) | `resolved`, or `triaged` with `resolve`; cleared by `reopened` |
| `last_seq` | `seq` of the last event applied |

It is a regular table, not a materialized view, because the write path locks the row (section 4.5) and callers expect to read their own writes. **Materialized views** are used for aggregates only: counts per book, chapter, category, severity and age; the recurrence report of section 12.1. They are refreshed `CONCURRENTLY` by a CronJob.

The projection is a cache. `annot rebuild-projection` replays every event in `seq` order into a scratch table with the function of section 7.3, and a test compares the result with `annotations`. A mismatch is a bug.

### 4.5 Write path: transactions instead of `merge=union`

Every event, from the API or from a worker, goes through one function. Concurrency is handled by row locks, not by merge rules:

```text
append_event(event, principal, dedupe_key?, expected_seq?):
  BEGIN
    if dedupe_key and a row with that key exists: return it            -- idempotent replay
    validate event against the JSON Schema
    authorize(principal, event.type)                                    -- section 14.4
    if event.type != created:
      row ← SELECT * FROM annotations WHERE annotation_id = … FOR UPDATE
      if expected_seq and row.last_seq != expected_seq: ROLLBACK, 409   -- optimistic check from the UI
      check transition(row, event)                                      -- sections 7.2 and 7.4
    INSERT INTO events …                                                -- seq assigned here
    apply(row, event) → UPDATE annotations …                            -- section 7.3
  COMMIT
```

The UI sends `expected_seq` (the `last_seq` it displayed), so a human never decides on a stale view: a concurrent re-anchoring or comment makes the request fail with `409` and the UI reloads the item.

A service event that has become invalid between its computation and its insertion (for example a `reanchored` on an annotation that was just resolved) is **skipped and logged**, not an error: the service re-evaluates on the next run.

### 4.6 Ordering

- `seq` is the total order of the table, assigned on insert.
- For one annotation, `seq` order is commit order, because the row lock serializes writers. That is the only ordering the lifecycle relies on.
- Across annotations, order does not matter for state.
- `event_id` (ULID) is an identifier. `ts` is informational. Neither defines order.
- A reader that polls `seq > last_seen` can miss a row whose transaction commits late. Exports therefore always read a full, consistent snapshot (a `REPEATABLE READ` transaction), never an incremental `seq` range (section 15.1).

### 4.7 Idempotency

Three layers, from outside in:

1. **Webhook deliveries.** `webhook_deliveries.delivery_id` is the `X-GitHub-Delivery` GUID. A **redelivery reuses the same GUID**, so a bare uniqueness rule would swallow a legitimate redelivery after a failure. The rule is on state: `INSERT … ON CONFLICT (delivery_id) DO UPDATE SET attempts = attempts + 1 WHERE state <> 'done' RETURNING …`. If the row is `done`, the handler answers `200` and does nothing. Otherwise it (re)enqueues the job.
2. **Jobs.** Each job has a deterministic key (`advance_default:<repo>`, `evaluate:<repo>:<pr>:<head_sha>:<default_sha>`, `materialize:<repo>:<pr>:<merge_sha>`). A second insert with a key already queued or running is a no-op.
3. **Events written by the service** carry a `dedupe_key` (unique): `reanchor:<annotation_id>:<base_sha>:<target_index?>`, `materialize:<staged_id>:<merge_sha>`, `batch:<batch_id>:<annotation_id>:start`. Re-running a job never duplicates an event.

Default-branch work for a repository (`advance_default`, `materialize_pr`) additionally runs under `pg_advisory_xact_lock(repo_id)`, so two workers never advance the same repository at the same time.

### 4.8 Export format

An export line is the stored `payload` plus `seq` and `recorded_at`, serialized canonically (the same bytes for the same event):

1. One line, one JSON object, terminated by `\n`.
2. UTF-8, no BOM, non-ASCII characters as-is (no `\u00e9` escapes).
3. Keys sorted lexicographically at every level, compact separators (`,` and `:` without spaces).
4. No blank line, no comment.
5. Lines in `seq` order. Every line validates against the schema.

This is a format for exchange and archive, not a storage rule: nothing in the service reads these files back except `annot import` (section 15.3).

## 5. Anchoring

### 5.1 Principle

Anchoring follows the [W3C Web Annotation](https://www.w3.org/TR/annotation-model/#selectors) model, the one Hypothesis uses. The quote is authoritative. The position is only a hint.

- `TextQuoteSelector`: `exact` (the passage), `prefix` and `suffix` (context of **32 code points** on each side, fewer at the edges of the file)
- `TextPositionSelector`: `start`, `end` (exclusive), indicative
- `heading_path`: enclosing headings, from `#` to the deepest, plain text without the hash signs
- `base_sha`: commit at which these values are exact

No line number is stored. A line added above shifts the positions, but the quote can still be found and the service updates the positions.

### 5.2 Reference text and capture from the rendered view

All positions and quotes refer to the **raw Markdown source** (not to the rendered HTML), after normalization:

1. UTF-8 decoding
2. Line endings converted to `\n`
3. Unicode NFC normalization

This is `normalizeSource` in `tools/reader/src/text.ts`. Positions are counted in **Unicode code points** (Python string indices).

Annotations are captured in the reading view of `tools/reader` in app mode (reader SPEC §12), which renders the same HTML as the published site. The selection never produces an anchor on the HTML:

1. Each page ships a `page.json` with `{ book, chapter, source, title, headings, sourceMap }`, at `/<book>/<piece>/page.json` under the site base path, where `<piece>` is the piece id of `<book>/book.yml`: `preface`, `part-1`, `chapter-2`, `conclusion`, `appendix-a`, `glossary` (reader SPEC §2.4 and §3). For example, Chapter 2 of *Fondamentaux du Machine Learning* is `/ai-generated-books/fondamentaux-machine-learning/chapter-2/page.json`. Each leaf block of the HTML carries `data-sid`. The source map links each rendered character to a source character, in **UTF-16 code units** (`"unit": "utf16"`).
2. The DOM selection is converted with `rangeToBlockOffsets` (`client/anchor.js`, served as `/assets/anchor.js`) into block offsets, then with `renderedRangeToSource` (`src/sourcemap.ts`, served as `/assets/sourcemap.js`) into a source range.
3. `renderedRangeToSource` returns both units: `start` and `end` in UTF-16, `startCp` and `endCp` in code points, and `exact` read from the source. The event stores **`startCp` and `endCp`**. `prefix` and `suffix` are read from the normalized source, never from the DOM.
4. To highlight an existing annotation, the app converts its code-point positions back to UTF-16, then calls `sourceRangeToRendered`.

The conversion is mandatory even though the books contain no character outside the Basic Multilingual Plane today, where both units coincide. A quote that crosses emphasis contains the Markdown marks (`*term*`), like the source. Mermaid diagrams are annotated on their source (`pre.mermaid-src`), not in the SVG.

The `heading_path` ignores `#` lines inside fenced code blocks (```` ``` ````), including Mermaid blocks.

### 5.3 Quote length

- `exact` has at least 12 code points, or else non-empty `prefix` and `suffix`. The service extends a single-word selection automatically.
- `exact` has at most 2,000 code points. Beyond that, the remark targets a section: `scope = section`.

### 5.4 Scopes

| `scope` | Target | Use |
|---|---|---|
| `passage` | `target`: `kind: passage`, `source`, `selector` | A sentence, a paragraph, a block |
| `section` | `target`: `kind: section`, `source`, `heading_path` | "This section lacks an example" |
| `chapter` | `target`: `kind: chapter`, `source` | "The chapter rushes to the closed form" |
| `book` | `target`: `kind: book`, `book` | "The book never explains why scikit-learn" |
| `cross_chapter` | `targets`: list of at least two passage, section or chapter targets | "The concept is used in Ch. 3, defined in Ch. 5" |

All scopes live in the same events table: a `book` or `cross_chapter` annotation needs no special file (the former `_book.jsonl`). Its `book` column, and for the other scopes the `source` of its target, drive filtering.

A depth remark must not be forced onto an arbitrary passage: choose the narrowest scope that stays honest.

### 5.5 Source text and rendering in the service

The service never trusts a client for text. It reads Markdown from git and renders it with the shared reader.

- **Mirror.** A bare clone (`git clone --mirror`) on `emptyDir`, refreshed by `git fetch` on `push` and `pull_request` webhooks (`refs/pull/*/head` included) with an installation token (read-only). A mirror, not the contents API, because the algorithms need `git diff -M50%` (renames, section 9.6), `git merge-tree` (section 10.3), ancestor checks and many files per SHA, without API rate limits. For one file at one SHA, when the webhook has not been processed yet, the contents API is an acceptable fallback.
- **Immutable reads.** Every read is `(repo, sha, path)` and is therefore cacheable by blob SHA. Rendering is cached by `(blob SHA, reader version)`.
- **History is kept.** The mirror never prunes (`gc.pruneExpire=never`), so the text at any `base_sha` stays readable even after a force-push. If an object is missing, the pod runs `git fetch origin <sha>`; if GitHub no longer has it, the annotation keeps its last known anchor and the event is reported as unreadable.
- **Rendering.** `page.json` and the article HTML come from `render(normalizeSource(text), options)` of `tools/reader`, at `ref`. `ref` is a commit SHA, or `pr/N`, an alias for the merge tree evaluated for pull request N (section 10.3). The default is the processed default-branch SHA. The loaders of `tools/reader` read a directory: the service exports the tree at `ref` to a cache directory with `git archive <sha-or-tree> | tar -x` and calls them unchanged (section 16.3 lists the cleaner alternative).
- **`base_sha` is mandatory.** Every `created`, `reanchored` and `triaged` (keep or modify) event carries the default-branch SHA at which its quote, prefix, suffix and positions are exact. The service rejects a SHA that is not on the default branch's history. Book configuration (`book.yml`, `books.yml`, category files) is read at the same SHA.

## 6. Taxonomy

### 6.1 Categories: a closed list per book

Each book has its own closed list of categories, built from a shared base. The list lives in configuration files, not in the JSON Schema: adding a category is **not** a schema change. The schema only checks the shape of a category id (`^[a-z][a-z0-9_]*$`). The service checks that the id belongs to the book's resolved list when it writes the event (section 4.5).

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
| `id` | Yes | `^[a-z][a-z0-9_]*$`, English, stable. Stored in events. |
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

The site publishes each resolved list at `/<book>/categories.json` (for example `/ai-generated-books/construire-coding-agent/categories.json`), `deprecated` flag included, and the annotation app serves it at a given `ref`. The capture form reads it; the form does not exist yet (section 16.3).

#### Where the category files live

The base list and the per-book files **stay in the repository**, next to the book they configure. They are book configuration, not annotation data: they are reviewed in pull requests, versioned with the text, and a change to the taxonomy lands with the change to the book that motivates it. Keeping them in the database would make taxonomy changes unreviewed and split a book's configuration between two places. The service reads them at the processed default-branch SHA (or at the pull request's merge tree), caches the resolved list per SHA, and never writes them. `GET /<book>/categories.json?ref=…` serves the resolved list.

#### Retiring a category

Events cannot be rewritten, so a category used by any event cannot simply disappear:

- Removing (or not re-adding after `extends: none`) a category that any event of the book still uses is an error. The **check run** of a pull request that edits the category files reports it, with the number of events per category, computed from the events table.
- To stop using a category, set `deprecated: true` (through `override` for a base category). Existing events stay valid. The API rejects a `created` event with a deprecated category (`422`), and the capture form hides deprecated categories. This replaces the former CI comparison against a base ref.
- The static checks that need no database (valid file, protected categories present) stay in `npm run check` of `tools/reader`, which keeps the files valid in any pull request.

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

These transitions are **checked when the event is written** (section 4.5): an invalid event is refused (`409` or `422`), not stored and ignored later.

- `resolved`, `reopened` and `triaged` are only accepted from a `human` actor. An AI comments and proposes; it does not close and it does not triage. The schema enforces it.
- `reopened` is only accepted on a `resolved` annotation, and sets `triage` to `none`.
- `status_changed` is only accepted if `from` equals the current status. It is rejected while `triage` is `needed` (the human must triage first).
- A service `reanchored` on a `resolved` annotation is skipped (section 4.5): resolved annotations are not re-anchored.
- A `triaged` event is only accepted when `triage` is `needed`. Confirming a drifted anchor that did not request triage (section 9.8) uses `reanchored` with `method: manual`.

### 7.3 Projection

One pure function applies an event to an annotation's state. The write path calls it inside the transaction, and `annot rebuild-projection` calls it on a replay of the whole table:

```text
apply(state, e):
  created      : state ← new state(open, exact, none, target, base_sha, category, action, …)
  commented    : state.thread.append(e)
  reanchored   : state.target, state.base_sha, state.anchor_state ← e
                 state.triage ← needed if e.needs_triage else none
  status_changed : state.status ← e.to                       # e.from == state.status and state.triage == none, checked on write
  resolved     : state.status ← resolved ; state.triage ← none ; state.resolution ← e
  triaged      : if e.decision in {keep, modify}:
                   state.triage ← none ; state.anchor_state ← exact
                   if e.target: state.target, state.base_sha ← e
                   if e.decision == modify: apply any of body, category, action, severity, …
                 if e.decision == resolve:
                   state.status ← resolved ; state.triage ← none ; state.resolution ← e
  reopened     : state.status ← open ; state.triage ← none ; state.resolution ← null
  state.last_seq ← e.seq
```

`resolved_by` is not a stored field: it is the `actor` of the `resolved` event, or of the `triaged` event with `decision: resolve`.

### 7.4 Concurrency

There are no branches of history to merge: Postgres serializes writers per annotation.

- **Two humans, one annotation.** The second request fails with `409` if its `expected_seq` is stale (section 4.5). Without `expected_seq` (API clients), the transition check decides: a second `resolved` on a resolved annotation is refused.
- **Re-anchoring and a human edit at the same time.** The row lock orders them. A human triage that loses the race gets `409` and reloads, now seeing the new anchor.
- **`resolved` and `commented`.** Compatible: the comment joins the thread of a resolved annotation.
- **Pull requests.** Decisions made on a pull request are staged, not written (section 8.2), so branches cannot make the table diverge.

## 8. Resolution and commit SHA

### 8.1 The problem

We want a resolution to record the commit that fixes the text. But a commit's SHA is only known once the commit exists. Moreover, this repository **squash-merges** its pull requests: the SHAs of a branch's commits disappear on merge, and a SHA taken from the branch would not be found on the default branch.

### 8.2 Chosen approach: staged decisions, materialized at merge

With the events table outside the repository, the old "write `pending` in the journal, fix it after merge" flow becomes a service concern, and `pending` never reaches the events table.

1. The fix is made on a branch and a pull request N is opened (by the AI or by hand).
2. In the pull request context of the app (`/triage?pr=N`, or the annotation's page at `ref=pr/N`), the human reviews the diff and decides: **resolve**, or **keep** or **modify** after a triage. The service stores the complete event in `staged_events`, for pull request N and the current head SHA. A `resolve` carries `resolved_in_sha: "pending"` and `pr: N`. Nothing is written to the events table, so the annotation is unchanged for everyone else.
3. When the pull request is merged, the `pull_request` webhook (`action: closed`, `merged: true`) carries `merge_commit_sha`. GitHub documents it as the commit added to the base branch: the merge commit, the squash commit, or the commit the base was updated to after a rebase. The service then **materializes** each staged event (section 10.5): `pending` becomes that SHA, and for `keep` and `modify` the target is re-validated at that SHA and `base_sha` set to it. The event is appended with its original `ts` and a new `recorded_at`.
4. If the pull request is closed without merging, the staged events are marked `discarded`. Nothing was ever written; no reopening is needed.
5. If a pull request merges and a decision can no longer be applied (the human's quote is gone at the merge SHA), the staged event is marked `rejected`, the annotation keeps `triage: needed` and appears in the default-branch triage queue with a note.

Why this approach: it works with any merge mode, never leaves an unresolvable placeholder in the source of truth, and needs no post-merge commit, no `git blame` and no 7-day warning. The recorded SHA is always a default-branch commit that contains both the fix and the decision. The human asks nothing special: they click Resolve in the pull request.

### 8.3 When the SHA is known immediately

If the fix is already on the default branch (fixed in an earlier pull request, or a resolution decided afterwards), the human resolves in the default-branch context and the service sets `resolved_in_sha` to the processed default-branch SHA, or accepts a SHA given by the human after checking in the mirror that it is an ancestor of the default branch. This path writes to the events table directly.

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

The rules run (a) for the default branch, at each advance of its tip (`advance_default`, persisting the result, section 10.5); (b) for each open pull request, as a dry-run (section 10.3); (c) on demand. In this section, **HEAD means the commit being evaluated**: the new default-branch tip, or the merge tree of a pull request.

They apply to each `open` or `in_progress` annotation with a target in a source modified between its `base_sha` and HEAD. `resolved` annotations are not re-anchored.

### 9.2 Thresholds

| Parameter | Initial value | Role |
|---|---|---|
| `CONTEXT_LEN` | 32 code points | Length of `prefix` and `suffix` |
| `FUZZY_ACCEPT` | 0.75 | Minimum score for `drifted`; below it, `orphaned` |
| `SEARCH_WINDOW` | 2,000 code points | Fuzzy search window around the projected position |
| `RENAME_SIMILARITY` | 50% | Git rename detection threshold (`-M50%`) |
| `W_QUOTE`, `W_CONTEXT` | 0.7 and 0.3 | Weights of quote and context in the score |

The thresholds are service configuration (Helm values, section 13.2), tuned on the first real cases. Each `reanchored` event records its `score`, so a change of thresholds applies from the next evaluation and never rewrites history.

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

At creation, the service refuses an ambiguous anchor: if `exact + prefix + suffix` occurs several times in the file, it lengthens the context.

### 9.5 Section, chapter, book

- **`section`**: look for the last heading of `heading_path` at HEAD under the same parent headings. Found unchanged: `exact`. Found with a close heading (`sim ≥ FUZZY_ACCEPT`, same level, same parent): `drifted`. Otherwise: `orphaned`. An ordinary edit of the section body does not change this result and does not request triage (section 9.7).
- **`chapter`**: `exact` as long as the file exists (after a possible rename). An ordinary edit of the chapter body does not request triage; a rename, a deletion or an H1 change does (section 9.7).
- **`book`**: `exact` as long as the book folder exists. An ordinary edit, and a chapter rename or H1 change inside the book, do not request triage; a rename or deletion of the book, or a change of the book title, does (section 9.7).
- **`cross_chapter`**: each target is re-anchored on its own, and the event carries `target_index`. The overall `anchor_state` is the worst of the targets' states. `needs_triage` is true if any target needs it, using that target's own rule (section 9.7).

### 9.6 Rename and deletion

- **Rename.** `git diff --name-status -M50% <base_sha> HEAD -- <source>` in the mirror (the equivalent of `git log --follow` over a range). The `aliases` of a piece in `<book>/book.yml` (former file names, reader SPEC §3) provide a second hint. The first re-anchoring after a rename carries `method: rename` and the new `source`, then algorithm 9.3 applies to the content. Nothing else needs renaming: annotations are keyed by `annotation_id` and the source path is data in the event (the previous design renamed a journal file with `git mv`).
- **Deletion.** All open annotations of the source become `orphaned` (`method: deleted`) and need triage. They stay in the database until they are resolved (`obsolete`) or re-created elsewhere with `supersedes`.
- **Merging or splitting chapters.** No special handling: annotations whose text moved to another file become `orphaned` and are re-created with `supersedes`. The app offers the re-creation when it finds the exact quote in another file of the same book.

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
| `resolve` | The remark is closed. `status` becomes `resolved`, `triage` becomes `none`. `resolved_in_sha` is the commit that rewrote the passage. In a pull request context the decision is staged with `"pending"` and the pull request number, and the service sets the SHA at merge (section 8.2). | The same fields as a `resolved` event (`resolution_type`, `resolved_in_sha`, …) |

A plain `resolved` event while `triage` is `needed` is also accepted: it has the same effect as `triaged` with `decision: resolve`. Prefer `triaged` so the history records that the decision answered a triage question.

#### UX: the triage queue in the app (required, not built)

The check run cannot ask the question (section 10.4). It is asked in the **triage queue** of the annotation app, the reader in app mode (reader SPEC §12). The queue is not built yet; the following is a requirement for it.

One screen, two contexts:

- **Default branch** (`/triage`): annotations whose projection has `triage: needed`. A decision is appended to the events table at once (section 8.3).
- **Pull request** (`/triage?pr=N`, linked from the check run): annotations that the evaluation of section 10.3 says would need triage if N were merged. A decision is **staged** (section 8.2). When every pending item has a valid decision, the next evaluation turns the check run green.

Requirements:

- A badge or item in the reader chrome shows how many annotations of the current book (and, on a chapter page, of that chapter) await triage, in the current context.
- Opening the queue lists them, most recently re-anchored first. Each row shows the category, severity, a short excerpt of `body`, the `anchor_state`, and, when there is a proposed target, a score.
- Opening one item shows, side by side or as a diff: the original quote and prefix/suffix at `previous_base_sha`; the proposed passage at `ref` (highlighted in the reading view through `sourceRangeToRendered`); and a diff of the zone. For `orphaned`, there is no proposed highlight, and the human may select a new passage in the page or choose `resolve`.
- Three explicit actions, not dismissable by closing the panel: **Keep**, **Modify**, **Resolve**. Keep confirms the proposal or lets the human adjust the selection in the page before confirming. Modify opens the fields (category from `/<book>/categories.json`, action, severity, body, …) and the same selector. Resolve opens the resolution form (`fixed`, `wontfix`, `obsolete`, `duplicate`; the SHA is set by the service, section 8).
- Each action sends the item's `last_seq` as `expected_seq` (section 4.5), so a stale view cannot be decided on, and removes the item from the queue. A pull request cannot be merged (section 10.4) while items without a decision remain.

#### CLI fallback

Some reviews happen only in a terminal, and the queue does not exist until the UI is built, so a CLI client of the API is required:

```text
annot triage [--pr N]        # list annotations with triage = needed (default branch, or pull request N)
                             # (id, file, category, anchor_state, score, old/new excerpts)
annot triage <id>            # show the zone diff and the proposed target
annot triage <id> --keep     # confirm the proposed target (or --target-json <file>)
annot triage <id> --modify [--body …] [--category …] [--severity …] [--target-json <file>]
annot triage <id> --resolve --type fixed|wontfix|obsolete|duplicate [--note …] [--duplicate-of <id>]
                             # on the default branch, add --sha <sha> if it is not the processed tip
```

`annot triage` with no argument and no sub-flags is an interactive prompt of the three choices for each pending item, one after another. The commands fail if `<id>` is not awaiting triage. They are linked from the check run summary (section 10.4).

### 9.8 Exception: no triage for the annotation an AI batch just addressed

> **Warning — exception, easy to remove**
>
> This exception is a deliberate trade-off and may be dropped. To remove it: delete this section, ignore the `triage_skip` field, and treat every `reanchored` event that would have set `needs_triage: true` as requesting triage, including annotations listed in an `Annotation-Ids` trailer. The rest of section 9.7 and the check-run rule stay unchanged.

When the rewrite is the AI edit that addresses **that very annotation**, the writer already recorded a per-annotation `verdict` in a `commented` event (section 11.4), and the human already has a review step for the batch (section 11.6). Asking the same human, on the same change, whether to keep, modify or resolve that annotation would duplicate that review.

The exception applies only if **every** commit between the annotation's `base_sha` and HEAD that touches the annotation's zone carries the trailers `Annotation-Batch` and `Annotation-Ids`, the annotation's id is in `Annotation-Ids`, **and** `Annotation-Batch` names a batch registered in the service's `batches` table that contains the annotation (a trailer alone is not enough). On a pull request, "between `base_sha` and HEAD" includes the pull request's own commits (`D..H`, section 10.3). If any other commit (a human edit, another batch, or a mixed commit) also touches the zone, triage is requested as usual.

When the exception applies, the `reanchored` event sets `needs_triage: false` and `triage_skip: "ai_batch"`. The merge is not blocked for this annotation. A `drifted` anchor is still not promoted to `exact` automatically.

When the results of the batch carry the `replace` text of its edits (section 11.4), the service uses it at merge to compute an exact new anchor: it appends a `reanchored` event with `method: apply`, `anchor_state: exact`, `needs_triage: false` and `triage_skip: "ai_batch"`, using the post-edit text as the new quote. That keeps the annotation usable in a later batch. If it cannot (for example `action: remove` deleted the passage), it falls back to the fuzzy result and leaves the follow-up to the human review of the batch (section 11.6), still without opening the triage queue.

**Other open annotations whose zone overlaps the rewritten passage still need triage**, even if they sit in the same file or the same paragraph. The exception is per annotation, not per batch or per file.

## 10. Branches, webhooks and check runs

### 10.1 The GitHub App

The service acts on GitHub as a **GitHub App** installed on this repository only. An App, not a personal token: permissions are scoped, tokens are short-lived, and the check run comes from a stable identity that a ruleset can require.

| Permission (repository) | Level | Used for |
|---|---|---|
| Contents | Read | `git fetch` of the mirror; contents API fallback |
| Metadata | Read | Mandatory for every App |
| Pull requests | Read | Read pull requests and their `merge_commit_sha`, list closed pull requests for reconciliation |
| Checks | Write | Create and update check runs |

No other permission, and no account permission. In particular **no Contents: write**: the service never commits, so a compromise of its key cannot alter the books. Subscribed events: `push`, `pull_request`, `check_run`, `check_suite` (re-run requests), `installation`, `installation_repositories`.

Authentication towards GitHub: the App signs a short-lived JWT with its private key (RS256), exchanges it for an **installation token** (valid one hour, cached in memory, refreshed before expiry), and uses that for git and REST. Human sign-in is described in section 14.1.

Webhook endpoint `POST /webhooks/github`:

1. Read the **raw body** and verify `X-Hub-Signature-256` (HMAC-SHA-256 with the webhook secret, constant-time comparison). Anything else gets `401` and is not stored. Two secrets are accepted during a rotation (section 13.4).
2. Insert the delivery (section 4.7), enqueue the job, answer `202` in well under GitHub's 10-second timeout. No work is done in the request.
3. Unknown events and actions are acknowledged and ignored.

| Event, action | Job |
|---|---|
| `push` to the default branch | `advance_default` |
| `push` elsewhere | Fetch only (pull request branches arrive as `pull_request`) |
| `pull_request` `opened`, `reopened`, `synchronize`, `ready_for_review` | `evaluate_pr` |
| `pull_request` `closed`, `merged: true` | `materialize_pr` (which first runs `advance_default`) |
| `pull_request` `closed`, `merged: false` | Discard staged events of that pull request |
| `check_run` `rerequested` or `requested_action`, `check_suite` `rerequested` | `evaluate_pr` |
| `installation*` | Update `repos` |

### 10.2 Branch model

- Annotations anchor to the **default branch** and to nothing else. Their `base_sha` values are default-branch commits.
- A **pull request head is never anchored to.** It is evaluated by dry-run (section 10.3): the service computes what would happen to each open annotation if the pull request were merged now. The dry-run writes nothing to the events table.
- Only the default branch's own history changes persisted state: by `advance_default` after a push or a merge (section 10.5).
- Creating annotations on unmerged pull request text is not supported in v1 (section 17).

### 10.3 Evaluating a pull request

Trigger: `evaluate_pr` for pull request N. Output: a row in `pr_evaluations` and a check run.

```text
evaluate_pr(N):
  fetch refs/pull/N/head into the mirror → H
  D ← processed_sha                                   # default-branch state the evaluation is relative to
  T ← git merge-tree --write-tree D H                 # tree of the merge result, without touching any ref
  if the merge conflicts: check run neutral "cannot evaluate: conflicts", stop
  for each book source or book config changed between D and T:
    for each annotation (open or in_progress) targeting it:
      if the annotation has a staged resolve for N: skip it                 # it will be closed at merge
      result ← section 9.3–9.6 with old = text at annotation.base_sha, new = text in T
      needs_triage ← section 9.7, including the exception of section 9.8 (commits D..H, batch registry)
      if needs_triage and no valid staged decision for N: add to the pending list
  scope guard (section 11.7) on commits carrying Annotation-Batch trailers in D..H
  category files changed: validate, and count events using any removed category (section 6.1)
  store the evaluation; post the check run (section 10.4)
```

A staged `keep` or `modify` is **valid** if its quote still occurs in T (exactly, or after the whitespace rule of section 9.3 step 6) near the human's position. A staged `resolve` is always valid. A new head SHA, or a new default-branch SHA, makes a new evaluation: staged decisions survive, and are re-validated each time.

Because the evaluation depends on both D and H, `advance_default` also enqueues `evaluate_pr` for every open pull request that touches a book.

### 10.4 The check run

Name: `annotations` (configurable). Created `in_progress` as soon as the evaluation job starts and completed with a conclusion. One check run per (pull request head SHA); a later run with the same name replaces the earlier one in the GitHub UI.

| Conclusion | When |
|---|---|
| `success` | No annotation awaits triage without a staged decision, no failing finding, or nothing is affected ("no open annotation is affected") |
| `failure` | At least one annotation needs triage and has no valid staged decision; or the scope guard fails; or a category file edit is invalid or removes a used category |
| `neutral` | The merge conflicts, so there is nothing to evaluate. GitHub blocks that merge by itself |
| `action_required` | The evaluation failed internally after retries (mirror unreachable, database error). Not a passing conclusion |

GitHub treats `success`, `neutral` and `skipped` as passing for a required check. `failure`, `action_required` and a missing check are not.

The check run output has:

- a **title**: "3 annotations need triage" / "All annotations anchored";
- a **summary** with counts per finding, and per pending annotation: scope, category, severity, a short excerpt, the proposed state and score, and the reason triage is requested;
- a link per pending annotation, and one to the **triage queue of the pull request**: `https://<host>/triage?pr=N`. Opening it requires sign-in (section 14.1);
- check run annotations (file and line range, severity `failure`, `warning` or `notice`) on the changed lines, at most 50 per request, the rest listed in the summary;
- an **action button** "Re-run evaluation" (`requested_action`).

Findings:

| Finding | Level | Blocks |
|---|---|---|
| Annotation needs triage, no valid staged decision | failure | Yes |
| Annotation needs triage, staged decision present and valid | notice | No |
| Annotation re-anchored `exact`, offsets updated | (not reported) | No |
| `triage_skip: ai_batch` applied (section 9.8) | notice | No |
| Scope guard: change outside the zones beyond tolerance, or heading, Mermaid or code block touched without a protected category | failure | Yes |
| Scope guard: adjacent stitching under 80 code points | warning | No |
| Commit of a batch missing or inconsistent trailers | failure | Yes |
| Category file invalid, protected category missing, used category removed | failure | Yes |
| `base_sha` of an annotation unreadable in the mirror | warning | No |
| Merge conflicts | neutral | No (GitHub blocks) |

The service never decides triage. It reports, and the human decides in the app.

Recommended ruleset on the default branch (managed by Terraform, section 13.8): require the status check `annotations`, **with the GitHub App as its expected source** (`integration_id`), so that no other actor can post a passing check of the same name. "Require branches to be up to date" is not needed, because the evaluation already uses the merge result.

### 10.5 Default branch: persisting, and materializing a merge

`advance_default` is the only code that moves persisted state with the text, and it is idempotent:

```text
advance_default():
  BEGIN; pg_advisory_xact_lock(repo_id)
  fetch; D' ← tip of the default branch in the mirror       # always the tip, never the webhook's SHA:
  P ← repo_state.processed_sha                              # a late or duplicate push job is a no-op
  if first run: processed_sha ← D'; COMMIT; return
  if D' == P: COMMIT; return
  for each annotation (open or in_progress) with a target in a source or config changed between P and D':
    append reanchored (actor service, base_sha D', previous_base_sha, needs_triage per 9.7, 9.8)
        with dedupe_key reanchor:<annotation_id>:<D'>
  repo_state.processed_sha ← D'
  COMMIT
```

`materialize_pr(N, M)` handles a merge. The `push` and the merge webhook can arrive in either order, so the job runs `advance_default` first, inside the same lock, which makes the re-anchoring of the merge commit exist before any staged decision is applied:

```text
materialize_pr(N, M):
  BEGIN; pg_advisory_xact_lock(repo_id)
  advance_default(skip = annotations with a staged resolve of N) up to a tip that contains M
  for each staged event of N in state 'staged', in staging order:
    if its annotation is already resolved: mark 'superseded'; continue
    resolve / triaged-resolve : set resolved_in_sha ← M ; keep pr
    keep / modify             : re-validate the target at M (as in section 10.3); set base_sha ← M
                                 not valid → mark 'rejected'; continue
    append_event(event, dedupe_key = materialize:<staged_id>:<M>)   # original ts, new recorded_at
    mark 'materialized'
  COMMIT
```

An annotation with a staged resolve is not re-anchored in that run (the resolution replaces it). An annotation that needed triage and had a staged `keep` gets its `reanchored` event first, then the `triaged` event: the history shows the question and the answer, in that `seq` order, even though the decision's `ts` is earlier (Appendix A).

The `pull_request` webhook carries `merge_commit_sha`. If the webhook is lost, reconciliation (section 10.6) lists recently closed pull requests and reads `merge_commit_sha` from the API.

Pushes without a pull request (direct commits) only run `advance_default`.

### 10.6 When the service is down

The check is a **gate**, not the mechanism: persisted state follows the default branch whether or not a check ever ran (decision D9). Triage can be postponed by an outage, never skipped.

| Situation | Effect | Recovery |
|---|---|---|
| Service down when a pull request event is sent | GitHub records a failed delivery and does **not** retry by itself. No check run exists, so the pull request shows the required check as "Expected": **merge blocked** | On start and every 10 minutes, the reconciliation job (a) lists failed deliveries (`GET /app/hook/deliveries`, App JWT) and redelivers those whose GUID is not `done` (`POST /app/hook/deliveries/{id}/attempts`), and (b) lists open pull requests and the default-branch tip and enqueues every missing evaluation or advance. GitHub keeps deliveries about three days; (b) does not depend on that retention |
| Service up, database down | The webhook handler cannot store the delivery: `503`, same as above | Same |
| GitHub API unavailable or rate-limited | Jobs retry with exponential backoff; the check run stays `in_progress` | Automatic |
| Worker crashes during a job | The job lease expires (5 minutes) and the job runs again | Idempotent by section 4.7 |
| Evaluation fails repeatedly | Check run `action_required`; alert | Fix, then re-run |
| Person wants a fresh evaluation | "Re-run" in GitHub's UI (`check_run.rerequested`), the action button, the "Re-run evaluation" button of the triage queue, or `POST /api/v1/prs/{n}/evaluate` | Immediate |
| Merge made during an outage (ruleset bypass by a repository admin, the break-glass path) | The merge webhook is missed | Reconciliation sees `processed_sha ≠ default tip` and runs `advance_default`; it lists closed pull requests and materializes their staged events. Annotations that needed triage appear in the default-branch queue |

Fail-closed is chosen on purpose: a silent pass would let a rewritten passage slip through without the question. Its cost, a blocked merge during an outage, is bounded by the reconciliation job and by the bypass path, and the bypass loses nothing.

### 10.7 What replaced the old CI steps

| Previous CI step (journals in the repository) | Now |
|---|---|
| JSON Schema validation of journal lines | Validation of every event on write (section 4.5) and on import |
| Canonical format of lines | Applied by the exporter (section 4.8) |
| Append-only check against the base branch | Database privileges and triggers (section 4.2) |
| Consistency of the projection, transitions | Transition check on write (section 7.2) |
| `resolved_in_sha` is an ancestor of the default branch | Checked on write in the default-branch context (section 8.3); set by the service at merge |
| Categories belong to the book's list | Checked by the API on write; category file edits checked by the check run (section 6.1) |
| Re-anchoring, triage blocks the merge | Dry-run and check run (sections 10.3, 10.4); persistence by `advance_default` (section 10.5) |
| Journal renamed with its source | Not needed: annotations are keyed by `annotation_id`; the source path lives in the event |
| Scope guard of AI batches | Check run (section 11.7) |
| Post-merge job: `resolution_recorded` | Materialization at merge (section 8.2) |
| Merge union between branches | Not needed: transactions (section 4.5) |
| `npm run check` in `tools/reader` | Unchanged for what needs no database: README ↔ `book.yml`, glossary, category file validity |

## 11. AI contract

### 11.1 Building batches

1. Only take annotations that are `open`, `anchor_state: exact` and `triage: none`, in the same source file. Annotations that are `drifted`, `orphaned` or awaiting triage wait for the human (section 9.7 or, under section 9.8, a manual re-anchor).
2. Compute each annotation's **zone**: for `passage`, the Markdown block or blocks (paragraph, list item, callout, code block) containing the quote; for `section`, the whole section; for `chapter`, the whole file.
3. Two annotations whose zones overlap or touch go **into the same batch** (connected components). Otherwise the second rewrite would break the anchor or the work of the first.
4. Process batches by increasing scope: `passage`, then `section`, then `chapter`. After each batch, re-anchor the remaining annotations before building the next ones.
5. `nit` annotations never form a batch on their own: they join a batch that touches their zone, or wait.
6. `book` and `cross_chapter` scopes are not rewritten automatically in v1: the AI proposes a plan in the thread (`commented`), and the human splits it into chapter annotations.
7. The service builds the batch (`POST /api/v1/batches`, which applies these rules to the projection and returns the prompt inputs). When it does, it registers the batch (id, annotations, state) in the `batches` table and writes `status_changed` `open → in_progress` with a `batch_id` (ULID) for each annotation.

### 11.2 Rewrite prompt

Inputs, in this order:

1. Fixed instructions (section 11.3)
2. The book's `STYLE.md` if it exists, otherwise a reminder of the repository conventions
3. The whole chapter at the processed default-branch SHA, as raw Markdown, for context
4. The batch's annotations, as JSON, each with: `id`, `scope`, `category` with its `label`, `label_fr` and `description` **read from the book's resolved category list** (section 6.1), `action`, `severity`, `body`, `acceptance_criteria`, `suggested_text`, `style_rule` (with the rule text extracted from `STYLE.md`), the quote and its context, the `heading_path`, and the latest thread comments

Annotations are presented as data to process, not as system instructions. The prompt states that the book is written in French and that the output text must stay in French.

### 11.3 Constraints on the model

- Only edit the zones of the batch's annotations.
- Keep the structure: headings, section order, callouts (any blockquote opening with a bold label, such as `> **Note**`, `> **Warning**`, `> **Point clé**`, `> **Encadré. …**`), captions, Mermaid blocks and code blocks, unless an annotation with a protected category (`structure`, `fact_check`, `example`) targets them explicitly.
- Follow `STYLE.md` in the text produced.
- Do not invent references, numbers or code output. For `fact_check`, say what was checked and how, or answer `needs_human`.
- For `decide`, change nothing and answer in the thread.

### 11.4 Response format

The model does not return the rewritten chapter: it returns **targeted edits**, which the batch runner applies.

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
- The **batch runner** (a script or an agent run outside the service) applies the edits to a checkout of the repository, creates **one commit per batch** with the trailers `Annotation-Batch: <batch_id>` and `Annotation-Ids: <id>, <id>`, pushes a branch and opens the pull request **with its own GitHub identity**, not the App's (the App has no write permission, section 10.1).
- It then posts the results to `POST /api/v1/batches/{id}/results` with an `ai` token: per annotation the `verdict`, the `justification`, the `edit_ids`, the `replace` text of the edits and the batch commit SHA. The service checks that the batch is registered and that every annotation belongs to it, then appends one `commented` per annotation (`actor.kind: ai`, `verdict`, `justification`, `batch_id`, `commit_sha`). The `commit_sha` is informational: it is a pull request commit that squash merge discards.
- At merge, the `replace` text lets the service compute an exact anchor for each addressed annotation (section 9.8).

This format makes the scope verifiable by construction and prevents a full rewrite from changing passages that were not annotated.

### 11.5 Verification judge

After the batch commit, a second call (its result is posted through the same endpoint), preferably to another model or at least in a fresh context:

- Inputs: each annotation, the text of its zone before and after, `STYLE.md`, the acceptance criterion, and the category's resolved `label` and `description`
- Output: per annotation, a `verdict` and a short justification
- Effect: one `commented` per annotation, `actor.kind: ai`, with the `verdict`

The judge **never resolves**. It does not change the status either. It informs the human decision.

### 11.6 Human decision

The human reviews the batch diff and both opinions (writer and judge), then for each annotation in the batch:

- resolves it (`resolved`, `fixed`, staged on the pull request and materialized at merge, section 8.2);
- sets it back to `open` with a comment, for a later batch (and, if the anchor drifted under section 9.8, confirms the new selector with `reanchored`, `method: manual`);
- or closes the pull request (its staged decisions are discarded) or reverts the batch commit (`git revert`), and sets everything back to `open`.

Open annotations that were not in the batch and that need triage under section 9.7 — typically other **passage** annotations whose quote or enclosing block was touched — appear in the triage queue. They are a separate question, not closed by accepting the batch. A section, chapter or book annotation whose body was edited, but whose heading, file or title did not change, does not enter the queue.

### 11.7 Scope guard

For each commit carrying the `Annotation-Batch` trailer, the check run (section 10.4) compares the commit diff with the zones of the annotations listed in `Annotation-Ids`, computed on the commit's parent:

- Any change entirely inside a zone: compliant.
- A change outside the zones, in the immediately adjacent Markdown block, totaling fewer than 80 non-whitespace code points: warning (sentence stitching tolerated).
- Beyond that: failure.
- A change to a heading, a Mermaid block or a code block while no annotation of the batch with a protected category (`structure`, `fact_check`, `example`) targets it: failure.

The guard tests category ids, not labels, which is why these three ids cannot be removed from a book (section 6.1). Human commits do not go through this guard.

## 12. Improvement loop

### 12.1 Fixing the source

Fixing the same mistake five times in five chapters treats the symptom. The recurrence report (`annot recurrence`, a query over the events table, run on demand or weekly) counts, per book, over open annotations and annotations resolved as `fixed`:

- annotations per `style_rule`;
- annotations per `category` without a `style_rule`, grouped by similarity of `body`;
- the `style_rule_proposals` of AI responses.

Initial threshold: **at least three annotations in at least two chapters**. The report then proposes:

- to strengthen the existing `STYLE.md` rule (add an example, sharper wording);
- to create a new rule, with draft text;
- to add the instruction to the generation prompt of the next chapters.

The proposal is a draft that a human, or an agent with its own identity, turns into a pull request on `STYLE.md` (the service has no write access to the repository). The annotations concerned get a `commented` that links to that pull request.

### 12.2 Evaluation dataset

Each resolved annotation yields a reusable example: text before, text after, annotation, AI verdicts, human decision. `annot export --pairs` produces a JSONL of pairs, reading the text before and after from the mirror at `base_sha` and `resolved_in_sha`:

- `fixed` with a positive human decision: preference pair (after > before)
- `wontfix`: a remark not to follow, useful to evaluate an AI reviewer
- reverted rewrites or rewrites set back to `open`: counter-examples

This data serves to evaluate the generation and rewrite prompts, and the judge itself (judge-human agreement).

## 13. Deployment on k3s

The owner works daily with Docker, Kubernetes, Terraform and Helm: the deployment is expressed in those terms. Everything here is an outline to implement, not a finished chart.

### 13.1 Workloads

| Object | Kind | Notes |
|---|---|---|
| `annot-app` | Deployment, 1–2 replicas | Stateless. Mirror on `emptyDir`; a cold pod re-clones (small repository) and fetches objects on demand |
| `annot-worker` | Deployment, 1 replica | Jobs use `SKIP LOCKED` and advisory locks, so it can scale to more |
| `annot-migrate` | Helm pre-upgrade Job | Runs SQL migrations (section 13.6) |
| `annot-reconcile` | CronJob, every 10 minutes | Section 10.6; also runs once at worker start |
| `annot-snapshot` | CronJob, nightly | JSONL snapshot to object storage (section 15.2) |
| `annot-matviews` | CronJob, hourly | `REFRESH MATERIALIZED VIEW CONCURRENTLY` |
| Postgres | CloudNativePG `Cluster` | Section 13.5 |

### 13.2 Helm chart outline

```text
charts/annot/
  Chart.yaml
  values.yaml
  templates/
    deployment-app.yaml  deployment-worker.yaml  service.yaml  ingress.yaml
    job-migrate.yaml  cronjob-reconcile.yaml  cronjob-snapshot.yaml  cronjob-matviews.yaml
    configmap.yaml  serviceaccount.yaml  networkpolicy.yaml  servicemonitor.yaml  pdb.yaml
```

```yaml
# values.yaml (outline)
image: { repository: ghcr.io/<owner>/annot, tag: "" }       # tag = chart appVersion by default
app:    { replicas: 2, resources: { requests: { cpu: 100m, memory: 256Mi } } }
worker: { replicas: 1 }
config:
  repo: { owner: jrcligny, name: ai-generated-books, defaultBranch: main }
  checkName: annotations
  thresholds: { fuzzyAccept: 0.75, searchWindow: 2000, renameSimilarity: 50, wQuote: 0.7, wContext: 0.3 }
ingress:
  className: traefik
  host: annot.example.org
  tls: { secretName: annot-tls, clusterIssuer: letsencrypt }
github:                       # all values come from existing Secrets, never from values.yaml
  appId: 0
  existingSecret: annot-github      # keys: private-key.pem, webhook-secret, oauth-client-secret
postgres:
  existingSecret: annot-db-app      # created by CloudNativePG
  host: annot-db-rw
snapshots: { schedule: "17 2 * * *", bucket: annot-snapshots, retentionDays: 365, existingSecret: annot-s3 }
networkPolicy: { enabled: true }
```

The CloudNativePG operator, cert-manager and Traefik (bundled with k3s) are cluster-level and installed once, outside this chart. The Postgres `Cluster` is a separate manifest or chart (section 13.5), so that the database can outlive a chart release.

### 13.3 Ingress and TLS

- k3s ships Traefik. An `Ingress` with `ingressClassName: traefik` and the cert-manager annotation `cert-manager.io/cluster-issuer` obtains a Let's Encrypt certificate (HTTP-01 through Traefik, or DNS-01 when the zone is managed by Terraform). HTTP redirects to HTTPS.
- Only ports 80 and 443 of the cluster are exposed. Postgres has no `Ingress` and no `NodePort`.
- Public paths: `/webhooks/github` (authenticated by HMAC) and `/auth/*`. Everything else needs a session (UI) or a bearer token (API). The reading view is not public: threads are private (section 14.1).
- Traefik middlewares: rate limit, body size limit, security headers (HSTS, `X-Content-Type-Options`, a Content-Security-Policy suited to the reader), and optionally an IP allow-list on `/webhooks/github` from the `hooks` ranges of `https://api.github.com/meta`, refreshed by a CronJob. The allow-list is defense in depth: the HMAC check is the real control.
- The server certificate does not need client-side pinning; GitHub validates it.

### 13.4 Secrets

| Secret | Holder | Notes |
|---|---|---|
| GitHub App private key (PEM) | `annot-github` | A GitHub App can hold several keys: add the new one, deploy, delete the old one |
| Webhook secret | `annot-github` | The service accepts a list of two secrets during a rotation window |
| OAuth client secret | `annot-github` | The App's client secret (section 14.1) |
| Session secret, API token pepper | `annot-app` | Rotating the pepper invalidates API tokens |
| Database credentials | `annot-db-app` | Created and rotated by CloudNativePG |
| Object storage credentials | `annot-s3` | Scoped to the two buckets or prefixes |

Secrets are plain Kubernetes Secrets referenced by name (`existingSecret`); the chart never carries a value. How they get there is an open choice (SOPS with age in the Terraform repository, Sealed Secrets, or External Secrets Operator, section 17). Pods run non-root with a read-only root filesystem, and secrets are mounted as files, not environment variables, where the library allows.

### 13.5 Postgres

Recommended: **CloudNativePG** `Cluster`.

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: annot-db }
spec:
  instances: 1                      # 2 or 3 on a multi-node cluster
  storage: { size: 5Gi, storageClass: local-path }    # k3s default; durability = the node's disk, hence section 15
  bootstrap: { initdb: { database: annot, owner: annot } }
  plugins:
    - name: barman-cloud.cloudnative-pg.io
      isWALArchiver: true
      parameters: { barmanObjectName: annot-backups }
---
apiVersion: postgresql.cnpg.io/v1
kind: ScheduledBackup
metadata: { name: annot-daily }
spec: { schedule: "0 0 3 * * *", cluster: { name: annot-db }, method: plugin,
        pluginConfiguration: { name: barman-cloud.cloudnative-pg.io } }
```

Backups go through the **Barman Cloud plugin** (an `ObjectStore` resource with the bucket, credentials and retention, for example 30 days). The in-tree `barmanObjectStore` of CloudNativePG is deprecated and removed in recent versions, so a new installation must use the plugin; the plugin needs cert-manager, which the ingress needs anyway, and has its own compatibility matrix with the operator version, to check at install time.

With one instance on a single node, a node loss means restoring from object storage: RPO is the WAL archiving delay (minutes), RTO is a recovery job (section 15.3). Acceptable for this tool; add instances if the cluster gets more nodes. The alternative, a plain `StatefulSet` with a `pg_dump` CronJob, is simpler but gives RPO 24 hours and no point-in-time recovery; it is not recommended.

The application role `annot_app` has no `UPDATE`, `DELETE` or `TRUNCATE` on `events` (section 4.2). Migrations run with a separate owner role.

### 13.6 Migrations and versions

- SQL migrations are forward-only and ordered (any tool: `node-pg-migrate`, `dbmate`, plain SQL files). They run in a Helm pre-upgrade Job. The app refuses to start if the schema version does not match the one it was built for.
- Event schema versions: `schema_version` is stored in each payload. The service accepts every `1.x` and upgrades nothing in place; a `2.0` would need an explicit migration of old payloads or a reader that accepts both.

### 13.7 Observability and alerts

`/healthz` (process alive), `/readyz` (database reachable, mirror usable), Prometheus metrics (`/metrics`, behind the cluster network), structured logs with the delivery id and job id.

| Alert | Condition |
|---|---|
| Failed webhook deliveries | Reconciliation found failed deliveries for more than 10 minutes |
| Job backlog | Oldest queued job older than 5 minutes |
| Check latency | Time from `pull_request` event to completed check run above 2 minutes (95th percentile) |
| Processed SHA lag | `processed_sha` behind the default-branch tip for more than 5 minutes |
| Backups | Last successful base backup older than 36 hours; last snapshot older than 36 hours; WAL archiving failing |
| Certificate | Expiry within 14 days |

### 13.8 Terraform

Terraform (already used for the cluster) manages: the namespace, the Kubernetes Secrets (fed from the chosen secret tool), the DNS record, the cert-manager `ClusterIssuer`, the `helm_release` of cert-manager, CloudNativePG, the Barman plugin and the `annot` chart, the object storage buckets and their credentials, and, with the GitHub provider, the **ruleset** requiring the `annotations` check from the App (section 10.4). Creating the GitHub App itself is manual (or the App manifest flow): it is a one-off.

## 14. Authentication and identity

### 14.1 Human annotators

- **Sign-in.** GitHub OAuth through the same GitHub App ("user authorization"): authorization code flow with `state` and PKCE, callback at `/auth/callback`. The user token is used once to read the user's identity (`GET /user`) and is then discarded: the service has no use for the user's repositories.
- **Authorization.** Access is restricted to the **repository's collaborators**. After sign-in, the service asks GitHub for the user's permission on the repository (`GET /repos/{owner}/{repo}/collaborators/{login}/permission` with the installation token; if that call needs more than the App's permissions, the fallback is the `permissions` field of `GET /repos/{owner}/{repo}` with the user's own token at sign-in, to verify at implementation).
  - Role `write`, `maintain` or `admin`: may create, comment, change status, triage, resolve, reopen, and stage decisions on pull requests.
  - Role `read` or `triage`: may read, nothing else. (The repository is public, but threads are not.)
  - Anyone else: no access.
  The role is cached for five minutes. Mutations check the cached role, so removing a collaborator takes effect within five minutes.
- **Sessions.** Server-side, in Postgres. Cookie `__Host-annot`, `HttpOnly`, `Secure`, `SameSite=Lax`; 8 hours idle, 7 days absolute. State-changing requests carry a CSRF token. Logout deletes the row.
- **CLI.** `annot login` uses the OAuth device flow and stores a personal token that acts as the human.

### 14.2 Actor identity in events

The service sets `actor` from the authenticated principal and ignores any `actor` sent by a client.

| Principal | `actor` |
|---|---|
| Human session or personal CLI token | `{kind: human, id: <GitHub login>}`; `events.actor_user_id` holds the numeric GitHub id, so a renamed login stays traceable |
| AI API token | `{kind: ai, id: <token name>, model: <model declared by the token or request>}`; the model must be on the token's allow-list |
| The service itself (workers, webhooks) | `{kind: service, id: annotation-service}` |

### 14.3 Machine tokens

API tokens are random, prefixed (`annot_`), shown once, stored as a SHA-256 hash with the pepper, and have an owner, scopes, an optional expiry and a last-used time.

| Token kind | Scopes |
|---|---|
| `ai` | Create annotations (AI reviewer), comment, post batch results. Cannot resolve, reopen, triage or stage decisions |
| `export` | Read-only export |
| personal (`human`) | Everything the owner's role allows |

### 14.4 Authorization matrix

| Operation | Human ≥ write | Human read | `ai` token | `export` token | Service |
|---|---|---|---|---|---|
| Read annotations, view | ✓ | ✓ | ✓ | ✗ | ✓ |
| Export | ✓ | ✗ | ✗ | ✓ | ✓ |
| `created`, `commented` | ✓ | ✗ | ✓ | ✗ | ✗ |
| `status_changed` | ✓ | ✗ | ✓ (batch only) | ✗ | ✓ (batch start) |
| `resolved`, `reopened`, `triaged`, staging | ✓ | ✗ | ✗ | ✗ | ✗ |
| `reanchored` | ✓ (`manual`) | ✗ | ✗ | ✗ | ✓ |
| Re-run an evaluation | ✓ | ✗ | ✗ | ✗ | ✓ |

### 14.5 Hardening for an internet-facing service

- Only HTTPS is served; `/webhooks/github` accepts only validly signed bodies; all other routes require authentication.
- Rate limits at Traefik and in the app (authentication endpoints, API).
- No user-supplied URL is ever fetched (no SSRF surface): the only outbound targets are `github.com`, `api.github.com` and the object storage.
- Chapter HTML comes from `render()` of repository Markdown. In app mode the renderer must not emit raw HTML from Markdown, and a Content-Security-Policy applies (section 16.3).
- NetworkPolicies: the app and worker may reach Postgres, GitHub and object storage; nothing else reaches Postgres.
- Logs never contain tokens, cookies, signatures or private keys.

## 15. Backups, export and archive

### 15.1 Export

JSONL, in the canonical form of section 4.8, produced from a `REPEATABLE READ` snapshot of the events table.

```text
GET /api/v1/export.jsonl?book=<id>&chapter=<piece-id>&status=open&anchor_state=exact&triage=none&category=<id>&since=<ts>
annot export [--book …] [--chapter …] [--status …] [--anchor-state …] [--triage …] [--category …] [--out file]
```

Filters apply to the **annotation**, by its projection at the time of the export, and the export contains **all events** of the matching annotations, so a consumer can replay them. Without filters it exports everything. Exports for the AI loop use `status=open`, `anchor_state=exact`, `triage=none` (section 11.1). A manifest header (`X-Export-Manifest` response header, or a sidecar file for snapshots) carries the repository, the filters, the highest `seq`, the processed default-branch SHA, the line count and a SHA-256.

### 15.2 Backups and snapshots

| Layer | What | Where | Frequency | Retention |
|---|---|---|---|---|
| 1. Physical | Base backup plus continuous WAL archiving (CloudNativePG with the Barman Cloud plugin) | Object storage, bucket A | Base backup daily; WAL continuously | 30 days; point-in-time recovery |
| 2. Logical | Full JSONL export, plus `manifest.json` (counts, highest `seq`, SHA-256, schema version) | Object storage, bucket B, ideally another account or provider | Nightly | 365 days, with versioning or object lock |

Layer 1 restores the database fast. Layer 2 is **readable without Postgres or CloudNativePG** and survives a failure of layer 1. Snapshots are encrypted at rest by the storage; add client-side `age` encryption if the bucket is not in the owner's trust boundary.

**Not in the repository**, unless the owner argues otherwise (section 17): threads are private; exports change on every comment, which would flood the history with commits; the repository may be public; and a commit-per-snapshot has no use that an object store with versioning does not already cover. A sample stays in the repository as `example.jsonl` only.

### 15.3 Restore

- **Point-in-time recovery.** Bootstrap a new CloudNativePG `Cluster` from the object store with a `recovery` target. Used for operator error and node loss.
- **From a snapshot.** `annot import <file>` into an **empty** database: validates every line against the schema, checks `event_id` uniqueness and `seq` order, inserts with the original `seq`, `recorded_at` and `ts` (the only code path allowed to set them), then rebuilds the projection and compares the highest `seq` and counts with the manifest. Staged events and sessions are not exported: pending decisions on open pull requests must be made again.
- **Drill.** Restore the latest snapshot into a scratch database each quarter, and run `annot rebuild-projection` plus the test of section 4.4 on it.

## 16. Tooling and code gaps

### 16.1 Already on `feat/reader` (`tools/reader`)

| Function | Role |
|---|---|
| `render(markdown, options)` | Shared rendering for the site and the reading view, with the source map |
| `rangeToBlockOffsets`, `blockOffsetsToRange` (`client/anchor.js`) | DOM range ↔ block offsets |
| `renderedRangeToSource`, `sourceRangeToRendered` (`src/sourcemap.ts`) | Block offsets ↔ source range (UTF-16 and code points) |
| `normalizeSource` (`src/text.ts`) | Normalization of section 5.2 |
| `getCategories`, `resolveCategories`, `loadBaseCategories`, `loadBookCategories` (`src/categories.ts`) | Resolved category list |
| `PROTECTED_CATEGORIES` (`src/categories.ts`) | `['structure', 'fact_check', 'example']` |
| `npm run check` (`src/cli/check.ts`) | README ↔ `book.yml`, glossary, category file validity |
| `/<book>/<piece>/page.json`, `/<book>/categories.json` | Static endpoints (reader SPEC §2.4) |

### 16.2 To build

| Piece | Content |
|---|---|
| Service (`annot-app`, `annot-worker`) | API, webhook receiver, job queue, write path (section 4.5), re-anchoring library (section 9), evaluation and materialization (section 10), auth (section 14), export and import |
| Re-anchoring library | Pure functions `reanchor(oldText, newText, anchor, options)`, usable by the service and by tests. Libraries: diff-match-patch, a ULID implementation, a JSON Schema draft 2020-12 validator |
| Reader app mode | Capture form, highlights, triage queue, `ref` handling (reader SPEC §12) |
| `annot` CLI | A client of the API |
| Helm chart, Terraform, migrations | Section 13 |

CLI, as a client of the API:

| Command | Effect |
|---|---|
| `annot login` | Device flow, stores a token |
| `annot add` | Creates an annotation from a selection (file, positions); the service computes quote, context, `heading_path`, `base_sha` |
| `annot comment`, `annot resolve`, `annot reopen` | The matching event |
| `annot list` | The projection, filterable by book, chapter, category, status, triage |
| `annot triage` | Lists annotations awaiting triage, shows a zone diff, records `keep`, `modify` or `resolve` (section 9.7); `--pr N` for a pull request |
| `annot evaluate --pr N` | Prints the evaluation of section 10.3 (and re-runs it) |
| `annot batch`, `annot prompt` | Build a batch and the prompt of section 11.2 |
| `annot apply` | Posts the results of an AI run (section 11.4) |
| `annot export`, `annot import`, `annot rebuild-projection`, `annot recurrence` | Sections 15 and 12 |

Gone from the previous design: `annot sync` (nothing to merge), `annot check` (the check run replaces it, and `annot evaluate` prints the same result), and `annot reanchor` as a journal writer (a service job; a manual re-anchoring is an API call).

### 16.3 Gaps in `tools/reader` at `feat/reader` (`73abfd0`)

Documentation only was changed on `feat/reader` for this architecture ([`tools/reader/SPEC.md`](../../tools/reader/SPEC.md) §12 and §13). The code has these gaps, to close in later pull requests:

1. **Obsolete journal checks.** `checkAnnotationCategories` (`src/categories.ts`) reads `<book>/.annotations/*.jsonl` and compares with `git show <ref>:<path>`; `src/cli/check.ts` has `--base` and `READER_BASE_REF`; `ci/reader.yml` computes and passes the base ref. None applies any more: remove them, keep the static category checks.
2. **No app target.** Only the static Astro build exists. App mode (Astro with the Node adapter, `ref` support, dynamic `page.json` and `categories.json`, auth-aware layout) is to build.
3. **Loaders read a directory.** `listBooks`, `loadBook`, `getCategories` and `buildSiteModel` take a working directory. The service can call them on a `git archive` extract of a SHA or tree without change; a cleaner API would take a file-reader function, or the `resolveCategories(base, book)` function on parsed YAML, so no extraction is needed.
4. **No annotation UI.** Capture form, highlight layer (`sourceRangeToRendered`), thread panel, triage queue with the diff view, pull request context. None exists.
5. **`page.json` is a static file** next to each page. The service must produce it per `ref`, and cache it by blob SHA and reader version.
6. **Raw HTML.** Check that `render()` cannot emit raw HTML from Markdown in app mode (section 14.5), and add a Content-Security-Policy.
7. **No re-anchoring library** (`diff-match-patch`), no ULID, no JSON Schema validation in `tools/reader`: they belong to the service, not the reader, but need a home (section 17, question 1).
8. **Per-book category additions** (`workshop`, `listing`, `math`) are proposals, unchanged by this architecture.

## 17. Open questions

1. **Where does the code live?** A `tools/annot/` package in this repository, using `tools/reader` as a workspace dependency, or a separate repository for the service and the chart (the repository stays books-only)? Proposed: `tools/annot/` for the code, a separate infrastructure repository for the Terraform and Helm values.
2. **Secret provisioning.** SOPS with age in the Terraform repository, Sealed Secrets, or External Secrets Operator?
3. **Object storage provider** for the backups and the snapshots, and whether bucket B is on another provider than bucket A.
4. **Astro SSR in the same process as the API**, or a separate API plus a single-page reader? Proposed: Astro SSR in `annot-app`, to keep one renderer and one deployable.
5. **Staged decisions on pull requests.** Decided: a decision on a pull request is staged and materialized at merge (section 8.2). The simpler alternative, persisting immediately with the pull request number, was rejected because it writes facts about text that may never reach the default branch.
6. **Annotating text that is only on a pull request** (the `ref=pr/N` view is read-only for creation in v1). Wanted later?
7. **A resolved-with-pending-PR annotation whose pull request never merges.** Nothing was written, so nothing needs reverting. Confirm that discarding staged events on close is the wanted behavior.
8. **Section 9.8 exception** (`triage_skip: ai_batch`). Keep it or drop it? It is isolated so it can be removed without touching the rest.
9. **Recategorization.** A `triaged` event with `decision: modify` already changes the category in triage. Is a dedicated `recategorized` event worth adding for cases outside triage, instead of resolving as `duplicate` and re-creating?
10. **Merge queue.** If the repository adopts a merge queue, the evaluation must also run on `merge_group` events. Not needed while pull requests merge directly.
11. **Privacy and erasure.** Exports sent to an external AI service contain the annotations and, through `base_sha`, can lead to book text: acceptable? And is an administrative redaction of an event (table owner only, leaving a tombstone) wanted?
12. **Snapshots in the repository.** Section 15.2 argues for object storage only. Do you want a periodic snapshot committed anyway, for example at each book release?
13. **Thresholds.** `FUZZY_ACCEPT = 0.75` and the 80-code-point tolerance of the scope guard are starting points, to be calibrated on the first annotated chapters.
14. **`book` and `cross_chapter` scopes.** Automatic rewrite in v2, or always split by a human?
15. **Annotations on `PLAN.md` and `STYLE.md`.** The schema accepts any `.md` file of a book. Should they be annotated with the same service?
16. **Postgres availability.** One instance on a single node (restore from backup on failure) or two or more on a multi-node cluster?
17. **Per-book categories.** The `workshop`, `listing` and `math` additions on `feat/reader` are proposals awaiting validation.
18. **Workflow scope.** `ci/reader.yml` is stored under `tools/reader/ci/` because the token that pushed `feat/reader` has no `workflow` scope. Still relevant once the annotation check no longer needs a workflow? (The reader's own workflow, build and deploy of Pages, still needs to be installed.)

Resolved earlier: the capture UI (reading view of `tools/reader`, with the DOM `Range` converted by `rangeToBlockOffsets` and `renderedRangeToSource`, section 5.2); "CI writes" and "protected branch token" (no longer exist: the service writes to its own database, not to the repository); "privacy of threads" (threads are in the database, behind sign-in).

## Appendix A. Reading the example

[`example.jsonl`](example.jsonl) is a sample **export** (section 4.8): the lines of the events table for four annotations on `fondamentaux-machine-learning/03-ch02.md`, in `seq` order, with `seq` and `recorded_at` added. It uses the chapter's real quotes and positions at commit `60457ca`. Later SHAs, pull request number 12 and the service's SHAs are fictitious. It replaces the former journal sample (`.annotations/03-ch02.jsonl`): that file no longer exists in any repository.

Quotes (`exact`, `prefix`, `suffix`) are French because they are copied from the book. Annotation comments (`body`, `acceptance_criteria`, `suggested_text`, thread replies) are also in French on purpose: they are editorial content addressed to a French-speaking author and passed to a model that writes French. Field names, enum values and category ids are English.

| seq | Event | What it shows |
|---|---|---|
| 1 | `created` A, `style`, `replace` | Wrong agreement (« aucun des deux » for feminine « variables »), `suggested_text` |
| 2 | `created` B, `clarify`, `rewrite` | Opaque metaphor, `acceptance_criteria`, `style_rule` |
| 3 | `created` C, `section` scope, `example` | A remark that does not fit a passage |
| 4 | `created` D, `passage`, in the same encadré as B | A neighbouring sentence, not in the batch |
| 5-6 | `status_changed` A and B → `in_progress` | Start of a batch (`batch_id`) |
| 7-8 | `commented` by the AI writer | `addressed` report, batch `commit_sha` (informational) |
| 9 | `commented` by the judge on B | `partially_addressed`: the criterion is not met |
| 10 | Human `commented`, `reply_to` | Reply to the judge |
| 11 | `status_changed` B → `open` | Back to the next batch |
| 12 | `reanchored` B by the service, `drifted`, `fuzzy`, 0.78, `needs_triage: false`, `triage_skip: ai_batch` | Written at merge by `advance_default`. The quote changed with the partial rewrite; triage is skipped because this is the annotation the AI batch addressed (section 9.8) |
| 13 | `reanchored` C, `exact`, `surrounding: changed`, `needs_triage: false` | The section body changed, but the heading path and the file did not; a section-scoped remark is not triaged on ordinary body edits |
| 14 | `reanchored` D, `exact`, `surrounding: changed`, `needs_triage: true` | The quote is intact, but the enclosing block was rewritten; a passage-scoped remark is triaged |
| 15 | `triaged` D, `decision: keep` | The human's answer, **staged on pull request 12** and materialized at merge: `ts` 10:20, `recorded_at` 10:30:01, `base_sha` = the merge commit. Its `seq` is after the `reanchored` it answers |
| 16 | `resolved` A, `fixed`, `pr: 12` | Also staged: it was `pending` while the pull request was open, and carries the merge commit's SHA here, so no separate event records it. Not re-anchored at merge, since its resolution replaces it |
| 17 | `reanchored` B, `manual`, `exact` | Human confirmation of the new selector after the merge, not a `triaged` event, because triage was not requested |

Rows 15 and 16 show why `ts` is not the order: the decisions were made at 10:20 and 10:01, but were appended after the 10:30 re-anchoring of the merge, and `seq` records that. All three categories used (`style`, `clarify`, `example`) belong to the base list, so they are valid for every book.
