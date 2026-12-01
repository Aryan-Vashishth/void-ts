import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AppContext } from '../app/AppContext.cjs';
import { pageMeta, type PageMeta } from '../elements/definePage';

/** Where the current app's page definitions live: every exported definePage() result under here is a page. */
export function elementsDir(): string {
  return AppContext.current().elementsDir;
}

/** Imports every .ts file under <app>/pages/elements/ and returns the page objects they export, keyed by page name. */
export async function loadPageObjects(): Promise<Map<string, object>> {
  const found = new Map<string, object>();
  for (const file of walk(elementsDir())) {
    const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      const meta = pageMeta(exported);
      if (!meta) continue;
      const clash = found.get(meta.name);
      if (clash && clash !== exported) throw new Error(`Two pages are named ${meta.name}: page names must be unique (they name the registry folder).`);
      found.set(meta.name, exported as object);
    }
  }
  return found;
}

/** The metadata of every page of the current app, sorted by name. */
export async function loadPages(): Promise<PageMeta[]> {
  return [...(await loadPageObjects()).values()].map((o) => pageMeta(o)!).sort((a, b) => a.name.localeCompare(b.name));
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return walk(full);
    return e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') ? [full] : [];
  });
}
