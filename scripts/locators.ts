/**
 * Locator registry sync: the TypeScript counterpart of void's JsonMigratorCli.
 *
 *   npm run locators                       sync every page (same as --sync)
 *   npm run locators -- --sync LoginPage   sync named pages only
 *   npm run locators -- --prune            also delete keys whose element no longer exists
 *   npm run locators -- --print LoginPage  show the resolved JSON, write nothing
 *   npm run locators -- --check            write nothing; exit 1 if any registry is out of step
 *
 * For each page made with definePage() under pages/elements/:
 *   1. locators.properties gets one `<path>.<ROLE>=` line per element role, in declaration order,
 *      grouped by section. Existing values are kept; new keys are added empty for a person or the
 *      LLM to fill. Keys with no element (a rename, a deletion) are kept under "Orphans" until
 *      --prune removes them.
 *   2. locators.json is regenerated from the properties: the file the runtime reads.
 *
 * --check fails on: a missing key, an empty value, an orphan, a value that doesn't parse as a
 * locator, or a locators.json that differs from what sync would write. Run it in CI and before a PR.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { error, info, warn } from '@void.01/advanced-logger';
import { pageMeta, type PageMeta } from '../core/elements/definePage';
import { LOCATORS_DIR, locatorFiles } from '../core/locators/registry';
import { parseProperties, serializeProperties, type PropertiesSection } from '../core/locators/properties';
import { parseLocator } from '../core/locators/strategy';

const ELEMENTS_DIR = path.resolve(__dirname, '..', 'pages', 'elements');

type Mode = 'sync' | 'check' | 'print';

interface Report {
  page: string;
  missing: string[];
  orphans: string[];
  empty: string[];
  invalid: string[];
  jsonStale: boolean;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode: Mode = args.includes('--check') ? 'check' : args.includes('--print') ? 'print' : 'sync';
  const prune = args.includes('--prune');
  const only = args.filter((a) => !a.startsWith('--'));

  const pages = await discoverPages();
  const selected = only.length ? pages.filter((p) => only.includes(p.name)) : pages;
  const unknown = only.filter((n) => !pages.some((p) => p.name === n));
  if (unknown.length) {
    error.validation('Unknown page', { requested: unknown.join(', '), known: pages.map((p) => p.name).join(', ') || '(none)' });
    process.exit(1);
  }
  if (!selected.length) {
    warn.skip(`No pages found under ${rel(ELEMENTS_DIR)} (export a definePage() result from a .ts file there).`);
    return;
  }

  const reports = selected.map((page) => processPage(page, mode, prune));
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

async function discoverPages(): Promise<PageMeta[]> {
  const found = new Map<string, PageMeta>();
  for (const file of walk(ELEMENTS_DIR)) {
    const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      const meta = pageMeta(exported);
      if (!meta) continue;
      const clash = found.get(meta.name);
      if (clash && clash !== meta) throw new Error(`Two pages are named ${meta.name}: page names must be unique (they name the registry folder).`);
      found.set(meta.name, meta);
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') ? [full] : [];
  });
}

function processPage(page: PageMeta, mode: Mode, prune: boolean): Report {
  const files = locatorFiles(page.name);
  const existing = fs.existsSync(files.properties) ? parseProperties(fs.readFileSync(files.properties, 'utf8')) : new Map<string, string>();

  // Required keys, in declaration order, grouped by the element's section (its parent path).
  const sections = new Map<string, Array<[string, string]>>();
  const required = new Set<string>();
  for (const el of page.elements) {
    const section = el.path.includes('.') ? el.path.slice(0, el.path.lastIndexOf('.')) : page.name;
    for (const role of el.roles) {
      const key = `${el.path}.${role}`;
      required.add(key);
      if (!sections.has(section)) sections.set(section, []);
      sections.get(section)!.push([key, existing.get(key) ?? '']);
    }
  }

  const missing = [...required].filter((k) => !existing.has(k));
  const orphans = [...existing.keys()].filter((k) => !required.has(k));
  const empty = [...required].filter((k) => existing.has(k) && !existing.get(k));
  const invalid: string[] = [];
  for (const k of required) {
    const v = existing.get(k);
    if (!v) continue;
    try {
      parseLocator(v.replace(/\{\d+\}/g, 'x'));
    } catch (e) {
      invalid.push(`${k}: ${(e as Error).message}`);
    }
  }

  const propSections: PropertiesSection[] = [...sections].map(([title, entries]) => ({ title, entries }));
  if (orphans.length && !prune) {
    propSections.push({ title: `Orphans: no element in ${page.name} uses these keys (--prune removes them)`, entries: orphans.map((k) => [k, existing.get(k)!]) });
  }
  const properties = serializeProperties(
    [
      `${page.name}: locators`,
      'Generated by `npm run locators`. Fill VALUES only; keys come from the page definition',
      `(pages/elements/). Re-run after adding elements; --prune drops orphan keys.`,
      'Value syntax: core/locators/strategy.ts (role=, label=, placeholder=, text=, testid=, xpath, css; " >> " chains).',
    ],
    propSections
  );

  // The JSON comes from the required keys only: an orphan is never resolvable at runtime.
  const tree: Record<string, unknown> = {};
  for (const [, entries] of sections) {
    for (const [key, value] of entries) setPath(tree, [page.name, ...key.split('.')], value);
  }
  const json = `${JSON.stringify(tree, null, 2)}\n`;
  const jsonStale = !fs.existsSync(files.json) || fs.readFileSync(files.json, 'utf8').replace(/\r\n/g, '\n') !== json;

  if (mode === 'print') {
    info.result(`${page.name} locators.json`, tree as never);
  } else if (mode === 'sync') {
    fs.mkdirSync(path.dirname(files.properties), { recursive: true });
    fs.writeFileSync(files.properties, properties);
    fs.writeFileSync(files.json, json);
    if (missing.length) info.log(`[locators] ${page.name}: added ${missing.length} key(s) to fill in ${rel(files.properties)}`);
  }

  return { page: page.name, missing: mode === 'sync' ? [] : missing, orphans: prune && mode === 'sync' ? [] : orphans, empty: [...empty, ...(mode === 'sync' ? missing : [])], invalid, jsonStale };
}

function setPath(tree: Record<string, unknown>, parts: string[], value: string): void {
  let node = tree;
  for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>;
  node[parts[parts.length - 1]] = value;
}

function rel(p: string): string {
  return path.relative(process.cwd(), p).replace(/\\/g, '/');
}

main().catch((e) => {
  error.failed('npm run locators', { message: (e as Error).message });
  process.exit(1);
});

export { LOCATORS_DIR };
