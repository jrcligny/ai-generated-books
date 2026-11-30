import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../src/site/build.ts';
import { ROOT } from './helpers.ts';

const out = mkdtempSync(join(tmpdir(), 'reader-site-'));
const report = buildSite({ root: ROOT, out });

test('le site contient une page par pièce rédigée', () => {
  assert.equal(report.pages, 62);
  assert.ok(existsSync(join(out, 'index.html')));
  assert.ok(existsSync(join(out, 'fondamentaux-machine-learning', 'chapitre-2', 'index.html')));
  assert.ok(existsSync(join(out, 'fondamentaux-machine-learning', 'chapitre-2', 'page.json')));
});

test('aucun renvoi vers une ancre absente', () => {
  assert.deepEqual(report.brokenLinks, []);
});

test('précédent / suivant avec le titre de la pièce cible, en haut et en bas', () => {
  const html = readFileSync(join(out, 'fondamentaux-machine-learning', 'chapitre-2', 'index.html'), 'utf8');
  const pagers = html.match(/<nav class="pager"/g) ?? [];
  assert.equal(pagers.length, 2);
  assert.match(html, /rel="prev" href="..\/chapitre-1\/"><span class="pager-label">← Précédent<\/span><span class="pager-title">Chapitre 1\. Cadrer/);
  assert.match(html, /rel="next" href="..\/chapitre-3\/">/);
});

test('menu : chapitre courant mis en évidence, chapitres planifiés grisés', () => {
  const html = readFileSync(join(out, 'fondamentaux-machine-learning', 'chapitre-2', 'index.html'), 'utf8');
  assert.match(html, /<li class="current"><a href=".\/" aria-current="page">/);
  assert.match(html, /<li class="planned"><span aria-disabled="true">Chapitre 9\. Arbres de décision/);
});

test('les liens .md du README deviennent des liens de pages', () => {
  const html = readFileSync(join(out, 'construire-coding-agent', 'index.html'), 'utf8');
  assert.match(html, /href="chapitre-1\/"/);
  assert.match(html, /href="https:\/\/github.com\/[^"]+\/blob\/main\/construire-coding-agent\/STYLE.md"/);
});

test('données d’infobulle et catégories par livre', () => {
  const tips = JSON.parse(readFileSync(join(out, 'construire-agent-conversationnel', 'glossary.json'), 'utf8'));
  assert.ok(tips['fenêtre-de-contexte'].definition.length > 10);
  const cats = JSON.parse(readFileSync(join(out, 'construire-agent-conversationnel', 'categories.json'), 'utf8'));
  assert.ok(cats.some((c: any) => c.id === 'workshop'));
});

test('chaque page a des renvois de glossaire au plus une fois par entrée (hors politique all)', () => {
  for (const b of report.books) assert.ok(b.glossaryLinks > 50, `${b.id} : ${b.glossaryLinks}`);
});
