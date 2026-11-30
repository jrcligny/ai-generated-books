import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, bookFromReadme, compareBookWithReadme, loadBook, listBooks } from '../src/books.ts';
import { resolveCategories, getCategories, checkAnnotationCategories } from '../src/categories.ts';
import { runChecks } from '../src/checks.ts';
import { ROOT } from './helpers.ts';

test('classify : slugs par rôle', () => {
  assert.deepEqual(classify('Ouverture de la partie III'), { id: 'partie-3', kind: 'partie', number: 3 });
  assert.equal(classify('Chapitre 12 — Savoir').id, 'chapitre-12');
  assert.equal(classify('Annexe A. Solutions des exercices').id, 'annexe-a');
  assert.equal(classify('Glossaire français-anglais').id, 'glossaire');
  assert.equal(classify('Préface').id, 'preface');
});

test('README : chapitres planifiés lus dans le tableau « À venir », placés avant les annexes', () => {
  const b = bookFromReadme(ROOT, 'fondamentaux-machine-learning');
  const ids = b.parts.map((p) => p.id);
  assert.ok(ids.indexOf('partie-7') < ids.indexOf('annexe-et-glossaire'));
  const planned = b.parts.flatMap((p) => p.chapters).filter((c) => c.status === 'planifie');
  assert.equal(planned.length, 24);
  assert.equal(b.caption_style, 'dot');
  assert.equal(bookFromReadme(ROOT, 'construire-agent-conversationnel').caption_style, 'dash');
});

test('les contrôles CI passent sur le dépôt', () => {
  for (const r of runChecks(ROOT)) assert.deepEqual(r.errors, [], r.name);
});

test('book.yml et books.yml sont lus quand ils existent', () => {
  const books = listBooks(ROOT);
  assert.equal(books.length, 3);
  const b = loadBook(ROOT, books[0]);
  assert.ok(b.parts.length > 3);
});

test('concordance README ↔ book.yml : un écart est signalé', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'reader-'));
  cpSync(join(ROOT, 'construire-coding-agent'), join(tmp, 'b'), { recursive: true });
  writeFileSync(join(tmp, 'b', 'README.md'), '# B\n\n- [Préface](00-preface.md)\n- [Chapitre 1. Autre titre](02-ch01.md)\n');
  const errs = compareBookWithReadme(tmp, 'b');
  assert.ok(errs.length > 0);
  assert.match(errs[0], /position 2/);
});

const BASE = [
  { id: 'style', label: 'Style', color: '#000', default_action: 'rewrite', description: '' },
  { id: 'cut', label: 'Couper', color: '#111', default_action: 'remove', description: '' },
];

test('catégories : extends / add / remove / override', () => {
  const r = resolveCategories(BASE, {
    extends: 'base', remove: ['cut'], override: { style: { label: 'Style O’Reilly' } },
    add: [{ id: 'math', label: 'Calcul', color: '#222', default_action: 'verify', description: '' }],
  });
  assert.deepEqual(r.map((c) => `${c.id}:${c.label}`), ['style:Style O’Reilly', 'math:Calcul']);
  assert.throws(() => resolveCategories(BASE, { remove: ['nope'] }), /inconnue/);
  assert.throws(() => resolveCategories(BASE, { add: [BASE[0]] }), /déjà présente/);
});

test('catégories résolues par livre dans le dépôt', () => {
  const ml = getCategories('fondamentaux-machine-learning', ROOT).map((c) => c.id);
  assert.ok(ml.includes('math') && ml.includes('style'));
  assert.ok(!getCategories('construire-coding-agent', ROOT).map((c) => c.id).includes('math'));
});

test('check CI : catégorie inconnue dans un journal .annotations', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'reader-'));
  mkdirSync(join(tmp, 'annotations'));
  writeFileSync(join(tmp, 'annotations', 'categories.base.yml'), 'categories:\n  - {id: style, label: Style, color: "#000", default_action: rewrite, description: x}\n');
  mkdirSync(join(tmp, 'livre', '.annotations'), { recursive: true });
  writeFileSync(join(tmp, 'livre', 'annotation-categories.yml'), 'extends: base\nadd:\n  - {id: math, label: Calcul, color: "#111", default_action: verify, description: y}\n');
  writeFileSync(join(tmp, 'livre', '.annotations', '03-ch02.jsonl'),
    '{"type":"created","category":"style"}\n{"type":"created","category":"math"}\n{"type":"commented","body":"ok"}\n{"type":"created","category":"workshop"}\n');
  const errs = checkAnnotationCategories(tmp, 'livre');
  assert.equal(errs.length, 1);
  assert.match(errs[0], /03-ch02\.jsonl:4 : catégorie « workshop »/);
});
