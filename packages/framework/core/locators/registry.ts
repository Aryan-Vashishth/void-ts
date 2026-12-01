import * as fs from 'node:fs';
import * as path from 'node:path';
import { debug } from '@void.01/advanced-logger';
import { AppContext } from '../app/AppContext.cjs';
import { LocatorRegistryError } from '../errors';
import type { ElementRole } from '../elements/roles';
import type { UIElement } from '../elements/UIElement';
import { formatTemplate } from './strategy';

/**
 * The external locator registry of the current app. Each page has a folder,
 * <app>/pages/locators/<Page>/, holding:
 *
 *   locators.properties   the source: one `<path>.<ROLE>=<locator>` line per element role.
 *                          People and the LLM edit VALUES here; keys come from the page definition.
 *   locators.json         generated from it by `npm run locators` (a tree mirroring the page:
 *                          { "<Page>": { "<Group>": { "<ELEMENT>": { "<ROLE>": "<locator>" } } } }).
 *                          This is what the runtime reads. Never edit it by hand.
 *
 * Code never contains a locator: an element resolves to `registry.value(element, role)`.
 */

/** The current app's registry folder: <app>/pages/locators/. */
export function locatorsDir(): string {
  return AppContext.current().locatorsDir;
}

export function locatorFiles(page: string, dir = locatorsDir()): { properties: string; json: string } {
  return { properties: path.join(dir, page, 'locators.properties'), json: path.join(dir, page, 'locators.json') };
}

type Tree = { [key: string]: string | Tree };

export class LocatorRegistry {
  private readonly cache = new Map<string, Tree>();

  /** @param explicitDir a registry folder; by default the current app's, resolved on first use. */
  constructor(private readonly explicitDir?: string) {}

  private get dir(): string {
    return this.explicitDir ?? locatorsDir();
  }

  /** The locator value for an element's role, with `{n}` placeholders filled from its args. */
  value(element: UIElement<any>, role: ElementRole = element.primaryRole): string {
    if (!element.page) throw new LocatorRegistryError(`${element.key}: element is not declared inside definePage()`);
    const fullKey = `${element.key}.${role}`;
    const node = [...element.path.split('.'), role].reduce<string | Tree | undefined>(
      (n, part) => (n && typeof n === 'object' ? n[part] : undefined),
      this.load(element.page)[element.page]
    );
    if (typeof node !== 'string') {
      throw new LocatorRegistryError(`No locator for ${fullKey} in ${this.rel(element.page)}. Run: npm run locators -- --sync ${element.page}`);
    }
    if (!node.trim()) {
      throw new LocatorRegistryError(
        `Locator ${fullKey} is empty: fill ${element.path}.${role}= in ${this.rel(element.page, 'properties')}, then npm run locators.`
      );
    }
    return formatTemplate(node, element.args, fullKey);
  }

  /** Reads and caches a page's locators.json. Malformed JSON fails loudly, naming the file. */
  private load(page: string): Tree {
    const cached = this.cache.get(page);
    if (cached) return cached;

    const file = locatorFiles(page, this.dir).json;
    if (!fs.existsSync(file)) {
      throw new LocatorRegistryError(`${this.rel(page)} does not exist. Run: npm run locators -- --sync ${page}`);
    }
    const tree = this.parse(page, fs.readFileSync(file, 'utf8'));
    this.cache.set(page, tree);
    debug.log(`[locators] loaded ${this.rel(page)}`, { page });
    return tree;
  }

  private parse(page: string, text: string): Tree {
    try {
      return JSON.parse(text) as Tree;
    } catch (err) {
      // Never cached: the next call re-reads, so a fixed file is picked up without a restart.
      throw new LocatorRegistryError(
        `${this.rel(page)} is not valid JSON (${(err as Error).message}). It is generated: run npm run locators to rewrite it.`,
        { cause: err }
      );
    }
  }

  private rel(page: string, kind: 'json' | 'properties' = 'json'): string {
    return path.relative(process.cwd(), locatorFiles(page, this.dir)[kind]).replace(/\\/g, '/');
  }
}

/** One registry per process, for the current app: files are read once and cached. */
export const registry = new LocatorRegistry();
