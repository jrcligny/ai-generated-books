# Review annotations: specification

Status: draft, schema version `1.0`. The annotation service described here is not implemented yet. Only what `tools/reader` provides exists (branch `feat/reader`, PR #22): the renderer, the source map, the category loader and the static category checks. This document defines the architecture, the data model, the rules and the integrations that the service must follow.

Architecture in one sentence: **a Postgres database owned by an annotation service is the source of truth; the service reads the books from GitHub, renders them with the same reader as the GitHub Pages site, receives GitHub webhooks on the default branch, and fills a triage queue; JSONL exists only as an export format.** Annotations are not stored in the book repository.

Language: this specification, the JSON Schema and all technical documentation are in English. The books stay in French, so quoted text (`exact`, `prefix`, `suffix`) is French. Annotation comments (`body`, `acceptance_criteria`, `suggested_text`, thread replies) are editorial content and may be written in French.

Related files:

- [`annotation-event.schema.json`](annotation-event.schema.json): JSON Schema (draft 2020-12) for one event. It is the contract of the `payload` column of the events table and of every line of a JSONL export. These three files stay here until the service repository exists, then they move (section 3.5).
- [`example.jsonl`](example.jsonl): sample **export** on Chapter 2 of *Fondamentaux du Machine Learning* (Appendix A)
- [`../../annotations/categories.base.yml`](../../annotations/categories.base.yml): base list of annotation categories (on `feat/reader`)
- [`../../tools/reader/SPEC.md`](../../tools/reader/SPEC.md): specification of the reader (renderer, source map, site URLs, endpoints, annotation-app mode, published package), on `feat/reader`
- [`../../tools/reader/README.md`](../../tools/reader/README.md): reader commands and usage, on `feat/reader`

The service itself will live in a separate repository; the placeholder name is `jrcligny/book-annotator` (to be confirmed, section 3.5).

## 1. Purpose

The books in this repository are AI-generated. Human review produces remarks on style, clarity, depth and structure. This system records them so that:

1. Each remark stays attached to the **passage** it targets, not to a line number, so that an edit elsewhere in the file neither moves nor invalidates it.
2. Remarks are stored as **events in Postgres**, the source of truth, in an append-only table (section 4). They are not stored in the book repository. **JSONL is an export format** for the AI that improves the text and for archive snapshots (section 15).
3. Each remark carries a **category** from the book's closed list of categories (section 6.1).
4. A resolved remark records the **SHA of the commit on the default branch** that addresses it.
5. Whenever a chapter changes on the default branch, the service re-anchors the remarks still open and fills the **triage queue** (section 10). It does not block merges.
6. If the passage of an unresolved annotation has been rewritten, a **human** is asked whether to keep, modify or resolve the annotation (section 9.7). The service never decides on its own and never blocks a merge.
7. Open remarks can be handed as-is to an AI that rewrites the text, then verified, without the AI editing outside the annotated passages (section 11).

### 1.1 Out of scope

- The code of the service, the Helm chart and the Terraform of the annotation stack: this spec fixes their behavior and gives outlines and pseudo-code where useful (sections 13 and 16). They will live in `jrcligny/book-annotator` (placeholder, section 3.5).
- The look and feel of the reading view (shadcn/ui, light and dark themes): see [`tools/reader/SPEC.md`](../../tools/reader/SPEC.md).
- The specific secret-provisioning tool and the S3-compatible object-storage provider: the chart stays agnostic (sections 13.4 and 15.2).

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
| Hunk | The authoritative passage anchor: the exact segment plus the context before and after it (`exact`, `prefix`, `suffix`), resolved from content like a diff hunk (section 5.1) |
| Anchor | What ties an annotation to its text: the hunk, an optional position hint, a heading path, `base_sha` |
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
| D4 | The service runs on the owner's k3s cluster, on a single **OVHcloud VPS**, reachable from the internet. | GitHub webhooks can reach it. Hardened ingress, VPS firewall and authentication (sections 13 and 14). |
| D5 | One renderer. | The reading view of the service is the reader of `tools/reader` in app mode, the same `render()` as the GitHub Pages site (reader SPEC §12). |
| D6 | The service only reads the repository. | GitHub App without write permissions on contents (section 10.1). Pull requests of the AI are opened by another identity (section 11.4). |
| D7 | The default branch is the only baseline. | Annotations anchor to default-branch commits. Pull request checks are a future option (section 10.6). |
| D8 | Humans decide. | Unchanged: triage, resolution and reopening are human only. |
| D9 | The service never blocks a merge. | A push to the default branch re-anchors open annotations and fills the triage queue (section 10). |
| D10 | The service lives in its own repository. | Placeholder `jrcligny/book-annotator` (to be confirmed). It consumes the reader as a versioned npm package, not a submodule (section 3.5). |
| D11 | Anchors are content-based hunks. | `exact` + `prefix` + `suffix` are authoritative; a stored position is an optional hint (section 5.1). |

Why not keep JSONL in the repository (the previous design): the journals needed `merge=union` plus conflict rules between branches, a CI that re-anchored and pushed commits, a squash-merge workaround with a post-merge job, comments public with the repository, and no way to query. A database removes those problems; what it costs is an exposed service to operate, which the owner already does with Kubernetes, Helm and Terraform.

### 3.2 Components

```text
                        GitHub  (repo, GitHub App, OAuth for humans)
                          │  ▲
       webhooks (HMAC)    │  │  git fetch, collaborator lookups
                          ▼  │  (installation token, short-lived)
 Internet ──▶ Traefik ingress (TLS, cert-manager) ──▶ annot-app  (Deployment)
                                                        │  API, webhook receiver, reading view (reader, app mode)
                                                        ▼
                                                     Postgres (CloudNativePG) ◀── annot-worker (Deployment)
                                                        │                          jobs: advance, reconcile
                                                        ▼                          git mirror (emptyDir)
                                     WAL + base backups, JSONL snapshots ──▶ object storage
```

| Component | Role |
|---|---|
| `annot-app` | HTTP: reading view and triage UI (reader in app mode), JSON API, webhook endpoint, OAuth callback, export endpoint. Stateless. |
| `annot-worker` | Consumes the Postgres job queue: advance the default branch, reconcile. May run in the same image as `annot-app` with another entrypoint. |
| Postgres | Events, projections, webhook log, jobs, sessions, tokens. |
| Mirror | Bare clone (`git clone --mirror`) used to read Markdown and configuration at a given SHA (section 5.5). A cache, rebuildable. |
| CronJobs | Reconciliation, JSONL snapshot, materialized view refresh (section 13.1). |
| GitHub App | Identity of the service towards GitHub (section 10.1). |

Technology constraints: TypeScript on Node ≥ 22.18, so the service can use the published reader package (`render`, `normalizeSource`, source map functions, loaders; reader SPEC §14); Postgres ≥ 16; the job queue is Postgres (`FOR UPDATE SKIP LOCKED`), no Redis or broker.

### 3.3 Where each thing lives

| Data | Lives in | Why |
|---|---|---|
| Chapters, `book.yml`, `glossary.yml`, `STYLE.md`, `books.yml` | Git repository | They are the books |
| `annotations/categories.base.yml`, `<book>/annotation-categories.yml` | Git repository, next to each book | Book configuration: reviewed in pull requests, versioned with the text (section 6.1) |
| Events and projections of annotations | Postgres | Source of truth |
| Webhook log, jobs, sessions, API tokens | Postgres | Operational state |
| Text at a given SHA | Mirror (cache) | Derived from git |
| Re-anchoring thresholds, check name, limits | Helm values (ConfigMap) | Service configuration (section 9.2) |
| Backups and JSONL snapshots | Object storage | Section 15 |
| Secrets | Kubernetes Secrets | Section 13.4 |

### 3.4 API surface

All JSON endpoints are under `/api/v1`. Clients send the type-specific fields of an event; **the service sets** `schema_version`, `event_id`, `ts`, `actor` (from the authenticated principal, section 14.2) and, for service events, `base_sha`. The completed event is validated against the JSON Schema before it is stored.

| Method and path | Purpose |
|---|---|
| `GET /<book>/<piece>/?ref=<sha>` | Reading view with highlights and capture (reader SPEC §12). `ref` defaults to the processed default-branch SHA |
| `GET /<book>/<piece>/page.json?ref=…`, `GET /<book>/categories.json?ref=…` | Reader endpoints (reader SPEC §2.4), served dynamically at `ref` |
| `GET /triage` | Triage queue of the default branch (section 9.7) |
| `GET /api/v1/annotations?book&chapter&status&category&triage&anchor_state` | Projection, filtered |
| `POST /api/v1/annotations` | `created` |
| `POST /api/v1/annotations/{id}/events` | `commented`, `status_changed`, `resolved`, `reopened`, `triaged`, and `reanchored` with `method: manual` |
| `GET /api/v1/annotations/{id}` | Projection and events of one annotation |
| `POST /api/v1/batches`, `POST /api/v1/batches/{id}/results` | Build a batch, ingest AI results (section 11) |
| `GET /api/v1/export.jsonl?…` | Export (section 15.1) |
| `POST /api/v1/reconcile` | Run `advance_default` if the tip has moved (section 10.4) |
| `POST /webhooks/github` | GitHub webhooks (section 10.1) |
| `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout` | Human sign-in (section 14.1) |
| `GET /healthz`, `GET /readyz`, `GET /metrics` | Operations (section 13.7) |

### 3.5 Repositories and the reader package

The annotation service, its Helm chart and the Terraform of the annotation stack live in a **separate repository**. The placeholder name is `jrcligny/book-annotator` (**to be confirmed** when the repository is created). This repository (`ai-generated-books`) stays the books, the category files, the reader and the GitHub Pages site. There is no `tools/annot/` here, and no separate infrastructure repository.

| What | Where |
|---|---|
| Books, `book.yml`, category files, GitHub Pages site | `jrcligny/ai-generated-books` |
| Shared reader library (`tools/reader`) | `jrcligny/ai-generated-books`, **published as a versioned npm package** (below) |
| This specification, `annotation-event.schema.json`, `example.jsonl` | This repository, `docs/annotations/`, **until** `book-annotator` exists; then they **move** there (below) |
| Service code (`annot-app`, `annot-worker`, `annot` CLI), Helm chart, SQL migrations | `jrcligny/book-annotator` |
| Terraform of the annotation stack | `jrcligny/book-annotator` (section 13.8). A ruleset requiring a check run is a future option (section 10.6) |
| The k3s cluster itself | Stays where it already is. This work does not take ownership of existing cluster Terraform |

**How the service consumes the reader.** It does not vendor `tools/reader` as a git submodule (a moving branch, no useful version, painful CI). It depends on a **versioned npm package** published from this repository, recommended via **GitHub Packages**, from a release workflow in `ai-generated-books` (a tag such as `reader-v1.2.3`). The contract of that package — semver, the `render()` API, the source map format, and which loaders are exported — is defined in the reader SPEC §14. The service pins a version in its lockfile. A breaking change of the reader is a new major of the package, adopted deliberately by the service.

**Event schema and this specification.** They stay in `docs/annotations/` of this repository for now, because `book-annotator` does not exist yet and the rules are still being written here. When that repository is created, the SPEC, `annotation-event.schema.json` and `example.jsonl` **move** there, and this tree is replaced by a short pointer. The service is the only writer and validator of events, so the schema must version with the code that stores the payload; keeping it here permanently would force every schema change to land in two repositories, or to be vendored and drift. Category files and the reader stay in this repository: they are book configuration and the shared renderer, reviewed with the text.

## 4. Data model

### 4.1 Tables

| Table | Content | Mutability |
|---|---|---|
| `repos` | Repository id, owner, name, default branch, installation id | Config |
| `events` | Every event (section 4.2) | **Append-only** |
| `annotations` | Projection: one row per annotation (section 4.4) | Maintained by the write path only |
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
  CHECK (coalesce(payload->>'resolved_in_sha','') <> 'pending')   -- 'pending' is not used; kept as a safety net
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
3. **No `pending` value.** Every `resolved_in_sha` in `events` is a real default-branch commit SHA (section 8.2). The schema does not accept the literal `pending`.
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
| `seq`, `recorded_at` | integer, date-time | Export only: position in the table and insertion time. They usually match `ts`; `recorded_at` can lag if a write is retried. |

| Type | Written by | Specific fields |
|---|---|---|
| `created` | Human or AI | `base_sha`, `scope`, `target` or `targets`, `category`, `action`, `severity`, `body`, and optionally `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`, `supersedes` |
| `commented` | Human or AI | `body`, and optionally `reply_to` (event_id), `verdict`, `batch_id`, `commit_sha` (informational: a branch commit may disappear on squash merge) |
| `reanchored` | **Service**, or human (`method: manual`) | `base_sha`, `anchor_state` (`exact`, `drifted`, `orphaned`), `method`, `score`, `target` (except `orphaned`), `previous_base_sha`, `needs_triage`, `surrounding`, `triage_skip`, `target_index` (cross_chapter) |
| `status_changed` | Service (batch start), AI or human | `from`, `to` (`open`, `in_progress`), `reason`, `batch_id` |
| `resolved` | **Human** | `resolution_type`, `resolved_in_sha` (a default-branch SHA), `pr` (optional pointer), `duplicate_of`, `note` |
| `reopened` | **Human** | `reason` |
| `triaged` | **Human** | `decision` (`keep`, `modify`, `resolve`); for `keep` and `modify`, `base_sha` and (for `keep`, always) `target`; for `modify`, any of `body`, `category`, `action`, `severity`, `acceptance_criteria`, `suggested_text`, `style_rule`, `tags`; for `resolve`, the same fields as `resolved` |

`resolution_recorded` does not exist: the SHA is written once, when the human resolves on the default branch (section 8.2).

A `triaged` event with `decision: modify` may change `category`, `action`, `severity` or `body` of an annotation that needs triage (section 9.7). There is still no general recategorize event outside triage (section 17, question 4).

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
2. **Jobs.** Each job has a deterministic key (`advance_default:<repo>`). A second insert with a key already queued or running is a no-op.
3. **Events written by the service** carry a `dedupe_key` (unique): `reanchor:<annotation_id>:<base_sha>:<target_index?>`, `batch:<batch_id>:<annotation_id>:start`. Re-running a job never duplicates an event.

Default-branch work for a repository (`advance_default`) additionally runs under `pg_advisory_xact_lock(repo_id)`, so two workers never advance the same repository at the same time.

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

An annotation is tied to a **text segment the way a diff hunk is**. The authoritative identity of a passage anchor is the segment itself plus the context before and after it. The location is resolved from that content, never from a stored position.

The representation follows the [W3C Web Annotation](https://www.w3.org/TR/annotation-model/#selectors) model (the one Hypothesis uses), with a stricter rule for the position:

- `TextQuoteSelector`: `exact` (the segment), `prefix` and `suffix` (the context). **This is the hunk. It is authoritative.**
- `TextPositionSelector`: `start`, `end` (exclusive). **Optional, a hint only.** Used to speed up a search or to break a remaining tie after content and `heading_path` have been tried. It is never enough to accept a match, it is not required to store or to re-anchor an event, and a stale position must be ignored. The field is optional in the schema so that a missing or dropped position cannot be mistaken for part of the identity of the anchor. The service fills it when it has it (at capture and after a successful re-anchoring).
- `heading_path`: enclosing headings, from `#` to the deepest, plain text without the hash signs. A secondary hint, used in disambiguation after the hunk and before the position.
- `base_sha`: default-branch commit at which `exact`, `prefix` and `suffix` (and the position, if present) are exact.

No line number is stored. A line added above shifts any positions; the hunk can still be found, and the service may update the optional position afterwards.

#### Context size

`prefix` and `suffix` are taken from the normalized source, immediately before and after `exact`, never from the rendered view:

| Parameter | Value | Rule |
|---|---|---|
| `CONTEXT_LINES` | 3 | Preferred context on each side, as **complete lines** (the default of a unified diff and of `git apply`) |
| `CONTEXT_MIN` | 32 code points | Floor when the adjacent lines are very short: extend further, still along line boundaries if possible |
| `CONTEXT_MAX` | 200 code points | Cap. Truncate at a line boundary if one falls in range, otherwise at a code point |

At the edges of the file the context may be shorter. At capture, if `exact + prefix + suffix` still occurs more than once in the file, the service lengthens the context up to `CONTEXT_MAX`; if it is still ambiguous, it refuses the annotation and the human extends the selection.

Three whole lines, rather than a fixed 32-code-point window, match the way a patch identifies a hunk in Markdown (short lines, lists, callouts) and give `git apply`-style fuzz a line to drop. The floor keeps a one-word line from leaving an empty side; the cap keeps events and the fuzzy scorer bounded.

### 5.2 Reference text and capture from the rendered view

All positions and quotes refer to the **raw Markdown source** (not to the rendered HTML), after normalization:

1. UTF-8 decoding
2. Line endings converted to `\n`
3. Unicode NFC normalization

This is `normalizeSource` in `tools/reader/src/text.ts`. Positions are counted in **Unicode code points** (Python string indices).

Annotations are captured in the reading view of `tools/reader` in app mode (reader SPEC §12), which renders the same HTML as the published site. The selection never produces an anchor on the HTML:

1. Each page ships a `page.json` with `{ book, chapter, source, title, headings, sourceMap }`, at `/<book>/<piece>/page.json` under the site base path, where `<piece>` is the piece id of `<book>/book.yml`: `preface`, `part-1`, `chapter-2`, `conclusion`, `appendix-a`, `glossary` (reader SPEC §2.4 and §3). For example, Chapter 2 of *Fondamentaux du Machine Learning* is `/ai-generated-books/fondamentaux-machine-learning/chapter-2/page.json`. Each leaf block of the HTML carries `data-sid`. The source map links each rendered character to a source character, in **UTF-16 code units** (`"unit": "utf16"`).
2. The DOM selection is converted with `rangeToBlockOffsets` (`client/anchor.js`, served as `/assets/anchor.js`) into block offsets, then with `renderedRangeToSource` (`src/sourcemap.ts`, served as `/assets/sourcemap.js`) into a source range.
3. `renderedRangeToSource` returns both units: `start` and `end` in UTF-16, `startCp` and `endCp` in code points, and `exact` read from the source. The event stores the hunk: **`exact`, `prefix` and `suffix`**, read from the normalized source, never from the DOM. It **may** also store `startCp` and `endCp` as the optional position hint.
4. To highlight an existing annotation, the app first finds the hunk in the source at `ref` (section 9.3). If a position hint is present it may be used to go straight to a candidate, then the hunk is still verified. The confirmed code-point range is converted back to UTF-16 and passed to `sourceRangeToRendered`. A highlight must never be painted from the stored position alone.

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

- **Mirror.** A bare clone (`git clone --mirror`) on `emptyDir`, refreshed by `git fetch` on `push` webhooks with an installation token or a deploy key (read-only, section 10.1). A mirror, not the contents API, because the algorithms need `git diff -M50%` (renames, section 9.6), ancestor checks and many files per SHA, without API rate limits. For one file at one SHA, when the webhook has not been processed yet, the contents API is an acceptable fallback.
- **Immutable reads.** Every read is `(repo, sha, path)` and is therefore cacheable by blob SHA. Rendering is cached by `(blob SHA, reader version)`.
- **History is kept.** The mirror never prunes (`gc.pruneExpire=never`), so the text at any `base_sha` stays readable even after a force-push. If an object is missing, the pod runs `git fetch origin <sha>`; if GitHub no longer has it, the annotation keeps its last known anchor and the event is reported as unreadable.
- **Rendering.** `page.json` and the article HTML come from `render(normalizeSource(text), options)` of the published reader package (reader SPEC §14), at `ref`. `ref` is a default-branch commit SHA; the default is the processed tip. The loaders of the reader package currently read a directory: the service exports the tree at `ref` to a cache directory with `git archive <sha> | tar -x` and calls them unchanged (section 16.3 and reader SPEC §14 list the cleaner alternative).
- **`base_sha` is mandatory.** Every `created`, `reanchored` and `triaged` (keep or modify) event carries the default-branch SHA at which its `exact`, `prefix` and `suffix` (and the optional position, if present) are exact. The service rejects a SHA that is not on the default branch's history. Book configuration (`book.yml`, `books.yml`, category files) is read at the same SHA.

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

- Removing (or not re-adding after `extends: none`) a category that any event of the book still uses is an error. After a default-branch push that edits the category files, the service reports it in the app, with the number of events per category, computed from the events table. It does not block the merge (already landed).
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
- **Pull requests** are out of the write path in this version (section 10.2): they cannot make the table diverge.

## 8. Resolution and commit SHA

### 8.1 The problem

We want a resolution to record the commit that fixes the text. A commit's SHA is only known once the commit exists, and this repository **squash-merges** its pull requests: branch commit SHAs disappear on merge and must not be stored.

### 8.2 Chosen approach: resolve on the default branch, with a real SHA

There is no placeholder and no post-merge rewrite of events. A human resolves **after** the rewrite is on the default branch, and `resolved_in_sha` is always a real default-branch commit.

1. The fix is made on a branch and merged (or committed) to the default branch. For an AI batch, the batch commit — and, when the pull request is squash-merged, the **squash commit message** — carries the trailers `Annotation-Batch` and `Annotation-Ids` (section 11.4). Those trailers must be copied into the squash message, or they are lost.
2. The `push` webhook (or the reconciliation poll, section 10.4) runs `advance_default`: open annotations are re-anchored at the new tip and the triage queue is filled (section 9).
3. The human reviews the queue and the diff, then resolves (`resolved`, or `triaged` with `decision: resolve`). The service sets `resolved_in_sha` to a default-branch SHA:
   - if a default-branch commit whose message lists the annotation in `Annotation-Ids` is an ancestor of the tip, that SHA is the default proposal;
   - otherwise the human picks the rewrite commit (the processed tip, or any ancestor the service has in the mirror).
4. The service checks in the mirror that the SHA is on the default branch's history, then appends the event. There is no `pending` value and no `resolution_recorded` event.

A `pr` field remains optional, as a pointer to the pull request that carried the fix, and is never a substitute for the SHA.

### 8.3 When there is no batch trailer

If the fix was made by hand, or the trailers were dropped in a squash, the human supplies the SHA in the resolution form (default: the processed default-branch tip). The service still checks that it is an ancestor of the default branch.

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

The rules run at each advance of the default-branch tip (`advance_default`, section 10.3) and on demand. In this section, **HEAD means the new default-branch tip**. (A dry-run on a pull request head is a future option, section 10.6.)

They apply to each `open` or `in_progress` annotation with a target in a source modified between its `base_sha` and HEAD. `resolved` annotations are not re-anchored.

### 9.2 Thresholds

| Parameter | Initial value | Role |
|---|---|---|
| `CONTEXT_LINES`, `CONTEXT_MIN`, `CONTEXT_MAX` | 3 lines, 32 and 200 code points | Hunk context (section 5.1) |
| `FUZZY_ACCEPT` | 0.75 | Minimum score for `drifted`; below it, `orphaned` |
| `AMBIGUITY_DELTA` | 0.05 | If the two best fuzzy scores differ by less than this, the match is ambiguous |
| `SEARCH_WINDOW` | 2,000 code points | Optional first-pass window around a *hinted* position; a miss falls back to the whole file |
| `RENAME_SIMILARITY` | 50% | Git rename detection threshold (`-M50%`) |
| `W_QUOTE`, `W_CONTEXT` | 0.7 and 0.3 | Weights of quote and context in the fuzzy score |

The thresholds are service configuration (Helm values, section 13.2), tuned on the first real cases. Each `reanchored` event records its `score`, so a change of thresholds applies from the next evaluation and never rewrites history.

### 9.3 Passage: a fuzzy hunk apply

Inputs: the hunk (`exact`, `prefix`, `suffix`), the optional position hint (`start`, `end`), `heading_path`, `base_sha`; `old` = normalized source at `base_sha`; `new` = normalized source at HEAD.

The algorithm is a **fuzzy hunk apply**, in the spirit of `git apply` / `patch` fuzz, implemented with string search and diff-match-patch. **Content decides.** A stored position, if any, may only narrow a first search or break a remaining tie; a match is never accepted because `new[start':end'] == exact` at a mapped index alone.

1. **File.** Resolve the path at HEAD (section 9.6). If the file is deleted: `orphaned`, `method: deleted`. Stop.
2. **Shortcut.** If `old == new`: nothing to do. Stop.
3. **Search hint (optional).** If a position is present, map `start` and `end` through the character-level diff `old → new` (diff-match-patch `diff_main`, `diff_cleanupSemantic`, `diff_xIndex`) to `start'` and `end'`. This is only a hint for later steps. If the position is absent, there is no hint and searches run on the whole file.
4. **Exact hunk (fuzz 0).** List every occurrence of `exact` in `new` whose immediately surrounding text equals `prefix` and `suffix` (shorter at the edges of the file).
   - Exactly one: `exact`, `method: exact`. Update the optional position, `heading_path`, `base_sha = HEAD`. Stop.
   - Several: disambiguate (section 9.4). Stop if that yields a unique match (`method: disambiguated`). If it does not: `drifted`, `method: ambiguous`, `needs_triage: true`, proposed target = the best candidate if there is one. Stop.
   - None: continue.
5. **Fuzz 1…`CONTEXT_LINES`.** Repeat step 4 after dropping the outermost line of context on each side, then the next, like `git apply` fuzz. A unique remaining match is `exact`, `method: exact` (the stored `prefix`/`suffix` are refreshed from `new` at the match). Several matches go to section 9.4, including the ambiguous outcome. None: continue.
6. **Whitespace.** Redo steps 4–5 on versions where every run of whitespace (spaces, line breaks, leading `> ` of Markdown quotes) is collapsed to one space, keeping a position map. Rewrapping a paragraph does not change its meaning: a unique match is `exact`, `method: whitespace`, with `exact`, `prefix` and `suffix` updated to the new raw text. Ambiguous: same as step 4. None: continue.
7. **Fuzzy hunk.** Search first in `new[start' − SEARCH_WINDOW : end' + SEARCH_WINDOW]` if a hint exists, **then in the whole file** if that window has no candidate above `FUZZY_ACCEPT`:
   - Find candidate starts with `match_main` on the first 32 code points of `exact` (the `Match_MaxBits` limit of diff-match-patch), and candidate ends on the last 32. If a hint exists, add the pair `(start', end')` as a candidate, still scored as content, not accepted on position.
   - For each candidate `[s, e)` whose length is between 0.5 and 2 times `len(exact)`:
     `score = W_QUOTE × sim(exact, new[s:e]) + W_CONTEXT × mean(sim(prefix, before), sim(suffix, after))`
     with `sim(a, b) = 1 − levenshtein(a, b) / max(len(a), len(b))`.
   - Let `best` and `second` be the two highest scores (if there is only one candidate, `second` is 0).
   - `best ≥ FUZZY_ACCEPT` and `best − second ≥ AMBIGUITY_DELTA`: `drifted`, `method: fuzzy`, `score`, target = best candidate.
   - `best ≥ FUZZY_ACCEPT` but the two best are within `AMBIGUITY_DELTA`: `drifted`, `method: ambiguous`, `needs_triage: true`, proposed target = best. Stop.
8. **Otherwise**: `orphaned`, no target, `needs_triage: true`.

Re-anchoring never turns `drifted` into `exact` by itself, whatever the score. Whether a result requests human triage depends on the scope (section 9.7): a rewritten, ambiguous or orphaned passage does; a section, chapter or book does only when its identity changes, not when its body is edited. The human's `triaged` event is what promotes a drifted anchor to `exact` or closes the annotation. The only time a human confirms a drift with `reanchored` (`method: manual`) rather than `triaged` is when triage was not requested (section 9.8).

### 9.4 Ambiguous matches

When several candidates remain (exact hunk, reduced fuzz, whitespace or fuzzy):

1. Prefer those whose `prefix` and `suffix` match exactly (already required at fuzz 0; at later steps, those with the higher context similarity).
2. If several remain, prefer those whose `heading_path` equals the stored path, then those with the closest heading similarity.
3. Only then, if a position hint exists, prefer the candidate closest to `start'`.
4. If the two best are still tied — same context, same heading, and either no position hint or the same distance — the match is **ambiguous**: `drifted`, `method: ambiguous`, `needs_triage: true`. The event may carry the best candidate as a proposal; the human must choose.

At creation, the service refuses an ambiguous hunk: if `exact + prefix + suffix` occurs several times in the file, it lengthens the context up to `CONTEXT_MAX`, then rejects the annotation so the human can extend the selection. A stored position is not used to force a unique creation.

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
| `passage` | `anchor_state` is `drifted` or `orphaned` (including `method: ambiguous`), or the enclosing block or blocks changed (`surrounding: changed`) | The hunk matches exactly (`method: exact` or `whitespace` or `disambiguated`) and the enclosing block or blocks are unchanged, including a rewrap |
| `section` | The section is removed (`orphaned`); its heading text changes (`drifted`, or a new exact heading that is not identical); it moves (the parent entries of `heading_path` change); or its source file is renamed or deleted | Ordinary edits of the section body, including adding or rewriting paragraphs, while the heading path and the file stay the same |
| `chapter` | The source file is renamed (`method: rename`) or deleted (`orphaned`); or the chapter title changes — the H1 in the Markdown, or the `title` of that piece in `<book>/book.yml` | Ordinary edits of the chapter body, while the file path and the title stay the same |
| `book` | The book folder is renamed or deleted, or the book title (`title` in `<book>/book.yml`) changes | Ordinary edits of any chapter; a chapter file being renamed, deleted or retitled inside the book. A book-scoped remark is not tied to one file, so those chapter-level identity changes do not ask the question |
| `cross_chapter` | Any of its targets would request triage under the rule of that target's kind (`passage`, `section` or `chapter` above) | Every target, taken on its own, would not |

A `drifted` (including an ambiguous match), `orphaned` passage, section or chapter therefore always requests triage: those states already mean the hunk, the heading or the file is no longer intact, or that several places could be the passage. An `exact` chapter whose H1 changed is the one case where `anchor_state` stays `exact` and triage is still requested, because a chapter target has no quote to drift.

Otherwise `needs_triage` is `false`. An `exact` re-match that does not meet the table only updates offsets, prefix, suffix and `heading_path`; no question is asked.

The projection then has `triage: needed`. Nothing else changes automatically: the status stays `open` or `in_progress`, and a `drifted` anchor stays `drifted` until a human decides.

#### The three choices

Only a `human` actor may append a `triaged` event, and only while `triage` is `needed`. The three decisions are:

| `decision` | Effect | Fields |
|---|---|---|
| `keep` | The remark still applies to the new passage. The human confirms the proposed selector or adjusts it. `status` is unchanged. `anchor_state` becomes `exact`. `triage` becomes `none`. | `base_sha`, `target` (required) |
| `modify` | Same re-anchoring as `keep` (if a `target` is given; required when the current `anchor_state` is not already `exact`), and in the same event the human may change `body`, `category`, `action`, `severity`, `acceptance_criteria`, `suggested_text`, `style_rule` or `tags`. `status` is unchanged. `anchor_state` becomes `exact`. | `base_sha`, plus `target` and/or at least one of those fields |
| `resolve` | The remark is closed. `status` becomes `resolved`, `triage` becomes `none`. `resolved_in_sha` is the default-branch commit that rewrote the passage (section 8.2). | The same fields as a `resolved` event (`resolution_type`, `resolved_in_sha`, …) |

A plain `resolved` event while `triage` is `needed` is also accepted: it has the same effect as `triaged` with `decision: resolve`. Prefer `triaged` so the history records that the decision answered a triage question.

#### UX: the triage queue in the app (required, not built)

The question is asked in the **triage queue** of the annotation app, the reader in app mode (reader SPEC §12). The queue is not built yet; the following is a requirement for it.

This version has a **single context**: the default branch (`/triage`). A decision is appended to the events table at once (section 8.2). A pull request queue (`/triage?pr=N`) is a future option (section 10.6).

Requirements:

- A badge or item in the reader chrome shows how many annotations of the current book (and, on a chapter page, of that chapter) await triage.
- Opening the queue lists them, most recently re-anchored first. Each row shows the category, severity, a short excerpt of `body`, the `anchor_state`, the `method` (including `ambiguous`), and, when there is a proposed target, a score.
- Opening one item shows, side by side or as a diff: the original hunk (`exact`, `prefix`, `suffix`) at `previous_base_sha`; the proposed passage at `ref` (highlighted in the reading view through `sourceRangeToRendered`, after the hunk has been verified, never from a stored position alone); and a diff of the zone. For `orphaned`, there is no proposed highlight, and the human may select a new passage in the page or choose `resolve`. For `ambiguous`, the app lists the competing candidates and lets the human pick one or select in the page.
- Three explicit actions, not dismissable by closing the panel: **Keep**, **Modify**, **Resolve**. Keep confirms the proposal or lets the human adjust the selection in the page before confirming. Modify opens the fields (category from `/<book>/categories.json`, action, severity, body, …) and the same selector. Resolve opens the resolution form (`fixed`, `wontfix`, `obsolete`, `duplicate`); the SHA is a real default-branch commit, proposed from `Annotation-Ids` when possible (section 8).
- Each action sends the item's `last_seq` as `expected_seq` (section 4.5), so a stale view cannot be decided on, and removes the item from the queue.

#### CLI fallback

Some reviews happen only in a terminal, and the queue does not exist until the UI is built, so a CLI client of the API is required:

```text
annot triage                 # list annotations with triage = needed on the default branch
                             # (id, file, category, anchor_state, method, score, old/new excerpts)
annot triage <id>            # show the zone diff and the proposed target (and candidates, if ambiguous)
annot triage <id> --keep     # confirm the proposed target (or --target-json <file>)
annot triage <id> --modify [--body …] [--category …] [--severity …] [--target-json <file>]
annot triage <id> --resolve --type fixed|wontfix|obsolete|duplicate [--sha <sha>] [--note …] [--duplicate-of <id>]
                             # --sha defaults to the processed tip, or to a commit listed in Annotation-Ids
```

`annot triage` with no argument and no sub-flags is an interactive prompt of the three choices for each pending item, one after another. The commands fail if `<id>` is not awaiting triage.

### 9.8 Exception: no triage for the annotation an AI batch just addressed

> **Warning — exception, easy to remove**
>
> This exception is a deliberate trade-off and may be dropped. To remove it: delete this section, ignore the `triage_skip` field, and treat every `reanchored` event that would have set `needs_triage: true` as requesting triage, including annotations listed in an `Annotation-Ids` trailer. The rest of section 9.7 and the check-run rule stay unchanged.

When the rewrite is the AI edit that addresses **that very annotation**, the writer already recorded a per-annotation `verdict` in a `commented` event (section 11.4), and the human already has a review step for the batch (section 11.6). Asking the same human, on the same change, whether to keep, modify or resolve that annotation would duplicate that review.

The exception applies only if **every** default-branch commit between the annotation's `base_sha` and HEAD that touches the annotation's zone carries the trailers `Annotation-Batch` and `Annotation-Ids`, the annotation's id is in `Annotation-Ids`, **and** `Annotation-Batch` names a batch registered in the service's `batches` table that contains the annotation (a trailer alone is not enough). Because this repository squash-merges, those trailers must be present on the squash commit (section 8.2, section 11.4). If any other commit (a human edit, another batch, or a mixed commit) also touches the zone, triage is requested as usual.

When the exception applies, the `reanchored` event sets `needs_triage: false` and `triage_skip: "ai_batch"`. The merge is not blocked for this annotation. A `drifted` anchor is still not promoted to `exact` automatically.

When the results of the batch carry the `replace` text of its edits (section 11.4), the service uses it at merge to compute an exact new anchor: it appends a `reanchored` event with `method: apply`, `anchor_state: exact`, `needs_triage: false` and `triage_skip: "ai_batch"`, using the post-edit text as the new quote. That keeps the annotation usable in a later batch. If it cannot (for example `action: remove` deleted the passage), it falls back to the fuzzy result and leaves the follow-up to the human review of the batch (section 11.6), still without opening the triage queue.

**Other open annotations whose zone overlaps the rewritten passage still need triage**, even if they sit in the same file or the same paragraph. The exception is per annotation, not per batch or per file.

## 10. Default branch, webhooks and GitHub access

### 10.1 How the service talks to GitHub

The service only **reads** the repository and receives events. It never posts a check run in this version (that is a future option, section 10.6) and it never writes commits.

**Recommended: a GitHub App** installed on this repository only, with:

| Permission (repository) | Level | Used for |
|---|---|---|
| Contents | Read | `git fetch` of the mirror; contents API fallback |
| Metadata | Read | Mandatory for every App |

No other permission. In particular no Contents: write, no Checks: write, no Pull requests permission. Subscribed events: `push`, `installation`, `installation_repositories`.

Authentication towards GitHub: the App signs a short-lived JWT with its private key (RS256), exchanges it for an **installation token** (valid one hour, cached, refreshed before expiry), and uses that for git. Human sign-in uses the same App's OAuth (section 14.1).

Webhook endpoint `POST /webhooks/github`:

1. Read the **raw body** and verify `X-Hub-Signature-256` (HMAC-SHA-256 with the webhook secret, constant-time comparison). Anything else gets `401` and is not stored. Two secrets are accepted during a rotation (section 13.4).
2. Insert the delivery (section 4.7), enqueue the job, answer `202` in well under GitHub's 10-second timeout. No work is done in the request.
3. Unknown events and actions are acknowledged and ignored.

| Event, action | Job |
|---|---|
| `push` to the default branch | `advance_default` |
| `push` elsewhere | Ignored (or a fetch only, if the mirror wants the objects) |
| `installation*` | Update `repos` |

#### Would a PAT, or a webhook plus a deploy key, suffice?

| Setup | Fetch the mirror | Receive `push` | Collaborator-restricted sign-in | Verdict |
|---|---|---|---|---|
| **GitHub App** (recommended) | Installation token | App webhook | Same App's OAuth, then the user's permission on the repo | Prefer this: short-lived tokens, scoped permissions, one identity |
| **Repository webhook + read-only deploy key** | Deploy key (SSH) | Repo webhook with a secret | **No** — still needs a separate OAuth App or GitHub App | Enough for the ingestion loop (`push` → fetch → re-anchor) and for reconciliation via `git fetch`. Not enough on its own for section 14.1 |
| **Personal access token** | Yes, if it can read contents | A repo webhook is still required separately | Possible with the same token, poorly | Works, but the secret is long-lived and tied to a user (or a machine user). Not recommended |

A deploy key plus a repo webhook is therefore a valid fallback for the git and webhook path, with an OAuth App beside it for sign-in. The rest of this document assumes the GitHub App.

### 10.2 Branch model

- Annotations anchor to the **default branch** and to nothing else. Their `base_sha` values are default-branch commits.
- **Nothing in this service blocks a merge.** Pull request heads are not evaluated, decisions are not staged, and no check run is posted. Review of a pull request stays on GitHub; annotation work happens after the text has landed.
- Creating annotations on unmerged pull request text is not supported (a future option, section 10.6 and section 17).

### 10.3 Advancing the default branch

`advance_default` is the only code that moves persisted state with the text. It is idempotent and is triggered by a `push` to the default branch, by the reconciliation poll (section 10.4), or on demand.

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
  if any new default-branch commit carries Annotation-Batch / Annotation-Ids trailers:
    run the scope guard of section 11.7 (post-hoc: a notice, not a blocked merge)
  if category files changed: validate; if a used category was removed, raise an alert in the app
  repo_state.processed_sha ← D'
  COMMIT
```

The human then works through the **default-branch triage queue** (`/triage`, section 9.7) and resolves with a real SHA (section 8.2).

### 10.4 When the service is down

There is no merge gate: an outage never blocks a pull request. Re-anchoring and triage may lag until the service is back; they are not skipped.

| Situation | Effect | Recovery |
|---|---|---|
| Service down when a `push` is sent | GitHub records a failed delivery and does **not** retry by itself. The default branch moves; annotations are not yet re-anchored | On start and every 10 minutes, the reconciliation job (a) `git fetch`es and, if `processed_sha ≠ tip`, runs `advance_default`, and (b) lists failed App deliveries (`GET /app/hook/deliveries`) and redelivers those whose GUID is not `done`. (a) needs only the mirror and does not depend on GitHub's three-day delivery retention |
| Service up, database down | The webhook handler cannot store the delivery: `503`, same lag | Same |
| GitHub API unavailable or rate-limited | Jobs retry with exponential backoff. Fetch of the mirror may still work (git / deploy key) | Automatic |
| Worker crashes during a job | The job lease expires (5 minutes) and the job runs again | Idempotent by section 4.7 |
| Person wants a fresh pass | `POST /api/v1/reconcile` (human ≥ write) or the equivalent CLI | Immediate |

After catch-up, the triage queue holds every annotation that needs a decision for commits that landed during the outage. Looking at that queue is part of the restore procedure (section 15.3).

### 10.5 What replaced the old CI steps

| Previous CI step (journals in the repository) | Now |
|---|---|
| JSON Schema validation of journal lines | Validation of every event on write (section 4.5) and on import |
| Canonical format of lines | Applied by the exporter (section 4.8) |
| Append-only check against the base branch | Database privileges and triggers (section 4.2) |
| Consistency of the projection, transitions | Transition check on write (section 7.2) |
| `resolved_in_sha` is an ancestor of the default branch | Checked on write (section 8.2) |
| Categories belong to the book's list | Checked by the API on write; a removal of a used category is an alert after the default-branch push (section 6.1) |
| Re-anchoring, triage blocks the merge | `advance_default` re-anchors and fills the queue; **merges are not blocked** (section 10.3) |
| Journal renamed with its source | Not needed: annotations are keyed by `annotation_id`; the source path lives in the event |
| Scope guard of AI batches | Run after the default-branch push; a violation is a notice, not a blocked merge (section 11.7) |
| Post-merge job: `resolution_recorded` | Removed: the SHA is written once, when the human resolves (section 8.2) |
| Merge union between branches | Not needed: transactions (section 4.5) |
| `npm run check` in `tools/reader` | Unchanged for what needs no database: README ↔ `book.yml`, glossary, category file validity |

### 10.6 Future option: pull request checks

Deferred on purpose: merges must not wait on annotation triage today. This section is the shape of a later addition, not a current requirement. Nothing in the data model depends on it.

If it is adopted later:

- On `pull_request` events, a dry-run would re-anchor open annotations against `git merge-tree --write-tree` of the default branch and the pull request head, write nothing to the events table, and post a GitHub check run (which would need Checks: write, and a ruleset if the check is to be required).
- Human decisions made in a pull request context would be **staged** and materialized at merge against `merge_commit_sha`, so that no event ever stores a SHA that squash merge discards.
- The triage queue would gain a `/triage?pr=N` view, and the App would add Pull requests: read.

Until then, the service ignores pull request events, posts no check, and has no `staged_events` table and no `pending` SHA.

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
- The **batch runner** (a script or an agent run outside the service) applies the edits to a checkout of the repository, creates **one commit per batch** with the trailers `Annotation-Batch: <batch_id>` and `Annotation-Ids: <id>, <id>`, pushes a branch and opens the pull request **with its own GitHub identity**, not the App's (the App has no write permission, section 10.1). When the pull request is squash-merged, those trailers must be copied into the squash commit message (section 8.2).
- It then posts the results to `POST /api/v1/batches/{id}/results` with an `ai` token: per annotation the `verdict`, the `justification`, the `edit_ids`, the `replace` text of the edits and the batch commit SHA. The service checks that the batch is registered and that every annotation belongs to it, then appends one `commented` per annotation (`actor.kind: ai`, `verdict`, `justification`, `batch_id`, `commit_sha`). The `commit_sha` of a branch commit is informational and may disappear on squash merge; after the squash lands, `advance_default` sees the trailers on the default-branch commit.
- After that default-branch push, the `replace` text lets the service compute an exact anchor for each addressed annotation (section 9.8).

This format makes the scope verifiable by construction and prevents a full rewrite from changing passages that were not annotated.

### 11.5 Verification judge

After the batch commit, a second call (its result is posted through the same endpoint), preferably to another model or at least in a fresh context:

- Inputs: each annotation, the text of its zone before and after, `STYLE.md`, the acceptance criterion, and the category's resolved `label` and `description`
- Output: per annotation, a `verdict` and a short justification
- Effect: one `commented` per annotation, `actor.kind: ai`, with the `verdict`

The judge **never resolves**. It does not change the status either. It informs the human decision.

### 11.6 Human decision

The human reviews the batch diff and both opinions (writer and judge), then for each annotation in the batch:

- resolves it (`resolved`, `fixed`, with the default-branch SHA, proposed from `Annotation-Ids` when possible, section 8.2);
- sets it back to `open` with a comment, for a later batch (and, if the anchor drifted under section 9.8, confirms the new selector with `reanchored`, `method: manual`);
- or reverts the batch (a revert commit on the default branch, or closing the pull request before it merges) and sets everything back to `open`.

Open annotations that were not in the batch and that need triage under section 9.7 — typically other **passage** annotations whose quote or enclosing block was touched — appear in the triage queue. They are a separate question, not closed by accepting the batch. A section, chapter or book annotation whose body was edited, but whose heading, file or title did not change, does not enter the queue.

### 11.7 Scope guard

For each default-branch commit carrying the `Annotation-Batch` trailer, `advance_default` (section 10.3) compares the commit diff with the zones of the annotations listed in `Annotation-Ids`, computed on the commit's parent:

- Any change entirely inside a zone: compliant.
- A change outside the zones, in the immediately adjacent Markdown block, totaling fewer than 80 non-whitespace code points: a warning (sentence stitching tolerated).
- Beyond that: a violation.
- A change to a heading, a Mermaid block or a code block while no annotation of the batch with a protected category (`structure`, `fact_check`, `example`) targets it: a violation.

The guard tests category ids, not labels, which is why these three ids cannot be removed from a book (section 6.1). Human commits do not go through this guard. A warning or a violation is recorded in the app (and as a `commented` on the annotations of the batch). It does not block or revert anything: the commit is already on the default branch. A pull request check that would refuse the merge is a future option (section 10.6).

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

The owner works daily with Docker, Kubernetes, Terraform and Helm: the deployment is expressed in those terms. Everything here is an outline to implement, not a finished chart. The chart, the Terraform of this stack and the service code live in `jrcligny/book-annotator` (placeholder, section 3.5), not in this repository. The cluster is a **single-node k3s on an OVHcloud VPS**.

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
# in jrcligny/book-annotator (placeholder)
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
image: { repository: ghcr.io/jrcligny/book-annotator, tag: "" }  # tag = chart appVersion by default; placeholder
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

The CloudNativePG operator, cert-manager and Traefik (bundled with k3s) are cluster-level: Traefik is already there; cert-manager and the operator are prerequisites, installed once (by the Terraform of section 13.8 if they are not already on the cluster). The Postgres `Cluster` is a separate manifest or Helm release (section 13.5), so that the database can outlive a chart release of the app.

### 13.3 Ingress, TLS, VPS firewall, DNS and disk

The k3s node is an **OVHcloud VPS**.

- **Firewall.** At the OVHcloud network firewall (and, as defense in depth, on the VPS itself): allow **22** (SSH, preferably from known IPs), **80** and **443** only. Do not expose the Kubernetes API (6443), kubelet, NodePorts or Postgres to the internet. The k3s API stays on localhost or a private interface.
- **Ingress and TLS.** k3s ships Traefik. An `Ingress` with `ingressClassName: traefik` and the cert-manager annotation `cert-manager.io/cluster-issuer` obtains a Let's Encrypt certificate. HTTP-01 works if port 80 is open on the VPS, which it must be; DNS-01 via the OVHcloud DNS API is an alternative. HTTP redirects to HTTPS.
- **DNS.** An A record for the app host points at the VPS public IPv4 address (OVHcloud DNS, or any other DNS). Managed by the Terraform of section 13.8 when the zone is there.
- **Disk.** `local-path` PVCs and `emptyDir` volumes live on the VPS disk, which is the failure domain of the database (section 13.5). Size the disk for the OS, k3s, container images, the Postgres PVC (5 GiB is a starting point), WAL not yet archived, the git mirror (`emptyDir`, this repository is small) and logs. **40–80 GiB** is a reasonable starting point for this workload; monitor and resize the VPS if the disk fills up.
- Only ports 80 and 443 of the cluster are exposed through Traefik. Postgres has no `Ingress` and no `NodePort`.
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

Secrets are plain Kubernetes Secrets referenced **by name** (`existingSecret`); the chart never carries a value and does not depend on how the Secret objects are created. Compatible ways to provision them, **none of which is chosen here**:

- **SOPS** with age, for example in the Terraform of the service repository;
- **Sealed Secrets**;
- the **External Secrets Operator**, pulling from a vault or a cloud secret store.

Pods run non-root with a read-only root filesystem, and secrets are mounted as files, not environment variables, where the library allows.

### 13.5 Postgres

**Decision: a single instance**, on the existing single-node k3s cluster. High availability inside the cluster is not a goal: a node loss takes the instance with it, and recovery is from object storage (section 15.3).

Still recommended: a **CloudNativePG** `Cluster` with `instances: 1`, not a hand-rolled `StatefulSet`. On a single node the operator adds no extra replica, but it does give continuous WAL archiving, point-in-time recovery, managed credentials and a documented restore path. A `StatefulSet` plus a nightly `pg_dump` is simpler to read, but the RPO becomes the dump interval (hours) and there is no PITR; that is not worth the saving, even though the database is no longer a merge gate.

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: annot-db }
spec:
  instances: 1
  postgresql:
    parameters:
      archive_timeout: "60s"          # bounds RPO; see below
  storage: { size: 5Gi, storageClass: local-path }    # k3s default; durability is the node's disk, hence section 15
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

Backups go through the **Barman Cloud plugin** (an `ObjectStore` resource with the bucket, credentials and retention, for example 30 days). The in-tree `barmanObjectStore` of CloudNativePG is deprecated and removed in recent versions, so a new installation must use the plugin; the plugin needs cert-manager, which the ingress needs anyway, and has its own compatibility matrix with the operator version, to check at install time. The object store is any S3-compatible endpoint (section 15.2).

**RPO and RTO** (single instance, `local-path`):

| | Expectation |
|---|---|
| RPO | Minutes: `archive_timeout` (60 seconds above) plus the time to upload the WAL to object storage. A crash or node loss can lose only the WAL not yet archived. Set and alert on WAL archiving (section 13.7). |
| RTO | Tens of minutes: provision a new `Cluster` from the object store, wait until it is ready, point the app at it, and let reconciliation catch up (section 15.3). The database is expected to stay small. |

During that window the service is down. **Merges on the books repository are not blocked**; they simply land without being re-anchored until recovery. A short Postgres restart (upgrade, node reboot) is the same situation, just shorter. After restore, the reconciliation job compares `processed_sha` with the default-branch tip, runs `advance_default`, and the triage queue holds every annotation that needs a decision for commits that landed in the meantime (section 10.4, section 15.3). Looking at that queue is part of closing the incident.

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
| Processed SHA lag | `processed_sha` behind the default-branch tip for more than 5 minutes |
| Disk | VPS disk above 80 % full |
| Backups | Last successful base backup older than 36 hours; last snapshot older than 36 hours; WAL archiving failing |
| Certificate | Expiry within 14 days |

### 13.8 Terraform

The Terraform of **this annotation stack** lives in `jrcligny/book-annotator` (placeholder, section 3.5), next to the Helm chart. It does not take over the Terraform of the k3s cluster, which stays where it already is.

In the service repository:

| Resource | Notes |
|---|---|
| Namespace | For the app, the worker and the database |
| Kubernetes Secret *references* | The Terraform (or a sidecar tool) creates or points at Secrets by name; it does not need to be SOPS, Sealed Secrets or ESO in particular (section 13.4) |
| cert-manager `Certificate` or `ClusterIssuer` | For the app's ingress host (section 13.3) |
| `helm_release` of the `annot` chart | The app and worker |
| CloudNativePG `Cluster`, Barman `ObjectStore`, `ScheduledBackup` | Separate from the app release, so the database can outlive it (section 13.5) |
| Prerequisites, if missing | cert-manager, the CloudNativePG operator, the Barman Cloud plugin. Skip any that the cluster already has |
| DNS A record for the app host | Points at the OVHcloud VPS public IP (section 13.3) |
| S3-compatible buckets (or references to existing ones) | Backup bucket and snapshot bucket, ideally in different failure domains (section 15.2). OVHcloud Object Storage is the natural backup target, not a formal decision |

Creating the GitHub App itself is manual (or the App manifest flow): it is a one-off. The App is installed on `ai-generated-books`; its credentials are stored as Secrets in the cluster, not in either git repository.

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
| Run reconcile | ✓ | ✗ | ✗ | ✗ | ✓ |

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
| 1. Physical | Base backup plus continuous WAL archiving (CloudNativePG with the Barman Cloud plugin) | S3-compatible object storage, bucket A | Base backup daily; WAL continuously | 30 days; point-in-time recovery |
| 2. Logical | Full JSONL export, plus `manifest.json` (counts, highest `seq`, SHA-256, schema version) | S3-compatible object storage, bucket B | Nightly | 365 days, with versioning or object lock |

No object-storage provider is formally chosen. The chart and the Terraform speak the **S3 API** (endpoint, bucket, region, credentials): AWS S3, Cloudflare R2, Backblaze B2, Garage, an in-cluster **MinIO**, or any other S3-compatible endpoint are all fine. **OVHcloud Object Storage** (S3-compatible) is the natural target for layer 1 backups: the node is already an OVHcloud VPS, latency is low and billing stays in one place. That is a hint, not a decision.

The two buckets **should not share a failure domain**. A different provider, or at least a different region (for example GRA and SBG on OVHcloud), is what we want for the nightly JSONL snapshot; a different account is even better. At a minimum, use different buckets with separate credentials. If both live on the same VPS disk as the Postgres `local-path` volume (a MinIO on that disk, for example), a node loss can take the database and both copies of the backups with it, and section 13.5 has nothing to restore from. MinIO is compatible; it must not be the only copy, and it must not sit on the same disk as the database PVC.

Layer 1 restores the database fast. Layer 2 is **readable without Postgres or CloudNativePG** and survives a failure of layer 1. Snapshots are encrypted at rest by the storage; add client-side `age` encryption if the bucket is not in the owner's trust boundary.

**Not in the books repository**, unless the owner argues otherwise (section 17): threads are private; exports change on every comment, which would flood the history with commits; the repository may be public; and a commit-per-snapshot has no use that an object store with versioning does not already cover. A sample stays in the books repository (and later in the service repository, section 3.5) as `example.jsonl` only.

### 15.3 Restore

On a single-node VPS, this is the path after node loss, disk loss or operator error (section 13.5). Merges on the books are not blocked while it runs; they land without being re-anchored until catch-up (section 10.4).

1. **Point-in-time recovery (preferred).** Bootstrap a new CloudNativePG `Cluster` from the object store (`bootstrap.recovery`, a target time or the latest consistent state). Wait until the primary is ready. Point `annot-app` and `annot-worker` at the new RW service (the operator issues a new Secret; update the `existingSecret` reference if the name changed). Confirm `/readyz`. Run `annot rebuild-projection` and the comparison of section 4.4. The reconciliation job then catches up: it advances `processed_sha` and redelivers failed webhooks. Check the default-branch triage queue before considering the incident closed: every annotation that needs a decision for commits that landed during the outage should be there.
2. **From a JSONL snapshot (layer 2).** Use this when layer 1 is also gone. `annot import <file>` into an **empty** database: it validates every line against the schema, checks `event_id` uniqueness and `seq` order, inserts with the original `seq`, `recorded_at` and `ts` (the only code path allowed to set them), then rebuilds the projection and compares the highest `seq` and counts with the manifest. Staged events and sessions are not exported: pending decisions on open pull requests must be made again. Then run reconciliation as above (`processed_sha` versus the default-branch tip). Events written after the snapshot are lost (RPO = the snapshot interval, up to 24 hours).
3. **Drill.** Restore the latest snapshot into a scratch database each quarter, and run `annot rebuild-projection` plus the test of section 4.4 on it. Once a year, also rehearse a CNPG recovery from bucket A, including the `/readyz`, reconciliation and triage-queue checks.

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

All of the following is built in `jrcligny/book-annotator` (placeholder, section 3.5), except the reader library work listed in section 16.3, which stays in `tools/reader` of this repository.

| Piece | Content |
|---|---|
| Service (`annot-app`, `annot-worker`) | API, webhook receiver, job queue, write path (section 4.5), re-anchoring library (section 9), advance and reconcile (section 10), auth (section 14), export and import. Depends on the published reader package (reader SPEC §14) |
| Re-anchoring library | Pure functions `reanchor(oldText, newText, anchor, options)`, usable by the service and by tests. Libraries: diff-match-patch, a ULID implementation, a JSON Schema draft 2020-12 validator. Lives in the service repository, not in `tools/reader` |
| Reader app mode | Capture form, highlights, triage queue, `ref` handling (reader SPEC §12). Islands may be built in the service, on top of the package; the library contract does not include the UI |
| `annot` CLI | A client of the API |
| Helm chart, Terraform of this stack, SQL migrations | Section 13 and section 13.8 |

CLI, as a client of the API:

| Command | Effect |
|---|---|
| `annot login` | Device flow, stores a token |
| `annot add` | Creates an annotation from a selection (file, positions); the service computes quote, context, `heading_path`, `base_sha` |
| `annot comment`, `annot resolve`, `annot reopen` | The matching event |
| `annot list` | The projection, filterable by book, chapter, category, status, triage |
| `annot triage` | Lists annotations awaiting triage, shows a zone diff, records `keep`, `modify` or `resolve` (section 9.7) |
| `annot reconcile` | Runs `advance_default` if the tip has moved (section 10.4) |
| `annot batch`, `annot prompt` | Build a batch and the prompt of section 11.2 |
| `annot apply` | Posts the results of an AI run (section 11.4) |
| `annot export`, `annot import`, `annot rebuild-projection`, `annot recurrence` | Sections 15 and 12 |

Gone from the previous design: `annot sync` (nothing to merge), `annot check` and `annot evaluate` (there is no required check run; `annot reconcile` and `annot triage` cover the current loop), and `annot reanchor` as a journal writer (a service job; a manual re-anchoring is an API call).

### 16.3 Gaps in `tools/reader` at `feat/reader` (`73abfd0`)

Documentation only was changed on `feat/reader` for this architecture ([`tools/reader/SPEC.md`](../../tools/reader/SPEC.md) §12, §13 and §14). The code has these gaps, to close in later pull requests of this repository:

1. **Obsolete journal checks.** `checkAnnotationCategories` (`src/categories.ts`) reads `<book>/.annotations/*.jsonl` and compares with `git show <ref>:<path>`; `src/cli/check.ts` has `--base` and `READER_BASE_REF`; `ci/reader.yml` computes and passes the base ref. None applies any more: remove them, keep the static category checks. Do not export `checkAnnotationCategories` in the published package (reader SPEC §14).
2. **No app target.** Only the static Astro build exists. App mode (Astro with the Node adapter, `ref` support, dynamic `page.json` and `categories.json`, auth-aware layout) is to build, if the UI stays in this package; otherwise it is built in the service on top of the library.
3. **Loaders read a directory.** `listBooks`, `loadBook`, `getCategories` and `buildSiteModel` take a working directory. The service can call them on a `git archive` extract of a SHA or tree without change; a cleaner API would take a file-reader function, or the `resolveCategories(base, book)` function on parsed YAML, so no extraction is needed. That file-reader form should be part of the published contract once it exists.
4. **No annotation UI.** Capture form, highlight layer (`sourceRangeToRendered`), thread panel, triage queue with the diff view, pull request context. None exists.
5. **`page.json` is a static file** next to each page. The service must produce it per `ref`, and cache it by blob SHA and reader version.
6. **Raw HTML.** Check that `render()` cannot emit raw HTML from Markdown in app mode (section 14.5), and add a Content-Security-Policy.
7. **The package is not published yet.** `package.json` is private, named `@ai-generated-books/reader`, and lists the site's dependencies. Publishing (reader SPEC §14) needs a library-only export, a GitHub Packages release workflow, `loadBookCategories` on the package's public entry, and a documented semver policy. The re-anchoring library, ULID generation and JSON Schema validation are not gaps in the reader: they belong in `book-annotator`.
8. **Per-book category additions** (`workshop`, `listing`, `math`) are proposals, unchanged by this architecture.

## 17. Open questions

1. **Astro SSR in the same process as the API**, or a separate API plus a single-page reader? Proposed: Astro SSR in `annot-app`, to keep one renderer and one deployable.
2. **Annotating text that is only on a pull request.** Not supported today (section 10.2). Wanted later, with the machinery of section 10.6?
3. **Section 9.8 exception** (`triage_skip: ai_batch`). Keep it or drop it? It is isolated so it can be removed without touching the rest.
4. **Recategorization.** A `triaged` event with `decision: modify` already changes the category in triage. Is a dedicated `recategorized` event worth adding for cases outside triage, instead of resolving as `duplicate` and re-creating?
5. **Privacy and erasure.** Exports sent to an external AI service contain the annotations and, through `base_sha`, can lead to book text: acceptable? And is an administrative redaction of an event (table owner only, leaving a tombstone) wanted?
6. **Snapshots in the repository.** Section 15.2 argues for object storage only. Do you want a periodic snapshot committed anyway, for example at each book release?
7. **Thresholds.** `FUZZY_ACCEPT = 0.75`, `AMBIGUITY_DELTA = 0.05`, the 3-line / 200-code-point context and the 80-code-point tolerance of the scope guard are starting points, to be calibrated on the first annotated chapters.
8. **`book` and `cross_chapter` scopes.** Automatic rewrite in v2, or always split by a human?
9. **Annotations on `PLAN.md` and `STYLE.md`.** The schema accepts any `.md` file of a book. Should they be annotated with the same service?
10. **Per-book categories.** The `workshop`, `listing` and `math` additions on `feat/reader` are proposals awaiting validation.
11. **Workflow scope.** `ci/reader.yml` is stored under `tools/reader/ci/` because the token that pushed `feat/reader` has no `workflow` scope. Still relevant? (The reader's own workflow, build and deploy of Pages, and the reader package release workflow of reader SPEC §14, still need to be installed.)
12. **Repository name.** The service repository is referred to as `jrcligny/book-annotator` throughout; confirm or rename it when it is created (section 3.5).

Resolved in this revision: the service and its Helm chart live in a separate repository, not in `tools/annot/` and not in a separate infra repo (section 3.5); secret provisioning stays provider-agnostic (section 13.4); object storage stays S3-compatible-agnostic, with OVHcloud Object Storage as the natural but undecided backup target and snapshots ideally in another region or provider (section 15.2); Postgres is a single CloudNativePG instance on a single-node k3s on an OVHcloud VPS (sections 13.3 and 13.5); there is no required check run, no pull request dry-run and no staged decisions — triage happens after a default-branch push and never blocks a merge (section 10); anchors are content-based hunks, and `TextPositionSelector` is an optional hint (section 5.1).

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
| 15 | `triaged` D, `decision: keep` | After the merge has landed and D was put in the triage queue: the human keeps the remark on the new block, with `base_sha` = the default-branch (merge) commit |
| 16 | `resolved` A, `fixed`, `pr: 12` | Resolved on the default branch after the merge. `resolved_in_sha` is the merge commit (proposed from `Annotation-Ids`); `pr` is an optional pointer. There is no `pending` placeholder and no `resolution_recorded` event |
| 17 | `reanchored` B, `manual`, `exact` | Human confirmation of the new selector after the merge, not a `triaged` event, because triage was not requested |

Rows 12–16 are the post-merge sequence on the default branch: the service re-anchors, then the human triages D and resolves A with the merge SHA. `seq` is the order. All three categories used (`style`, `clarify`, `example`) belong to the base list, so they are valid for every book.
