// Gabarits HTML du site.
import type { Book, Chapter } from '../types.ts';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function layout(p: { title: string; root: string; book: string; page: string; nav: string; body: string }): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<link rel="stylesheet" href="${p.root}assets/reader.css">
<link rel="stylesheet" href="${p.root}pagefind/pagefind-ui.css">
<script defer src="${p.root}assets/reader.js"></script>
</head>
<body data-root="${p.root}" data-book="${esc(p.book)}" data-page="${esc(p.page)}">
<a class="skip-link" href="#contenu">Aller au contenu</a>
<header class="topbar">
  <button class="burger" type="button" aria-controls="nav" aria-expanded="false"><span aria-hidden="true">☰</span><span class="sr-only">Menu</span></button>
  <a class="brand" href="${p.root}">Livres générés par IA</a>
  <div id="search" class="search"></div>
</header>
<div class="layout">
<nav id="nav" class="sidebar" aria-label="Livres et chapitres">
${p.nav}
</nav>
<main id="contenu" tabindex="-1">
${p.body}
</main>
</div>
<div id="gloss-tip" class="gloss-tip" role="tooltip" hidden></div>
</body>
</html>
`;
}

export function sidebar(books: Book[], current: Book | null, chapter: Chapter | null, href: (dir: string) => string): string {
  return `<ul class="nav-books">${books.map((b) => {
    const open = b === current;
    const parts = b.parts.map((part) => {
      const hasCurrent = chapter != null && part.chapters.includes(chapter);
      const items = part.chapters.map((c) => {
        if (c.status !== 'redige') return `<li class="planned"><span aria-disabled="true">${esc(c.title)}</span> <small>à venir</small></li>`;
        const cur = c === chapter;
        return `<li${cur ? ' class="current"' : ''}><a href="${href(`${b.id}/${c.id}/`)}"${cur ? ' aria-current="page"' : ''}>${esc(c.title)}</a></li>`;
      }).join('');
      if (!part.title) return `<ul class="nav-chapters">${items}</ul>`;
      const planned = part.chapters.every((c) => c.status !== 'redige');
      return `<details class="nav-part${planned ? ' planned' : ''}"${hasCurrent || (open && !chapter && !planned) ? ' open' : ''}><summary>${esc(part.title)}</summary><ul class="nav-chapters">${items}</ul></details>`;
    }).join('');
    return `<li class="nav-book${open ? ' current' : ''}"><details${open ? ' open' : ''}><summary><a href="${href(`${b.id}/`)}"${open && !chapter ? ' aria-current="page"' : ''}>${esc(b.title)}</a></summary>${parts}</details></li>`;
  }).join('')}</ul>`;
}

type L = { href: string; title: string } | null;

export function pager(prev: L, next: L, up: { href: string; title: string }): string {
  const a = (l: L, rel: string, label: string, cls: string) =>
    l ? `<a class="pager-${cls}" rel="${rel}" href="${l.href}"><span class="pager-label">${label}</span><span class="pager-title">${esc(l.title)}</span></a>`
      : `<a class="pager-${cls}" href="${up.href}"><span class="pager-label">Sommaire</span><span class="pager-title">${esc(up.title)}</span></a>`;
  return `<nav class="pager" aria-label="Pages précédente et suivante">${a(prev, 'prev', '← Précédent', 'prev')}${a(next, 'next', 'Suivant →', 'next')}</nav>`;
}

export function breadcrumb(items: { href?: string; title: string; current?: boolean }[]): string {
  return `<nav class="breadcrumb" aria-label="Fil d'Ariane"><ol>${items.map((i) =>
    `<li>${i.current ? `<span aria-current="page">${esc(i.title)}</span>` : i.href ? `<a href="${i.href}">${esc(i.title)}</a>` : `<span>${esc(i.title)}</span>`}</li>`).join('')}</ol></nav>`;
}
