import { AttributeQuery, VisibleQuery, type Query } from '../actions/queries';
import type { ElementRole } from './roles';

/** A value substituted into a parameterized locator: `{0}`, `{1}`, ... */
export type Param = string | number;

/**
 * Base of every element. An element is declared once inside a page (core/elements/definePage.ts),
 * which gives it its identity: the page it belongs to and its path within that page
 * (`LoginForm.Buttons.LOGIN_BUTTON`). Its locators are NOT in code: they live in the page's
 * locator registry, keyed by that path plus a role (core/locators/registry.ts).
 *
 * `P` is the element's parameter list. An element declared `clickable<[slug: string]>()` has a
 * locator template with `{0}` in it, and the compiler refuses its actions until `.with(slug)`
 * supplies the value. Elements with no parameters (`P = []`) act directly.
 */
export abstract class UIElement<P extends readonly Param[] = readonly Param[]> {
  /** Phantom: makes UIElement<[string]> and UIElement<[]> distinct types. Never set at runtime. */
  declare readonly __params: P;

  /** The capability's name, as the sync CLI and logs report it. */
  abstract readonly capability: string;
  /** The locator roles this element needs, primary first. */
  abstract readonly roles: readonly ElementRole[];

  /** Set by definePage. */
  page = '';
  /** Dotted path inside the page, e.g. "LoginForm.Buttons.LOGIN_BUTTON". Set by definePage. */
  path = '';
  /** Values for the locator template's `{n}` placeholders, set by `with()`. */
  args: readonly Param[] = [];
  /** What the element does for the user, for screen manuals. Set with `describedAs()`. */
  description = '';

  /** The constant's own name, e.g. "LOGIN_BUTTON". */
  get name(): string {
    return this.path.slice(this.path.lastIndexOf('.') + 1);
  }

  /** "<Page>.<path>": the element's identity in logs and errors. */
  get key(): string {
    return `${this.page}.${this.path}`;
  }

  /** Human name for logs: the first argument when parameterized, else the constant in Title Case. */
  get displayText(): string {
    if (this.args.length) return String(this.args[0]);
    return this.name
      .split('_')
      .filter(Boolean)
      .map((t) => t[0] + t.slice(1).toLowerCase())
      .join(' ');
  }

  get primaryRole(): ElementRole {
    return this.roles[0];
  }

  // Queries every element supports, whatever its capability.
  isVisible(): Query<boolean> {
    return new VisibleQuery(this);
  }

  attribute(name: string): Query<string | null> {
    return new AttributeQuery(this, name);
  }

  /**
   * A copy of this element carrying what it does for the user, written in the page definition
   * so screen manuals (utils/manual/) are generated from code, never maintained by hand:
   *
   *   LOGIN_BUTTON: clickable().describedAs('Signs in with the entered username and password'),
   */
  describedAs(description: string): this {
    return this.copyWith({ description });
  }

  /** A copy of this element bound to `args`. Capabilities expose it typed as `with(...args: P)`. */
  protected bindArgs<T extends UIElement<any>>(args: readonly Param[]): T {
    return this.copyWith({ args }) as unknown as T;
  }

  /** Elements are values: changes produce a copy of the same capability class. */
  private copyWith(changes: Partial<Pick<UIElement<any>, 'args' | 'description'>>): this {
    const copy = Object.create(Object.getPrototypeOf(this)) as this;
    Object.assign(copy, this, changes);
    return copy;
  }
}
