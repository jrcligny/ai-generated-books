// CI checks: node src/cli/check.ts [--base <git-ref>]
// --base (or READER_BASE_REF): merge base used to find new "created" events with a deprecated category.
import { runChecks } from '../checks.ts';
import { REPO_ROOT } from '../paths.ts';

const i = process.argv.indexOf('--base');
const baseRef = i > -1 ? process.argv[i + 1] : process.env.READER_BASE_REF || undefined;
let failed = 0;
for (const r of runChecks(REPO_ROOT, { baseRef })) {
  console.log(`${r.errors.length ? '✗' : '✓'} ${r.name}${r.errors.length ? `: ${r.errors.length} issue(s)` : ''}`);
  for (const e of r.errors) console.log(`  - ${e}`);
  failed += r.errors.length;
}
if (!baseRef) console.log('(no --base: deprecated-category check on new events skipped)');
process.exit(failed ? 1 : 0);
