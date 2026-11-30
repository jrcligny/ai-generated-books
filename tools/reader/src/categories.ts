// Catégories d'annotation : socle commun + surcharge par livre.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Category } from './types.ts';

export interface BookCategories {
  extends?: 'base' | 'none';
  add?: Category[];
  remove?: string[];
  override?: Record<string, Partial<Omit<Category, 'id'>>>;
}

/** Résout la liste d'un livre à partir du socle et de ses ajouts, retraits et surcharges. */
export function resolveCategories(base: Category[], book: BookCategories | null): Category[] {
  const b = book ?? {};
  let list = b.extends === 'none' ? [] : base.map((c) => ({ ...c }));
  const removed = new Set(b.remove ?? []);
  for (const r of removed) if (!list.some((c) => c.id === r)) throw new Error(`remove : catégorie inconnue « ${r} »`);
  list = list.filter((c) => !removed.has(c.id));
  for (const [id, o] of Object.entries(b.override ?? {})) {
    const c = list.find((x) => x.id === id);
    if (!c) throw new Error(`override : catégorie inconnue ou retirée « ${id} »`);
    Object.assign(c, o);
  }
  for (const a of b.add ?? []) {
    if (list.some((c) => c.id === a.id)) throw new Error(`add : catégorie déjà présente « ${a.id} »`);
    for (const k of ['id', 'label', 'color', 'default_action'] as const) if (!a[k]) throw new Error(`add : « ${a.id ?? '?'} » sans ${k}`);
    list.push({ ...a });
  }
  return list;
}

export function loadBaseCategories(root: string): Category[] {
  const p = join(root, 'annotations', 'categories.base.yml');
  return (YAML.parse(readFileSync(p, 'utf8')).categories ?? []) as Category[];
}

/** Liste résolue des catégories d'un livre (API de l'outil d'annotation). */
export function getCategories(bookId: string, root: string): Category[] {
  const p = join(root, bookId, 'annotation-categories.yml');
  const book = existsSync(p) ? (YAML.parse(readFileSync(p, 'utf8')) as BookCategories) : null;
  return resolveCategories(loadBaseCategories(root), book);
}

/** Vérifie que chaque catégorie utilisée dans <livre>/.annotations/*.jsonl existe pour ce livre. */
export function checkAnnotationCategories(root: string, bookId: string): string[] {
  const dir = join(root, bookId, '.annotations');
  if (!existsSync(dir)) return [];
  const allowed = new Set(getCategories(bookId, root).map((c) => c.id));
  const errs: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort()) {
    readFileSync(join(dir, f), 'utf8').split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      let ev: any;
      try { ev = JSON.parse(line); } catch { errs.push(`${bookId}/.annotations/${f}:${i + 1} : JSON invalide`); return; }
      const cat = ev.category ?? ev.data?.category ?? ev.changes?.category;
      if (cat != null && !allowed.has(cat)) errs.push(`${bookId}/.annotations/${f}:${i + 1} : catégorie « ${cat} » absente de la liste du livre (${[...allowed].join(', ')})`);
    });
  }
  return errs;
}
