// Annotation categories: shared base list + per-book changes.
// Normative rules: docs/annotations/SPEC.md §6.1 (branch docs/annotation-spec).
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Category } from './types.ts';

/** Categories the AI scope guard relies on (SPEC §11.7): never removable. */
export const PROTECTED_CATEGORIES = ['structure', 'fact_check', 'example'] as const;

const ID_RE = /^[a-z][a-z0-9_]*$/;

export interface BookCategories {
  extends?: 'base' | 'none';
  add?: Category[];
  remove?: string[];
  override?: Record<string, Partial<Omit<Category, 'id'>>>;
}

/**
 * Resolves a book's list (SPEC §6.1):
 * 1. base list, or empty with `extends: none`;
 * 2. `remove` (unknown id: error);
 * 3. `override` (any field except id; unknown or removed id: error);
 * 4. `add` (existing id: error; id, label, color, default_action required);
 * 5. the result must contain structure, fact_check and example.
 */
export function resolveCategories(base: Category[], book: BookCategories | null): Category[] {
  const b = book ?? {};
  if (b.extends && !['base', 'none'].includes(b.extends)) throw new Error(`extends: expected "base" or "none", got "${b.extends}"`);
  let list = b.extends === 'none' ? [] : base.map((c) => ({ ...c }));
  const removed = new Set(b.remove ?? []);
  for (const r of removed) {
    if (!list.some((c) => c.id === r)) throw new Error(`remove: unknown category "${r}"`);
    if ((PROTECTED_CATEGORIES as readonly string[]).includes(r)) throw new Error(`remove: "${r}" is protected (SPEC §6.1); relabel it with override instead`);
  }
  list = list.filter((c) => !removed.has(c.id));
  for (const [id, o] of Object.entries(b.override ?? {})) {
    const c = list.find((x) => x.id === id);
    if (!c) throw new Error(`override: unknown or removed category "${id}"`);
    if ('id' in (o as object)) throw new Error(`override: "${id}" cannot change its id`);
    Object.assign(c, o);
  }
  for (const a of b.add ?? []) {
    for (const k of ['id', 'label', 'color', 'default_action'] as const) if (!a[k]) throw new Error(`add: "${a.id ?? '?'}" has no ${k}`);
    if (!ID_RE.test(a.id)) throw new Error(`add: invalid id "${a.id}" (expected ${ID_RE})`);
    if (list.some((c) => c.id === a.id)) throw new Error(`add: category "${a.id}" already exists`);
    list.push({ ...a });
  }
  const missing = PROTECTED_CATEGORIES.filter((p) => !list.some((c) => c.id === p));
  if (missing.length) throw new Error(`protected categories missing: ${missing.join(', ')} (with extends: none, add them back)`);
  return list;
}

export function loadBaseCategories(root: string): Category[] {
  const p = join(root, 'annotations', 'categories.base.yml');
  return (YAML.parse(readFileSync(p, 'utf8')).categories ?? []) as Category[];
}

export function loadBookCategories(root: string, bookId: string): BookCategories | null {
  const p = join(root, bookId, 'annotation-categories.yml');
  return existsSync(p) ? (YAML.parse(readFileSync(p, 'utf8')) as BookCategories) : null;
}

/** Resolved category list of a book (annotation tool API). */
export function getCategories(bookId: string, root: string): Category[] {
  return resolveCategories(loadBaseCategories(root), loadBookCategories(root, bookId));
}

export interface CategoryCheckOptions {
  /** Git ref of the merge base (e.g. `git merge-base origin/main HEAD`). Without it, the deprecated check is skipped. */
  baseRef?: string;
}

function linesAt(root: string, ref: string, path: string): string[] {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n');
  } catch {
    return []; // file did not exist at ref
  }
}

/**
 * Category check of SPEC §10.2 step 4 for one book. The category is read only where
 * the event schema defines it: the top-level `category` of `created` events.
 * - every `created` event uses a category of the book's resolved list;
 * - with `baseRef`: no `created` event added since `baseRef` uses a `deprecated` category.
 * Invalid category files and missing protected categories are reported by `getCategories`.
 */
export function checkAnnotationCategories(root: string, bookId: string, opts: CategoryCheckOptions = {}): string[] {
  const dir = join(root, bookId, '.annotations');
  if (!existsSync(dir)) return [];
  const list = getCategories(bookId, root);
  const byId = new Map(list.map((c) => [c.id, c]));
  const errs: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort()) {
    const rel = `${bookId}/.annotations/${f}`;
    const lines = readFileSync(join(dir, f), 'utf8').split('\n');
    // multiset of the lines present at the merge base
    const old = new Map<string, number>();
    if (opts.baseRef) for (const l of linesAt(root, opts.baseRef, rel)) old.set(l, (old.get(l) ?? 0) + 1);
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      let ev: any;
      try { ev = JSON.parse(line); } catch { errs.push(`${rel}:${i + 1}: invalid JSON`); return; }
      const isNew = opts.baseRef ? !(old.get(line)! > 0) : false;
      if (opts.baseRef && !isNew) old.set(line, old.get(line)! - 1);
      if (ev?.type !== 'created') return;
      const cat = byId.get(ev.category);
      if (!cat) {
        errs.push(`${rel}:${i + 1}: category "${ev.category}" is not in the book's resolved list (${list.map((c) => c.id).join(', ')})`);
      } else if (cat.deprecated && isNew) {
        errs.push(`${rel}:${i + 1}: new "created" event uses deprecated category "${ev.category}"`);
      }
    });
  }
  return errs;
}
