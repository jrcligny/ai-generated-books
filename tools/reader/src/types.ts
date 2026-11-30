// Types partagés par le renderer, le site et l'outil d'annotation.

export type LinkPolicy = 'auto' | 'first' | 'never';
export type Density = 'chapter' | 'section' | 'all' | 'none';

export interface GlossaryEntry {
  /** Identifiant stable (slug du terme) */
  id: string;
  /** Terme tel qu'il figure dans la colonne 1 du tableau (Markdown) */
  term: string;
  /** Colonne 2, Markdown brut */
  en: string;
  /** Colonne 3, Markdown brut */
  definition: string;
  /** Colonne 4, Markdown brut (« chap. 3 », « 8 », « Préface »…) */
  introduced: string;
  /** Formes fléchies ou variantes reconnues dans le texte (texte brut) */
  forms?: string[];
  /** Sigles ou autres noms, reconnus en respectant la casse */
  aliases?: string[];
  /** Respecter la casse pour le terme et ses formes (sigles, noms propres) */
  case_sensitive?: boolean;
  /** auto : selon la densité ; first : seulement la 1re occurrence du livre ; never : jamais lié */
  link?: LinkPolicy;
  /** Renvoi « → voir » : id de l'entrée cible */
  see?: string;
}

export interface Glossary {
  schema: 1;
  /** Fichier Markdown généré à partir de ce YAML */
  file: string;
  /** Markdown avant le tableau principal (titre, introduction, légende) */
  preamble: string;
  /** En-tête du tableau (4 colonnes) */
  header: [string, string, string, string];
  entries: GlossaryEntry[];
  /** Markdown après le tableau principal (notes, index anglais-français…) */
  postamble?: string;
  /** Index anglais-français généré depuis les entrées, inséré dans le postamble à la place de {{index}} */
  index?: { header: [string, string]; rows: [string, string][] };
}

export type ChapterStatus = 'redige' | 'planifie';
export type ChapterKind = 'preface' | 'partie' | 'chapitre' | 'conclusion' | 'annexe' | 'glossaire' | 'autre';

export interface Chapter {
  /** Slug d'URL, stable : preface, partie-1, chapitre-2, annexe-a, glossaire, conclusion */
  id: string;
  /** Fichier Markdown relatif au dossier du livre (absent ou futur si planifié) */
  file: string;
  kind?: ChapterKind;
  /** Numéro (chapitre : entier ; partie : chiffre romain converti ; annexe : lettre) */
  number?: number | string;
  title: string;
  status: ChapterStatus;
  /** Anciens noms de fichiers (renommages) */
  aliases?: string[];
}

export interface Part {
  id: string;
  title: string | null;
  chapters: Chapter[];
}

export interface Book {
  id: string;
  title: string;
  lang: string;
  status?: string;
  dir: string;
  style?: string;
  caption_style?: 'dot' | 'dash';
  parts: Part[];
}

export interface ReaderConfig {
  glossary_link_density: Density;
  crossrefs: boolean;
  /** Libellé en gras d'ouverture d'encadré → type CSS */
  callouts: Record<string, string>;
}

export interface Category {
  id: string;
  label: string;
  color: string;
  default_action: string;
  description: string;
}
