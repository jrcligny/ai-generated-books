// Fidélité : chaque segment de la source map relie un texte rendu identique au passage du .md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../src/render.ts';
import { renderedRangeToSource, sourceRangeToRendered } from '../src/sourcemap.ts';
import { allPages, blockTexts, read } from './helpers.ts';

const pages = allPages();

test('au moins 60 pages rédigées sont testées', () => {
  assert.ok(pages.length >= 60, String(pages.length));
});

for (const p of pages) {
  test(`fidélité texte rendu = slice du .md : ${p.path}`, () => {
    const r = render(read(p.path), {
      path: p.path,
      glossary: p.glossary?.entries,
      crossref: (q) => `#${q.type}-${q.key}`,
      resolveLink: (h) => `/x/${h}`,
      isGlossaryPage: p.chapter.kind === 'glossaire',
    });
    const texts = blockTexts(r.html);
    assert.equal(texts.size, r.sourceMap.blocks.length, 'nombre de blocs');
    let mapped = 0, visible = 0;
    for (const b of r.sourceMap.blocks) {
      const t = texts.get(b.sid)!;
      assert.ok(t, `bloc ${b.sid} absent du HTML`);
      assert.equal(t.text.length, b.length, `${b.sid} : longueur du textContent`);
      assert.equal(t.generatedText, '', `${b.sid} : texte généré dans un bloc annotable`);
      for (const [o, s, l] of b.runs) {
        assert.equal(t.text.slice(o, o + l), r.source.slice(s, s + l), `${b.sid} : segment [${o}, ${s}, ${l}]`);
        assert.ok(s >= b.start && s + l <= b.end, `${b.sid} : segment hors du bloc`);
        mapped += l;
      }
      visible += t.text.length;
    }
    // presque tout le texte visible est relié à la source (le reste : espaces de fin de ligne, entités)
    assert.ok(mapped / Math.max(1, visible) > 0.99, `couverture ${(100 * mapped / visible).toFixed(2)} %`);
  });
}

test('sélection rendue → plage source → sélection rendue (aller-retour)', () => {
  const path = 'fondamentaux-machine-learning/03-ch02.md';
  const r = render(read(path));
  const texts = blockTexts(r.html);
  const phrase = 'aucun des deux ne se lit plus seul';
  const [sid, t] = [...texts].find(([, v]) => v.text.includes(phrase))!;
  const at = t.text.indexOf(phrase);
  const range = renderedRangeToSource(r.sourceMap, r.source, sid, at, sid, at + phrase.length)!;
  assert.equal(range.exact, phrase);
  assert.equal(r.source.slice(range.start, range.end), phrase);
  const back = sourceRangeToRendered(r.sourceMap, range.start, range.end);
  assert.deepEqual(back, [{ sid, start: at, end: at + phrase.length }]);
});

test('une sélection qui traverse une emphase inclut les marques Markdown dans la citation', () => {
  const r = render('Une *régression linéaire* (*linear regression*) décide.');
  const [[sid, t]] = [...blockTexts(r.html)];
  const a = t.text.indexOf('Une'), z = t.text.indexOf(' décide');
  const range = renderedRangeToSource(r.sourceMap, r.source, sid, a, sid, z)!;
  assert.equal(range.exact, 'Une *régression linéaire* (*linear regression*)');
});

test('positions en points de code (SPEC §5.2) avec un caractère hors BMP', () => {
  const r = render('Avant 🙂 le mot cible.');
  const [[sid, t]] = [...blockTexts(r.html)];
  const at = t.text.indexOf('cible');
  const range = renderedRangeToSource(r.sourceMap, r.source, sid, at, sid, at + 5)!;
  assert.equal(range.exact, 'cible');
  assert.equal(range.start - range.startCp, 1, 'l’émoji compte 2 unités UTF-16 et 1 point de code');
});

test('le rendu ne modifie pas la source : CRLF et NFD sont normalisés, les positions portent sur la source normalisée', () => {
  const r = render('# Titre\r\n\r\nE\u0301te\u0301.\r\n');
  assert.equal(r.source, '# Titre\n\nÉté.\n'.normalize('NFC'));
  const p = r.sourceMap.blocks.find((b) => b.tag === 'p')!;
  assert.equal(r.source.slice(p.runs[0][1], p.runs[0][1] + p.runs[0][2]), 'Été.');
});
