// Correspondance texte rendu ↔ source Markdown.
// Aucune dépendance : ce module est utilisable tel quel dans le navigateur
// (outil d'annotation) une fois les types retirés.

/** Un segment : `len` caractères du bloc rendu, à partir de `blockOffset`, sont identiques à source[srcStart, srcStart+len). */
export type Run = [blockOffset: number, srcStart: number, len: number];

export interface SourceMapBlock {
  /** Identifiant du bloc, aussi présent dans le HTML : data-sid */
  sid: string;
  /** Balise HTML du bloc (p, h2, li, td, pre…) */
  tag: string;
  /** Étendue du bloc dans la source (UTF-16) */
  start: number;
  end: number;
  /** Longueur du textContent du bloc */
  length: number;
  runs: Run[];
}

export interface SourceMap {
  version: 1;
  /** Chemin du fichier source, relatif à la racine du dépôt (si connu) */
  source?: string;
  /** Unité des positions : unités UTF-16 sur la source normalisée (LF, NFC) */
  unit: 'utf16';
  length: number;
  blocks: SourceMapBlock[];
}

/** Segments relatifs à la valeur d'un nœud texte : [valueOffset, srcStart, len]. */
export type ValueRun = [number, number, number];

/**
 * Aligne la valeur d'un nœud texte sur la plage source [start, end).
 * Essaie d'abord une occurrence contiguë (cas général, code inline, bloc de code),
 * puis un alignement glouton qui saute les marques Markdown de la source
 * (« > », indentation, échappements) et les caractères absents de la source.
 */
export function alignText(value: string, source: string, start: number, end: number): ValueRun[] {
  if (!value) return [];
  const exact = source.indexOf(value, start);
  if (exact !== -1 && exact + value.length <= end) return [[0, exact, value.length]];
  const runs: ValueRun[] = [];
  let j = start;
  const WINDOW = 16;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    let k = -1;
    for (let d = 0; d < WINDOW && j + d < end; d++) {
      if (source[j + d] === c) { k = j + d; break; }
    }
    if (k === -1) continue; // caractère sans équivalent (entité décodée…)
    const last = runs[runs.length - 1];
    if (last && last[0] + last[2] === i && last[1] + last[2] === k) last[2]++;
    else runs.push([i, k, 1]);
    j = k + 1;
  }
  return runs;
}

/** Découpe des segments de valeur entre a et b (décalés pour commencer à 0). */
export function sliceRuns(runs: ValueRun[], a: number, b: number): ValueRun[] {
  const out: ValueRun[] = [];
  for (const [v, s, l] of runs) {
    const lo = Math.max(v, a), hi = Math.min(v + l, b);
    if (lo < hi) out.push([lo - a, s + (lo - v), hi - lo]);
  }
  return out;
}

/** Position source (UTF-16) d'un décalage dans un bloc rendu, ou null si non mappé. */
export function blockOffsetToSource(block: SourceMapBlock, offset: number, bias: 'start' | 'end' = 'start'): number | null {
  for (const [b, s, l] of block.runs) {
    if (offset >= b && offset < b + l) return s + (offset - b);
    if (bias === 'end' && offset === b + l) return s + l;
  }
  // hors segment : on se rabat sur le segment le plus proche dans la direction voulue
  if (bias === 'start') {
    const next = block.runs.find(([b]) => b >= offset);
    return next ? next[1] : null;
  }
  const prev = [...block.runs].reverse().find(([b, , l]) => b + l <= offset);
  return prev ? prev[1] + prev[2] : null;
}

/**
 * Convertit une sélection rendue (bloc + décalages dans le textContent du bloc)
 * en plage source. Le résultat est en unités UTF-16 et en points de code
 * (SPEC annotations §5.2 : positions en points de code).
 */
export function renderedRangeToSource(
  map: SourceMap,
  source: string,
  startSid: string, startOffset: number,
  endSid: string, endOffset: number,
): { start: number; end: number; startCp: number; endCp: number; exact: string } | null {
  const a = map.blocks.find((b) => b.sid === startSid);
  const z = map.blocks.find((b) => b.sid === endSid);
  if (!a || !z) return null;
  const start = blockOffsetToSource(a, startOffset, 'start');
  const end = blockOffsetToSource(z, endOffset, 'end');
  if (start == null || end == null || end < start) return null;
  return { start, end, startCp: utf16ToCodePoint(source, start), endCp: utf16ToCodePoint(source, end), exact: source.slice(start, end) };
}

/** Plage source → liste de (bloc, début, fin) dans le rendu, pour surligner une annotation existante. */
export function sourceRangeToRendered(map: SourceMap, start: number, end: number): { sid: string; start: number; end: number }[] {
  const out: { sid: string; start: number; end: number }[] = [];
  for (const block of map.blocks) {
    if (block.end <= start || block.start >= end) continue;
    let lo = Infinity, hi = -Infinity;
    for (const [b, s, l] of block.runs) {
      const a = Math.max(s, start), z = Math.min(s + l, end);
      if (a < z) { lo = Math.min(lo, b + (a - s)); hi = Math.max(hi, b + (z - s)); }
    }
    if (lo < hi) out.push({ sid: block.sid, start: lo, end: hi });
  }
  return out;
}

/** Indice UTF-16 → indice en points de code. */
export function utf16ToCodePoint(s: string, i: number): number {
  let cp = 0;
  for (let k = 0; k < i; k++) {
    const c = s.charCodeAt(k);
    if (c >= 0xd800 && c <= 0xdbff && k + 1 < i) k++;
    cp++;
  }
  return cp;
}

/** Indice en points de code → indice UTF-16. */
export function codePointToUtf16(s: string, cp: number): number {
  let i = 0;
  for (let n = 0; n < cp && i < s.length; n++) {
    const c = s.charCodeAt(i);
    i += c >= 0xd800 && c <= 0xdbff ? 2 : 1;
  }
  return i;
}
