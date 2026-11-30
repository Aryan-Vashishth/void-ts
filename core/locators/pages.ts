import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pageMeta, type PageMeta } from '../elements/definePage';

/** Where page definitions live: every exported definePage() result under here is a page. */
export const ELEMENTS_DIR = path.resolve(__dirname, '..', '..', 'pages', 'elements');

/** Imports every .ts file under pages/elements/ and returns the page objects they export, keyed by page name. */
export async function loadPageObjects(): Promise<Map<string, object>> {
  const found = new Map<string, object>();
  for (const file of walk(ELEMENTS_DIR)) {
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

/** The metadata of every page under pages/elements/, sorted by name. */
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
