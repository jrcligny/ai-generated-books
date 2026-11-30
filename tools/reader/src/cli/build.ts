// Construit le site : node src/cli/build.ts [dossier_de_sortie]
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { buildSite } from '../site/build.ts';
import { REPO_ROOT, PKG_ROOT } from '../paths.ts';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = resolve(args[0] ?? join(PKG_ROOT, 'dist'));
const t0 = Date.now();
const report = buildSite({ root: REPO_ROOT, out });
for (const b of report.books) {
  console.log(`${b.id} : ${b.pages} pages, glossaire ${b.glossaryEntries} entrées, ${b.glossaryLinks} renvois posés (${b.linkedEntries} entrées liées au moins une fois), ${b.definitions} définitions ancrées, ${b.crossrefs} renvois textuels liés`);
}
if (report.brokenLinks.length) {
  console.log(`\n${report.brokenLinks.length} renvois vers une ancre absente :`);
  for (const l of report.brokenLinks.slice(0, 50)) console.log(`  ${l.page} « ${l.text} » → ${l.href}`);
}
if (!process.argv.includes('--no-search')) {
  execFileSync(join(PKG_ROOT, 'node_modules', '.bin', 'pagefind'), ['--site', out, '--force-language', 'fr'], { stdio: 'inherit' });
}
console.log(`\n${report.pages} pages écrites dans ${out} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
