// glossary.yml : lecture, extraction depuis le tableau Markdown existant, génération du .md.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import type { Glossary, GlossaryEntry } from './types.ts';
import { normalizeSource, stripMd, termId, pluralCandidates, tolerantPattern } from './text.ts';

const HEADER_RE = /^\| *Terme français *\|/;

function splitRow(line: string): string[] {
  // | a | b | c | d |  → [a, b, c, d] (les cellules ne contiennent pas de « | »)
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

/** Extrait un glossaire structuré depuis le Markdown existant (tableau à 4 colonnes). */
export function parseGlossaryMarkdown(md: string, file: string): Glossary {
  const src = normalizeSource(md);
  const lines = src.split('\n');
  const h = lines.findIndex((l) => HEADER_RE.test(l));
  if (h === -1) throw new Error(`${file} : tableau « | Terme français | » introuvable`);
  const header = splitRow(lines[h]) as [string, string, string, string];
  if (header.length !== 4) throw new Error(`${file} : l'en-tête doit avoir 4 colonnes`);
  if (!/^\|(-+\|){4}$/.test(lines[h + 1])) throw new Error(`${file} : ligne de séparation inattendue : ${lines[h + 1]}`);
  let i = h + 2;
  const rows: string[][] = [];
  for (; i < lines.length && lines[i].startsWith('|'); i++) {
    const r = splitRow(lines[i]);
    if (r.length !== 4) throw new Error(`${file}:${i + 1} : ${r.length} colonnes au lieu de 4`);
    rows.push(r);
  }
  const seen = new Map<string, number>();
  const entries: GlossaryEntry[] = rows.map(([term, en, definition, introduced]) => {
    let id = termId(term);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    return { id, term, en, definition, introduced };
  });
  return {
    schema: 1,
    file,
    preamble: lines.slice(0, h).join('\n'),
    header,
    entries,
    postamble: lines.slice(i).join('\n'),
  };
}

/** Génère le Markdown du glossaire depuis le YAML (sortie octet pour octet du fichier attendu). */
export function generateGlossaryMarkdown(g: Glossary): string {
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    g.preamble,
    row(g.header),
    '|---|---|---|---|',
    ...g.entries.map((e) => row([e.term, e.en, e.definition, e.introduced])),
    g.postamble ?? '',
  ].join('\n');
}

export function loadGlossary(bookDir: string): Glossary | null {
  const p = join(bookDir, 'glossary.yml');
  if (!existsSync(p)) return null;
  const g = YAML.parse(readFileSync(p, 'utf8')) as Glossary;
  return g;
}

export function dumpGlossary(g: Glossary): string {
  const head = [
    '# Glossaire du livre : source de vérité.',
    `# Le fichier ${g.file} est généré depuis ce fichier : npm --prefix tools/reader run gen-glossary`,
    '# Champs du renderer : forms (variantes), aliases (sigles, casse respectée), case_sensitive,',
    '# link (auto : 1re occurrence par chapitre ; first : 1re occurrence du livre ; never), see (renvoi).',
    '',
  ].join('\n');
  return head + YAML.stringify(g, { lineWidth: 0, blockQuote: 'literal' });
}

const COMMON_WORDS = new Set(['modèle', 'agent', 'outil', 'contexte', 'tour', 'cycle', 'exemple', 'variable', 'lot', 'cible', 'guide', 'prédiction', 'coût']);

/**
 * Enrichit les entrées extraites avec les champs du renderer, à partir du texte du livre :
 * formes plurielles réellement employées, sigles sensibles à la casse, renvois « → voir »,
 * politique de lien pour les mots trop courants.
 */
export function enrichEntries(entries: GlossaryEntry[], bookText: string): GlossaryEntry[] {
  const text = bookText.replace(/\*/g, '');
  const count = (form: string, cs: boolean) => {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_\\-])${tolerantPattern(form)}(?![\\p{L}\\p{N}_\\-])`, cs ? 'gu' : 'giu');
    return (text.match(re) ?? []).length;
  };
  const byPlain = new Map<string, string>();
  for (const e of entries) byPlain.set(stripMd(e.term).toLowerCase(), e.id);
  return entries.map((e) => {
    const out: GlossaryEntry = { ...e };
    let plain = stripMd(e.term);
    const paren = /^(.*?)\s*\(([^)]*)\)$/.exec(plain);
    const forms: string[] = [];
    if (paren) {
      plain = paren[1];
      // « moindre privilège (principe du) » → « principe du moindre privilège »
      const inv = `${paren[2]} ${paren[1]}`;
      if (count(inv, false)) forms.push(inv);
    }
    const cs = /^[A-Z0-9][A-Z0-9-]+$/.test(plain) || /\p{Ll}\p{Lu}|-\p{Lu}/u.test(plain);
    if (cs) out.case_sensitive = true;
    if (!cs) for (const c of pluralCandidates(plain)) if (count(c, false)) forms.push(c);
    if (forms.length) out.forms = [...new Set(forms)];
    const see = /^→ voir (.+)$/.exec(e.definition.trim());
    if (see) {
      const target = byPlain.get(stripMd(see[1]).toLowerCase());
      if (target && target !== e.id) out.see = target;
    }
    const single = !/\s/.test(plain);
    if (single && (COMMON_WORDS.has(plain.toLowerCase()))) out.link = 'first';
    return out;
  });
}
