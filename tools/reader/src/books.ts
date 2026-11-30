// Configuration des livres : books.yml, <livre>/book.yml, <livre>/reader.yml.
// Si les YAML sont absents, la structure est lue dans les README.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Book, Chapter, ChapterKind, Part, ReaderConfig } from './types.ts';
import { normalizeSource, romanToInt, slug } from './text.ts';
import { DEFAULT_CALLOUTS } from './render.ts';

export interface BookEntry { id: string; title: string; lang: string; status?: string; dir: string; style?: string }

/** Rôle et slug d'URL d'une pièce, à partir de son titre. */
export function classify(title: string): { id: string; kind: ChapterKind; number?: number | string } {
  let m;
  if (/^Préface/i.test(title)) return { id: 'preface', kind: 'preface' };
  if ((m = /^(?:Ouverture de la )?[Pp]artie ([IVXL]+)\b/.exec(title))) {
    const n = romanToInt(m[1]);
    return { id: `partie-${n}`, kind: 'partie', number: n };
  }
  if ((m = /^Chapitre (\d+)\b/.exec(title))) return { id: `chapitre-${m[1]}`, kind: 'chapitre', number: Number(m[1]) };
  if (/^Conclusion/i.test(title)) return { id: 'conclusion', kind: 'conclusion' };
  if ((m = /^Annexe ([A-Z])\b/.exec(title))) return { id: `annexe-${m[1].toLowerCase()}`, kind: 'annexe', number: m[1] };
  if (/^Glossaire/i.test(title)) return { id: 'glossaire', kind: 'glossaire' };
  return { id: slug(title), kind: 'autre' };
}

/** Lit la structure d'un livre dans son README (sections ##, listes de liens, tableau « À venir »). */
export function bookFromReadme(root: string, dir: string): Book {
  const readme = normalizeSource(readFileSync(join(root, dir, 'README.md'), 'utf8'));
  const lines = readme.split('\n');
  const title = (lines.find((l) => l.startsWith('# ')) ?? dir).replace(/^# /, '');
  const parts: Part[] = [];
  let cur: Part = { id: 'liminaire', title: null, chapters: [] };
  parts.push(cur);
  const planned: Part[] = [];
  let inPlanned = false;
  let plannedPart: Part | null = null;
  for (const line of lines) {
    let m;
    if ((m = /^## (.+)$/.exec(line))) {
      const t = m[1].trim();
      inPlanned = /^À venir/i.test(t);
      if (inPlanned) continue;
      const c = classify(t);
      cur = { id: c.kind === 'partie' ? c.id : slug(t), title: t, chapters: [] };
      parts.push(cur);
      continue;
    }
    if ((m = /^- \[([^\]]+)\]\(([^)#]+\.md)\)/.exec(line)) && !m[2].includes('/')) {
      const c = classify(m[1]);
      cur.chapters.push({ id: c.id, file: m[2], kind: c.kind, ...(c.number != null ? { number: c.number } : {}), title: m[1], status: 'redige' });
      continue;
    }
    if (inPlanned && (m = /^\| `([^`]+\.md)` \| (.+?) \|$/.exec(line))) {
      const c = classify(m[2]);
      const ch: Chapter = { id: c.id, file: m[1], kind: c.kind, ...(c.number != null ? { number: c.number } : {}), title: m[2], status: 'planifie' };
      if (c.kind === 'partie') {
        plannedPart = { id: c.id, title: m[2], chapters: [ch] };
        planned.push(plannedPart);
      } else if (c.kind === 'conclusion') {
        plannedPart = { id: 'conclusion', title: 'Conclusion', chapters: [ch] };
        planned.push(plannedPart);
      } else (plannedPart ?? (planned[0] ??= { id: 'a-venir', title: 'À venir', chapters: [] })).chapters.push(ch);
    }
  }
  // les parties planifiées se lisent après la dernière partie rédigée, avant la conclusion et les annexes
  const nonEmpty = parts.filter((p) => p.chapters.length);
  const lastPart = nonEmpty.map((p) => p.chapters.some((c) => c.kind === 'partie')).lastIndexOf(true);
  nonEmpty.splice(lastPart + 1, 0, ...planned);
  const firstFile = nonEmpty.flatMap((p) => p.chapters).find((c) => c.kind === 'chapitre' && c.status === 'redige');
  let caption_style: Book['caption_style'] = 'dot';
  if (firstFile) {
    const h1 = readFileSync(join(root, dir, firstFile.file), 'utf8').split('\n')[0];
    if (h1.includes(' — ')) caption_style = 'dash';
  }
  return { id: dir, title, lang: 'fr', dir, caption_style, parts: nonEmpty };
}

/** Liste des livres : books.yml si présent, sinon les dossiers qui ont un README.md et des fichiers NN-*.md. */
export function listBooks(root: string): BookEntry[] {
  const p = join(root, 'books.yml');
  if (existsSync(p)) return (YAML.parse(readFileSync(p, 'utf8')).books ?? []) as BookEntry[];
  return readdirSync(root)
    .filter((d) => !d.startsWith('.') && statSync(join(root, d)).isDirectory() && existsSync(join(root, d, 'README.md')))
    .filter((d) => readdirSync(join(root, d)).some((f) => /^\d\d-.*\.md$/.test(f)))
    .map((d) => {
      const b = bookFromReadme(root, d);
      return { id: d, title: b.title, lang: 'fr', dir: d, ...(existsSync(join(root, d, 'STYLE.md')) ? { style: 'STYLE.md' } : {}) };
    });
}

/** Structure d'un livre : <livre>/book.yml si présent, sinon le README. */
export function loadBook(root: string, entry: BookEntry): Book {
  const p = join(root, entry.dir, 'book.yml');
  const base = existsSync(p) ? (YAML.parse(readFileSync(p, 'utf8')) as Partial<Book>) : bookFromReadme(root, entry.dir);
  const parts = (base.parts ?? []).map((part) => ({
    ...part,
    chapters: part.chapters.map((c) => ({ ...c, kind: c.kind ?? classify(c.title).kind, status: c.status ?? 'redige' })),
  }));
  return { ...entry, caption_style: base.caption_style ?? 'dot', parts } as Book;
}

export function loadReaderConfig(root: string, dir: string): ReaderConfig {
  const p = join(root, dir, 'reader.yml');
  const user = existsSync(p) ? YAML.parse(readFileSync(p, 'utf8')) ?? {} : {};
  return {
    glossary_link_density: user.glossary_link_density ?? 'chapter',
    crossrefs: user.crossrefs ?? true,
    callouts: { ...DEFAULT_CALLOUTS, ...(user.callouts ?? {}) },
  };
}

/** Pièces dans l'ordre de lecture. */
export function chaptersOf(book: Book): Chapter[] {
  return book.parts.flatMap((p) => p.chapters);
}

/** Comparaison README ↔ book.yml : liste des écarts (vide si concordants). */
export function compareBookWithReadme(root: string, dir: string): string[] {
  const p = join(root, dir, 'book.yml');
  if (!existsSync(p)) return [];
  const yml = YAML.parse(readFileSync(p, 'utf8')) as Book;
  const fromReadme = bookFromReadme(root, dir);
  const sig = (b: Book) => b.parts.flatMap((part) => part.chapters.map((c) => `${c.status} ${c.file} « ${c.title} »`));
  const a = sig(fromReadme), b = sig(yml);
  const errs: string[] = [];
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) errs.push(`${dir} : position ${i + 1} : README = ${a[i] ?? '∅'} ; book.yml = ${b[i] ?? '∅'}`);
  }
  for (const c of chaptersOf(yml)) {
    if (c.status === 'redige' && !existsSync(join(root, dir, c.file))) errs.push(`${dir} : ${c.file} déclaré rédigé mais absent`);
  }
  const ids = chaptersOf(yml).map((c) => c.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) errs.push(`${dir} : slugs en double dans book.yml : ${dup.join(', ')}`);
  return errs;
}
