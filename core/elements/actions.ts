import type { UIElement } from './UIElement';

/**
 * Actions and queries are data, not calls: an element emits them, a flow is a list of them, and
 * the runtime (core/runtime/VoidApp.ts) executes them against a page. Keeping them as values
 * means a flow can be built, logged, reused and inspected before anything touches the browser.
 */

export type ActionKind =
  | 'click'
  | 'hover'
  | 'type'
  | 'clear'
  | 'append'
  | 'press'
  | 'check'
  | 'uncheck'
  | 'selectNative'
  | 'selectOption';

export class Action {
  constructor(
    readonly kind: ActionKind,
    readonly element: UIElement,
    /** Typed text, key name, or the option to pick, depending on kind. */
    readonly value?: string
  ) {}

  describe(): string {
    return `${this.kind} ${this.element.displayText}${this.value === undefined ? '' : ` (${this.value.length} chars)`}`;
  }
}

export type QueryKind = 'text' | 'allTexts' | 'count' | 'visible' | 'checked' | 'attribute';

/** A read from the page. `T` is what the runtime resolves it to. */
export class Query<T> {
  /** Phantom: carries the result type to VoidApp.read(). Never set at runtime. */
  declare readonly __result: T;

  constructor(
    readonly kind: QueryKind,
    readonly element: UIElement,
    /** Attribute name, for kind 'attribute'. */
    readonly name?: string
  ) {}
}

/** A reusable sequence of actions, e.g. `const signIn = (u, p) => flow(USER.type(u), PASS.type(p), SUBMIT.click())`. */
export function flow(...actions: Action[]): Action[] {
  return actions;
}
