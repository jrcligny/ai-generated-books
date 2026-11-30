// API publique de la liseuse.
export { render, buildMatchers, DEFAULT_CALLOUTS } from './render.ts';
export type { RenderOptions, RenderResult, Heading, CrossrefQuery, CrossrefType, GlossaryState } from './render.ts';
export {
  alignText, blockOffsetToSource, renderedRangeToSource, sourceRangeToRendered, utf16ToCodePoint, codePointToUtf16,
} from './sourcemap.ts';
export type { SourceMap, SourceMapBlock, Run } from './sourcemap.ts';
export { normalizeSource, slug, termId, pluralCandidates } from './text.ts';
export { listBooks, loadBook, loadReaderConfig, bookFromReadme, chaptersOf, classify, compareBookWithReadme } from './books.ts';
export { loadGlossary, parseGlossaryMarkdown, generateGlossaryMarkdown, enrichEntries } from './glossary.ts';
export { getCategories, resolveCategories, loadBaseCategories, checkAnnotationCategories } from './categories.ts';
export { runChecks } from './checks.ts';
export { buildSite } from './site/build.ts';
export type * from './types.ts';
