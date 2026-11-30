import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ElementRole } from '../elements/roles';
import type { UIElement } from '../elements/UIElement';
import { formatTemplate } from './strategy';

/**
 * The external locator registry. Each page has a folder, pages/locators/<Page>/, holding:
 *
 *   locators.properties   the source: one `<path>.<ROLE>=<locator>` line per element role.
 *                          People and the LLM edit VALUES here; keys come from the page definition.
 *   locators.json         generated from it by `npm run locators` (a tree mirroring the page:
 *                          { "<Page>": { "<Group>": { "<ELEMENT>": { "<ROLE>": "<locator>" } } } }).
 *                          This is what the runtime reads. Never edit it by hand.
 *
 * Code never contains a locator: an element resolves to `registry.value(element, role)`.
 */

export const LOCATORS_DIR = path.resolve(__dirname, '..', '..', 'pages', 'locators');

export function locatorFiles(page: string, dir = LOCATORS_DIR): { properties: string; json: string } {
  return { properties: path.join(dir, page, 'locators.properties'), json: path.join(dir, page, 'locators.json') };
}

type Tree = { [key: string]: string | Tree };

export class LocatorRegistry {
  private readonly cache = new Map<string, Tree>();

  constructor(private readonly dir = LOCATORS_DIR) {}

  /** The locator value for an element's role, with `{n}` placeholders filled from its args. */
  value(element: UIElement<any>, role: ElementRole = element.primaryRole): string {
    if (!element.page) throw new Error('element is not declared inside definePage()');
    const fullKey = `${element.key}.${role}`;
    const node = [...element.path.split('.'), role].reduce<string | Tree | undefined>(
      (n, part) => (n && typeof n === 'object' ? n[part] : undefined),
      this.load(element.page)[element.page]
    );
    if (typeof node !== 'string') {
      throw new Error(`No locator for ${fullKey} in ${this.rel(element.page)}. Run: npm run locators -- --sync ${element.page}`);
    }
    if (!node.trim()) {
      throw new Error(`Locator ${fullKey} is empty: fill ${element.path}.${role}= in ${this.rel(element.page, 'properties')}, then npm run locators.`);
    }
    return formatTemplate(node, element.args, fullKey);
  }

  private load(page: string): Tree {
    let tree = this.cache.get(page);
    if (!tree) {
      const file = locatorFiles(page, this.dir).json;
      if (!fs.existsSync(file)) {
        throw new Error(`${this.rel(page)} does not exist. Run: npm run locators -- --sync ${page}`);
      }
      tree = JSON.parse(fs.readFileSync(file, 'utf8')) as Tree;
      this.cache.set(page, tree);
    }
    return tree;
  }

  private rel(page: string, kind: 'json' | 'properties' = 'json'): string {
    return path.relative(process.cwd(), locatorFiles(page, this.dir)[kind]).replace(/\\/g, '/');
  }
}

/** One registry per process: files are read once and cached. */
export const registry = new LocatorRegistry();
