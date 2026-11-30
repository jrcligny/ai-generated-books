// Crée <livre>/glossary.yml depuis le tableau du glossaire existant (une seule fois).
// Usage : node src/cli/init-glossary.ts [--force]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';
import { listBooks, loadBook, chaptersOf } from '../books.ts';
import { parseGlossaryMarkdown, enrichEntries, dumpGlossary, generateGlossaryMarkdown } from '../glossary.ts';

const force = process.argv.includes('--force');
for (const entry of listBooks(REPO_ROOT)) {
  const book = loadBook(REPO_ROOT, entry);
  const chapters = chaptersOf(book).filter((c) => c.status === 'redige');
  const gl = chapters.find((c) => c.kind === 'glossaire');
  if (!gl) { console.log(`${entry.id} : pas de glossaire`); continue; }
  const out = join(REPO_ROOT, entry.dir, 'glossary.yml');
  if (existsSync(out) && !force) { console.log(`${entry.id} : glossary.yml existe déjà (--force pour écraser)`); continue; }
  const md = readFileSync(join(REPO_ROOT, entry.dir, gl.file), 'utf8');
  const g = parseGlossaryMarkdown(md, gl.file);
  if (generateGlossaryMarkdown(g) !== md.replace(/\r\n?/g, '\n').normalize('NFC')) throw new Error(`${entry.id} : la régénération ne reproduit pas ${gl.file}`);
  const text = chapters.filter((c) => c !== gl).map((c) => readFileSync(join(REPO_ROOT, entry.dir, c.file), 'utf8')).join('\n');
  g.entries = enrichEntries(g.entries, text);
  writeFileSync(out, dumpGlossary(g));
  const s = g.entries;
  console.log(`${entry.id} : ${s.length} entrées, ${s.filter((e) => e.forms).length} avec formes, ${s.filter((e) => e.see).length} renvois, ${s.filter((e) => e.case_sensitive).length} sensibles à la casse, ${s.filter((e) => e.link === 'first').length} en link: first`);
}
