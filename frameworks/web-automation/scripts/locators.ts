/**
 * Locator registry sync: the TypeScript counterpart of void's JsonMigratorCli.
 *
 *   npm run locators                       sync every page (same as --sync)
 *   npm run locators -- --sync LoginPage   sync named pages only
 *   npm run locators -- --prune            also delete keys whose element no longer exists
 *   npm run locators -- --print LoginPage  show the resolved JSON, write nothing
 *   npm run locators -- --check            write nothing; exit 1 if any registry is out of step
 *
 * Runs for the current app (its npm script runs in apps/<app>/; from the root use
 * `npm run locators -w apps/<app>`, or `npm run locators:check` for every app).
 *
 * For each page made with definePage() under <app>/pages/elements/:
 *   1. locators.properties gets one `<path>.<ROLE>=` line per element role, in declaration order,
 *      grouped by section. Existing values are kept; new keys are added empty for a person or the
 *      LLM to fill. Keys with no element (a rename, a deletion) are kept under "Orphans" until
 *      --prune removes them.
 *   2. locators.json is regenerated from the properties: the file the runtime reads.
 *
 * --check fails on: a missing key, an empty value, an orphan, a value that doesn't parse as a
 * locator, or a locators.json that differs from what sync would write. Run it in CI and before a PR.
 */
import { error, info, warn } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { elementsDir, loadPages } from '../core/locators/pages';
import { rel, syncPage, type SyncMode } from '../core/locators/sync';

type Mode = SyncMode;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode: Mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'sync';
  const prune = args.includes('--prune');
  const only = args.filter((a) => !a.startsWith('--'));

  info.log(`[locators] app ${AppContext.current().name}`);
  const pages = await loadPages();
  const selected = only.length ? pages.filter((p) => only.includes(p.name)) : pages;
  const unknown = only.filter((n) => !pages.some((p) => p.name === n));
  if (unknown.length) {
    error.validation('Unknown page', { requested: unknown.join(', '), known: pages.map((p) => p.name).join(', ') || '(none)' });
    process.exit(1);
  }
  if (!selected.length) {
    warn.skip(`No pages found under ${rel(elementsDir())} (export a definePage() result from a .ts file there).`);
    return;
  }

  const reports = selected.map((page) => syncPage(page, mode, prune));
  const failing = reports.filter((r) => r.missing.length || r.orphans.length || r.empty.length || r.invalid.length || r.jsonStale);

  info.table(
    reports.map((r) => ({
      page: r.page,
      missing: r.missing.length,
      empty: r.empty.length,
      orphans: r.orphans.length,
      invalid: r.invalid.length,
      jsonStale: mode === 'check' ? r.jsonStale : '-',
    })),
    `Locator registry (${mode})`
  );
  for (const r of failing) {
    const detail: Record<string, string> = {};
    if (r.missing.length) detail.missing = r.missing.join(', ');
    if (r.empty.length) detail.empty = r.empty.join(', ');
    if (r.orphans.length) detail.orphans = `${r.orphans.join(', ')} (npm run locators -- --prune removes them)`;
    if (r.invalid.length) detail.invalid = r.invalid.join('; ');
    if (r.jsonStale) detail['locators.json'] = 'out of date: run npm run locators';
    if (mode === 'check') error.validation(r.page, detail);
    else warn.validation(r.page, detail);
  }
  if (mode === 'check' && failing.length) process.exit(1);
  if (mode !== 'print') info.success(`Locator registry ${mode === 'check' ? 'checked' : 'synced'}`, { pages: reports.length, needsAttention: failing.length });
}

main().catch((e) => {
  error.failed('npm run locators', { message: (e as Error).message });
  process.exit(1);
});

