import { UIElement } from './UIElement';

/**
 * Declares a page as a typed tree of elements:
 *
 *   export const LoginPage = definePage('LoginPage', {
 *     LoginForm: {
 *       Credentials: { USERNAME_FIELD: typeable(), PASSWORD_FIELD: typeable() },
 *       Buttons: { LOGIN_BUTTON: clickable() },
 *     },
 *   });
 *
 * Groups are PascalCase and only organize; elements are UPPER_SNAKE and come from a capability
 * factory. definePage stamps each element with its page and dotted path, which is its key in
 * the page's locator registry (pages/locators/<page>/). It returns the same tree, fully typed,
 * so `LoginPage.LoginForm.Buttons.LOGIN_BUTTON.click()` type-checks and `.type()` on it doesn't.
 *
 * Naming is enforced here (and by `npm run locators -- --check`), because the names ARE the
 * registry keys: a rename is a registry change, which the sync CLI reports.
 */

const PAGE_META = Symbol.for('void.page');

export interface PageMeta {
  name: string;
  /** Every element in declaration order. */
  elements: UIElement<any>[];
}

type PageTree = { [key: string]: UIElement<any> | PageTree };

const PAGE_NAME = /^[A-Z][A-Za-z0-9]*$/;
const GROUP_NAME = /^[A-Z][A-Za-z0-9]*$/;
const ELEMENT_NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

/** True only for `any`. */
type IsAny<T> = 0 extends 1 & T ? true : false;

/**
 * Compile-time guard: maps the tree to itself, except that an element whose parameter list is
 * `any` becomes an error message type, so passing such a tree to definePage fails to compile and
 * names the element. Catches `any` however it got there (a cast, a hand-built element, a future
 * factory change), not just the inference case the factory overloads prevent.
 */
export type CheckedTree<T> = {
  [K in keyof T]: T[K] extends UIElement<infer P>
    ? IsAny<P> extends true
      ? `Element ${K & string} has untyped (any) parameters: declare them, e.g. clickable<[id: string]>()`
      : T[K]
    : CheckedTree<T[K]>;
};

export function definePage<T extends PageTree>(name: string, tree: T & CheckedTree<T>): T {
  if (!PAGE_NAME.test(name)) throw new Error(`definePage: page name "${name}" must be PascalCase.`);
  const elements: UIElement<any>[] = [];
  bind(tree, name, [], elements);
  Object.defineProperty(tree, PAGE_META, { value: { name, elements } satisfies PageMeta, enumerable: false });
  return tree;
}

/** The page's metadata, or undefined if `value` is not a page made by definePage. */
export function pageMeta(value: unknown): PageMeta | undefined {
  return value && typeof value === 'object' ? (value as Record<symbol, PageMeta>)[PAGE_META] : undefined;
}

function bind(node: PageTree, page: string, path: string[], out: UIElement<any>[]): void {
  for (const [key, child] of Object.entries(node)) {
    const where = `${page}.${[...path, key].join('.')}`;
    if (child instanceof UIElement) {
      if (!ELEMENT_NAME.test(key)) throw new Error(`definePage: element ${where} must be UPPER_SNAKE_CASE.`);
      if (child.page) throw new Error(`definePage: ${where} reuses the element already declared as ${child.key}; call the factory again.`);
      child.page = page;
      child.path = [...path, key].join('.');
      out.push(child);
    } else if (child && typeof child === 'object') {
      if (!GROUP_NAME.test(key)) throw new Error(`definePage: group ${where} must be PascalCase.`);
      bind(child, page, [...path, key], out);
    } else {
      throw new Error(`definePage: ${where} is neither an element (clickable(), typeable(), ...) nor a group.`);
    }
  }
}
