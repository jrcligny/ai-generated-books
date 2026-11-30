// Construction du site statique : une page par pièce rédigée, sommaire, glossaire, recherche.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join, posix } from 'node:path';
import { render, type CrossrefQuery, type GlossaryState } from '../render.ts';
import { listBooks, loadBook, loadReaderConfig, chaptersOf } from '../books.ts';
import { loadGlossary } from '../glossary.ts';
import { getCategories } from '../categories.ts';
import { stripMd } from '../text.ts';
import { PKG_ROOT } from '../paths.ts';
import type { Book, Chapter, Glossary } from '../types.ts';
import { layout, sidebar, pager, breadcrumb, esc } from './templates.ts';

export interface BuildOptions {
  root: string;
  out: string;
  /** owner/repo pour les liens « voir sur GitHub » */
  repo?: string;
  branch?: string;
}

export interface BuildReport {
  pages: number;
  books: { id: string; pages: number; glossaryEntries: number; glossaryLinks: number; definitions: number; linkedEntries: number; crossrefs: number }[];
  brokenLinks: { page: string; href: string; text: string }[];
}

interface PageInfo { book: Book; chapter: Chapter; outDir: string; anchors: Set<string> }

export function buildSite(opts: BuildOptions): BuildReport {
  const { root, out } = opts;
  const repo = opts.repo ?? process.env.GITHUB_REPOSITORY ?? 'jrcligny/ai-generated-books';
  const branch = opts.branch ?? 'main';
  const blob = (p: string) => `https://github.com/${repo}/blob/${branch}/${p}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'assets'), { recursive: true });

  const books = listBooks(root).map((e) => loadBook(root, e));

  // fichier source (relatif au dépôt) → dossier de page (relatif au site)
  const fileToPage = new Map<string, string>([['README.md', '']]);
  for (const b of books) {
    fileToPage.set(`${b.dir}/README.md`, `${b.id}/`);
    for (const c of chaptersOf(b)) {
      if (c.status !== 'redige') continue;
      fileToPage.set(`${b.dir}/${c.file}`, `${b.id}/${c.id}/`);
      for (const a of c.aliases ?? []) fileToPage.set(`${b.dir}/${a}`, `${b.id}/${c.id}/`);
    }
  }
  const rel = (fromDir: string, toDir: string) => {
    const r = posix.relative(`/${fromDir}`, `/${toDir}`);
    return r === '' ? './' : `${r}/`;
  };
  const linkResolver = (srcDir: string, pageDir: string) => (href: string) => {
    const [path, hash] = href.split('#');
    if (!path) return null;
    const target = posix.normalize(posix.join(srcDir, decodeURI(path)));
    const page = fileToPage.get(target);
    if (page != null) return rel(pageDir, page) + (hash ? `#${hash}` : '');
    if (existsSync(join(root, target))) return blob(target) + (hash ? `#${hash}` : '');
    return null;
  };

  const report: BuildReport = { pages: 0, books: [], brokenLinks: [] };
  const pages: PageInfo[] = [];
  const pendingLinks: { page: PageInfo; href: string; text: string }[] = [];
  const nav = (b: Book | null, c: Chapter | null, pageDir: string) => sidebar(books, b, c, (d) => rel(pageDir, d));

  for (const book of books) {
    const cfg = loadReaderConfig(root, book.dir);
    const glossary: Glossary | null = loadGlossary(join(root, book.dir));
    const entries = glossary?.entries ?? [];
    const chapters = chaptersOf(book);
    const written = chapters.filter((c) => c.status === 'redige');
    const glossaryChapter = written.find((c) => c.kind === 'glossaire');
    const state: GlossaryState = { linkedInBook: new Set() };
    const definitions: Record<string, { page: string; anchor: string; title: string }> = {};
    const stats = { id: book.id, pages: 0, glossaryEntries: entries.length, glossaryLinks: 0, definitions: 0, linkedEntries: 0, crossrefs: 0 };
    const linked = new Set<string>();
    const partOf = (c: Chapter) => book.parts.find((p) => p.chapters.includes(c))!;

    for (const chapter of written) {
      const pageDir = `${book.id}/${chapter.id}/`;
      const srcPath = `${book.dir}/${chapter.file}`;
      const md = readFileSync(join(root, srcPath), 'utf8');
      const isGlossaryPage = chapter === glossaryChapter;
      const crossref = (q: CrossrefQuery): string | null => {
        let target: Chapter | undefined, hash = '';
        if (q.type === 'chapitre') target = written.find((c) => c.kind === 'chapitre' && String(c.number) === q.key);
        else if (q.type === 'partie') target = written.find((c) => c.kind === 'partie' && String(c.number) === q.key);
        else if (q.type === 'annexe') target = written.find((c) => c.id === `annexe-${q.key}`);
        else {
          const [prefix] = q.key.split('-');
          target = /^\d+$/.test(prefix)
            ? written.find((c) => c.kind === 'chapitre' && String(c.number) === prefix)
            : prefix === 'G' ? glossaryChapter : written.find((c) => c.id === `annexe-${prefix.toLowerCase()}`);
          hash = `#${q.type}-${q.key.toLowerCase()}`;
        }
        if (!target) return null;
        if (target === chapter) return hash || null;
        return rel(pageDir, `${book.id}/${target.id}/`) + hash;
      };
      const r = render(md, {
        path: srcPath,
        glossary: entries,
        glossaryState: state,
        glossaryHref: (id) => (glossaryChapter ? rel(pageDir, `${book.id}/${glossaryChapter.id}/`) : '') + `#${id}`,
        density: cfg.glossary_link_density,
        resolveLink: linkResolver(book.dir, pageDir),
        crossref: cfg.crossrefs ? crossref : false,
        callouts: cfg.callouts,
        isGlossaryPage,
      });
      const info: PageInfo = { book, chapter, outDir: pageDir, anchors: new Set(r.anchors) };
      pages.push(info);
      for (const x of r.crossrefs) pendingLinks.push({ page: info, href: x.href, text: x.text });
      for (const [id, anchor] of Object.entries(r.definitions)) {
        if (!definitions[id]) definitions[id] = { page: `${book.id}/${chapter.id}/`, anchor, title: chapter.title };
      }
      for (const [id, n] of Object.entries(r.glossaryLinks)) { stats.glossaryLinks += n; linked.add(id); }
      stats.crossrefs += r.crossrefs.length;

      const i = written.indexOf(chapter);
      const prev = written[i - 1] ?? null, next = written[i + 1] ?? null;
      const link = (c: Chapter | null) => (c ? { href: rel(pageDir, `${book.id}/${c.id}/`), title: c.title } : null);
      const pg = pager(link(prev), link(next), { href: rel(pageDir, `${book.id}/`), title: book.title });
      const crumbs = breadcrumb([
        { href: rel(pageDir, ''), title: 'Livres' },
        { href: rel(pageDir, `${book.id}/`), title: book.title },
        ...(partOf(chapter).title ? [{ title: partOf(chapter).title! }] : []),
        { title: chapter.title, current: true },
      ]);
      const body = `${crumbs}${pg}
<article class="chapter" id="texte" data-annotatable data-source="${esc(srcPath)}" data-book="${esc(book.id)}" data-chapter="${esc(chapter.id)}" data-pagefind-body data-pagefind-meta="livre:${esc(book.title)}">
${r.html}
</article>
${pg}
<footer class="page-footer"><a href="${esc(blob(srcPath))}">Voir le source sur GitHub</a> · <a href="page.json">Source map</a></footer>`;
      mkdirSync(join(out, pageDir), { recursive: true });
      writeFileSync(join(out, pageDir, 'index.html'), layout({
        title: `${r.title || chapter.title} — ${book.title}`, root: rel(pageDir, ''), book: book.id, page: chapter.id,
        nav: nav(book, chapter, pageDir), body,
      }));
      writeFileSync(join(out, pageDir, 'page.json'), JSON.stringify({ book: book.id, chapter: chapter.id, source: srcPath, title: r.title, headings: r.headings, sourceMap: r.sourceMap }));
      stats.pages++;
      report.pages++;
    }
    stats.definitions = Object.keys(definitions).length;
    stats.linkedEntries = linked.size;
    report.books.push(stats);

    // données des infobulles
    const tips: Record<string, unknown> = {};
    for (const e of entries) {
      tips[e.id] = {
        term: stripMd(e.term), en: stripMd(e.en), definition: stripMd(e.definition), introduced: stripMd(e.introduced),
        href: glossaryChapter ? `${book.id}/${glossaryChapter.id}/#${e.id}` : null,
        def: definitions[e.id] ? { href: `${definitions[e.id].page}#${definitions[e.id].anchor}`, title: definitions[e.id].title } : null,
        see: e.see ?? null,
      };
    }
    mkdirSync(join(out, book.id), { recursive: true });
    writeFileSync(join(out, book.id, 'glossary.json'), JSON.stringify(tips));
    try { writeFileSync(join(out, book.id, 'categories.json'), JSON.stringify(getCategories(book.id, root))); } catch { /* pas de socle */ }

    // accueil du livre : README rendu
    const home = render(readFileSync(join(root, book.dir, 'README.md'), 'utf8'), { resolveLink: linkResolver(book.dir, `${book.id}/`), crossref: false });
    const first = written[0];
    writeFileSync(join(out, book.id, 'index.html'), layout({
      title: book.title, root: '../', book: book.id, page: '',
      nav: nav(book, null, `${book.id}/`),
      body: `${breadcrumb([{ href: '../', title: 'Livres' }, { title: book.title, current: true }])}
${first ? `<p class="start"><a class="button" href="${first.id}/">Commencer la lecture : ${esc(first.title)}</a></p>` : ''}
<article class="book-home">${home.html}</article>`,
    }));
  }

  // accueil du site
  const homeMd = readFileSync(join(root, 'README.md'), 'utf8');
  const home = render(homeMd, { resolveLink: linkResolver('', ''), crossref: false });
  writeFileSync(join(out, 'index.html'), layout({ title: 'Livres générés par IA', root: './', book: '', page: '', nav: nav(null, null, ''), body: `<article class="site-home">${home.html}</article>` }));

  // liens de renvoi vers des ancres absentes
  const byDir = new Map(pages.map((p) => [p.outDir, p]));
  for (const l of pendingLinks) {
    const [path, hash] = l.href.split('#');
    const targetDir = path ? posix.normalize(posix.join(l.page.outDir, path)) + '/' : l.page.outDir;
    const target = byDir.get(targetDir.replace(/\/+$/, '/'));
    if (!target || (hash && !target.anchors.has(hash))) report.brokenLinks.push({ page: l.page.outDir, href: l.href, text: l.text });
  }

  // ressources
  copyFileSync(join(PKG_ROOT, 'client', 'reader.css'), join(out, 'assets', 'reader.css'));
  copyFileSync(join(PKG_ROOT, 'client', 'reader.js'), join(out, 'assets', 'reader.js'));
  copyFileSync(join(PKG_ROOT, 'client', 'anchor.js'), join(out, 'assets', 'anchor.js'));
  // module de correspondance utilisable tel quel dans le navigateur (outil d'annotation)
  const emit = process.emitWarning;
  process.emitWarning = () => {};
  try { writeFileSync(join(out, 'assets', 'sourcemap.js'), stripTypeScriptTypes(readFileSync(join(PKG_ROOT, 'src', 'sourcemap.ts'), 'utf8'))); }
  finally { process.emitWarning = emit; }
  copyFileSync(join(PKG_ROOT, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js'), join(out, 'assets', 'mermaid.min.js'));
  writeFileSync(join(out, '.nojekyll'), '');
  return report;
}
