// Contrôles CI : node src/cli/check.ts
import { runChecks } from '../checks.ts';
import { REPO_ROOT } from '../paths.ts';

let failed = 0;
for (const r of runChecks(REPO_ROOT)) {
  console.log(`${r.errors.length ? '✗' : '✓'} ${r.name}${r.errors.length ? ` : ${r.errors.length} écart(s)` : ''}`);
  for (const e of r.errors) console.log(`  - ${e}`);
  failed += r.errors.length;
}
process.exit(failed ? 1 : 0);
