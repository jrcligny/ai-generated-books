// Utilitaires texte partagés : normalisation, slugs, pluriels français.
import GithubSlugger, { slug as githubSlug } from 'github-slugger';

/** Normalisation du texte de référence (SPEC annotations §5.2) : LF + NFC. */
export function normalizeSource(src: string): string {
  return src.replace(/\r\n?/g, '\n').normalize('NFC');
}

/** Slug compatible GitHub (sans déduplication). */
export function slug(text: string): string {
  return githubSlug(text);
}

export { GithubSlugger };

/** Identifiant d'entrée de glossaire : slug GitHub sans les marques Markdown. */
export function termId(term: string): string {
  return slug(stripMd(term)).replace(/-+/g, '-').replace(/^-|-$/g, '');
}

/** Retire l'emphase, le gras et la chasse fixe Markdown d'une cellule. */
export function stripMd(s: string): string {
  return s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
}

const FUNCTION_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'à', 'au', 'aux', 'en', 'par', 'pour', 'et', 'ou', 'sur', 'sans', 'avec', 'un', 'une']);

/** Pluriel régulier d'un mot français (s/x/z invariants, -eau/-eu → x, -al → aux en variante). */
export function pluralWord(w: string): string[] {
  if (/[sxz]$/i.test(w)) return [w];
  if (/(eau|eu)$/i.test(w)) return [w + 'x'];
  if (/al$/i.test(w)) return [w.slice(0, -2) + 'aux', w + 's'];
  return [w + 's'];
}

/**
 * Variantes de pluriel d'un terme multi-mots : chaque mot plein peut prendre
 * la marque du pluriel (« définition d'outil » → « définitions d'outils »).
 * Les mots composés à trait d'union prennent la marque sur la dernière partie.
 * Les variantes sont des candidats : init-glossary ne garde que celles
 * qui apparaissent dans le livre.
 */
export function pluralCandidates(term: string): string[] {
  const tokens = term.split(/(\s+)/);
  const slots: number[] = [];
  tokens.forEach((t, i) => {
    if (/^\s+$/.test(t) || !t) return;
    const bare = t.replace(/^[dlDL]['’]/, '');
    if (FUNCTION_WORDS.has(bare.toLowerCase())) return;
    if (/^[A-Z0-9]{2,}$/.test(bare)) return; // sigle
    if (!/\p{L}$/u.test(bare)) return;
    slots.push(i);
  });
  const out = new Set<string>();
  const n = Math.min(slots.length, 4);
  for (let mask = 1; mask < 1 << n; mask++) {
    const variants: string[][] = tokens.map((t) => [t]);
    for (let k = 0; k < n; k++) {
      if (!(mask & (1 << k))) continue;
      const i = slots[k];
      const t = tokens[i];
      const m = /^(.*-)?([^-]+)$/.exec(t)!;
      variants[i] = pluralWord(m[2]).map((p) => (m[1] ?? '') + p);
    }
    let acc = [''];
    for (const v of variants) acc = acc.flatMap((a) => v.map((x) => a + x));
    acc.forEach((a) => a !== term && out.add(a));
  }
  return [...out];
}

/** Échappe une chaîne pour une expression régulière. */
export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Motif tolérant : espaces/insécables équivalents, apostrophes droites/courbes. */
export function tolerantPattern(form: string): string {
  return form
    .split(/\s+/)
    .map((w) => escapeRe(w).replace(/['’]/g, "['’]"))
    .join('[\\s\\u00a0\\u202f]+');
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
export function romanToInt(r: string): number {
  let n = 0;
  for (let i = 0; i < r.length; i++) {
    const v = ROMAN[r[i]], w = ROMAN[r[i + 1]] ?? 0;
    n += v < w ? -v : v;
  }
  return n;
}
