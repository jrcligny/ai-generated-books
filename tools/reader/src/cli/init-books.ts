// Crée books.yml et <livre>/book.yml depuis les README (une seule fois).
// Usage : node src/cli/init-books.ts [--force]
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { REPO_ROOT } from '../paths.ts';
import { listBooks, bookFromReadme } from '../books.ts';

const force = process.argv.includes('--force');
const books = listBooks(REPO_ROOT);
const root = join(REPO_ROOT, 'books.yml');
const status: Record<string, string> = {};
const out: string[] = [];
for (const b of books) {
  const book = bookFromReadme(REPO_ROOT, b.dir);
  const planned = book.parts.some((p) => p.chapters.some((c) => c.status === 'planifie'));
  status[b.id] = planned ? 'en-cours' : 'complet';
  const p = join(REPO_ROOT, b.dir, 'book.yml');
  if (existsSync(p) && !force) { out.push(`${b.id} : book.yml existe déjà`); continue; }
  const doc = {
    caption_style: book.caption_style,
    parts: book.parts.map((part) => ({
      id: part.id, title: part.title,
      chapters: part.chapters.map(({ kind, ...c }) => c),
    })),
  };
  writeFileSync(p, `# Structure du livre, lue par la liseuse (tools/reader).\n# Généré depuis README.md ; le check CI vérifie que les deux concordent.\n# id : slug d'URL stable ; aliases : anciens noms de fichiers.\n${YAML.stringify(doc, { lineWidth: 0 })}`);
  out.push(`${b.id} : book.yml écrit (${doc.parts.reduce((n, x) => n + x.chapters.length, 0)} pièces)`);
}
if (!existsSync(root) || force) {
  writeFileSync(root, `# Livres publiés par la liseuse (tools/reader).\nbooks:\n${YAML.stringify(books.map((b) => ({ id: b.id, title: b.title, lang: b.lang, status: status[b.id], dir: b.dir, ...(b.style ? { style: b.style } : {}) })), { lineWidth: 0 }).replace(/^/gm, '  ').trimEnd()}\n`);
  out.push('books.yml écrit');
}
console.log(out.join('\n'));
