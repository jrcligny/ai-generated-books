// Contrôles de concordance exécutés en CI.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { listBooks, loadBook, compareBookWithReadme, chaptersOf } from './books.ts';
import { loadGlossary, generateGlossaryMarkdown } from './glossary.ts';
import { getCategories, checkAnnotationCategories } from './categories.ts';
import { normalizeSource } from './text.ts';

export interface CheckResult { name: string; errors: string[] }

export function runChecks(root: string): CheckResult[] {
  const results: CheckResult[] = [];
  const books = listBooks(root);
  const r1: string[] = [];
  for (const b of books) {
    if (!existsSync(join(root, b.dir))) { r1.push(`books.yml : dossier absent ${b.dir}`); continue; }
    if (!existsSync(join(root, b.dir, 'book.yml'))) r1.push(`${b.dir} : book.yml absent (npm run init-books)`);
    r1.push(...compareBookWithReadme(root, b.dir));
  }
  results.push({ name: 'README ↔ book.yml', errors: r1 });

  const r2: string[] = [];
  for (const b of books) {
    const g = loadGlossary(join(root, b.dir));
    const book = loadBook(root, b);
    const gl = chaptersOf(book).find((c) => c.kind === 'glossaire' && c.status === 'redige');
    if (!g) { if (gl) r2.push(`${b.dir} : glossary.yml absent alors que ${gl.file} existe`); continue; }
    const md = join(root, b.dir, g.file);
    if (!existsSync(md)) { r2.push(`${b.dir} : ${g.file} absent`); continue; }
    const want = generateGlossaryMarkdown(g);
    const have = normalizeSource(readFileSync(md, 'utf8'));
    if (want !== have) {
      const a = want.split('\n'), z = have.split('\n');
      const i = a.findIndex((l, k) => l !== z[k]);
      r2.push(`${b.dir}/${g.file} ne correspond pas à glossary.yml (ligne ${i + 1}) : attendu « ${a[i] ?? '∅'} », trouvé « ${z[i] ?? '∅'} ». Lancer npm --prefix tools/reader run gen-glossary.`);
    }
    const ids = new Set<string>();
    for (const e of g.entries) {
      if (ids.has(e.id)) r2.push(`${b.dir}/glossary.yml : id en double « ${e.id} »`);
      ids.add(e.id);
      if (e.link && !['auto', 'first', 'never'].includes(e.link)) r2.push(`${b.dir}/glossary.yml : ${e.id} : link « ${e.link} » invalide`);
    }
    for (const e of g.entries) if (e.see && !ids.has(e.see)) r2.push(`${b.dir}/glossary.yml : ${e.id} : see « ${e.see} » inconnu`);
  }
  results.push({ name: 'glossary.yml ↔ glossaire .md', errors: r2 });

  const r3: string[] = [];
  if (!existsSync(join(root, 'annotations', 'categories.base.yml'))) r3.push('annotations/categories.base.yml absent');
  else for (const b of books) {
    try { getCategories(b.id, root); } catch (e) { r3.push(`${b.dir}/annotation-categories.yml : ${(e as Error).message}`); continue; }
    r3.push(...checkAnnotationCategories(root, b.id));
  }
  results.push({ name: 'catégories d\'annotation', errors: r3 });
  return results;
}
