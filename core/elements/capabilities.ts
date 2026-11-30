import { Action, Query } from './actions';
import { ElementRole } from './roles';
import { UIElement, type Param } from './UIElement';

/**
 * Capabilities: what an element can do. Each is a class whose methods are the only actions the
 * compiler allows on it, so `ERROR_BANNER.click()` on a read-only element does not compile, and
 * a parameterized element's actions are refused until `.with(...)` supplies its arguments
 * (the `this: X<[]>` parameter on every action).
 *
 * Declare elements with the factory functions at the bottom, inside definePage().
 * To add a capability: a class extending UIElement with its roles, its actions/queries, and
 * `with()`; a factory; and the action's execution in core/runtime/VoidApp.ts.
 */

type Unbound<P extends readonly Param[]> = P;

export class ClickableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Clickable';
  readonly roles = [ElementRole.TRIGGER] as const;

  click(this: ClickableElement<[]>): Action {
    return new Action('click', this);
  }
  hover(this: ClickableElement<[]>): Action {
    return new Action('hover', this);
  }
  with(...args: Unbound<P>): ClickableElement<[]> {
    return this.bindArgs(args);
  }
}

export class TypeableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Typeable';
  readonly roles = [ElementRole.INPUT] as const;

  /** Replaces the field's content. */
  type(this: TypeableElement<[]>, text: string): Action {
    return new Action('type', this, text);
  }
  /** Adds to the end of the field's content. */
  append(this: TypeableElement<[]>, text: string): Action {
    return new Action('append', this, text);
  }
  clear(this: TypeableElement<[]>): Action {
    return new Action('clear', this);
  }
  /** Presses a key in the field, e.g. "Enter". */
  press(this: TypeableElement<[]>, key: string): Action {
    return new Action('press', this, key);
  }
  value(this: TypeableElement<[]>): Query<string> {
    return new Query<string>('text', this);
  }
  with(...args: Unbound<P>): TypeableElement<[]> {
    return this.bindArgs(args);
  }
}

export class ReadOnlyElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'ReadOnly';
  readonly roles = [ElementRole.TEXT] as const;

  getText(this: ReadOnlyElement<[]>): Query<string> {
    return new Query<string>('text', this);
  }
  with(...args: Unbound<P>): ReadOnlyElement<[]> {
    return this.bindArgs(args);
  }
}

export class CheckableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Checkable';
  readonly roles = [ElementRole.INPUT] as const;

  check(this: CheckableElement<[]>): Action {
    return new Action('check', this);
  }
  uncheck(this: CheckableElement<[]>): Action {
    return new Action('uncheck', this);
  }
  isChecked(this: CheckableElement<[]>): Query<boolean> {
    return new Query<boolean>('checked', this);
  }
  with(...args: Unbound<P>): CheckableElement<[]> {
    return this.bindArgs(args);
  }
}

/** A native `<select>`: options are picked by their visible label. */
export class SelectableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Selectable';
  readonly roles = [ElementRole.INPUT] as const;

  select(this: SelectableElement<[]>, label: string): Action {
    return new Action('selectNative', this, label);
  }
  with(...args: Unbound<P>): SelectableElement<[]> {
    return this.bindArgs(args);
  }
}

/**
 * A composite control: a TRIGGER that opens it and the OPTIONs it then shows (a custom dropdown,
 * a menu, an autocomplete). Two roles, so two locators in the registry.
 */
export class DropdownElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Dropdown';
  readonly roles = [ElementRole.TRIGGER, ElementRole.OPTION] as const;

  /** Opens the control and picks the option whose text is exactly `option`. */
  select(this: DropdownElement<[]>, option: string): Action {
    return new Action('selectOption', this, option);
  }
  with(...args: Unbound<P>): DropdownElement<[]> {
    return this.bindArgs(args);
  }
}

/** A repeated set read together (list rows, card titles). */
export class ListableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Listable';
  readonly roles = [ElementRole.LIST] as const;

  allTexts(this: ListableElement<[]>): Query<string[]> {
    return new Query<string[]>('allTexts', this);
  }
  count(this: ListableElement<[]>): Query<number> {
    return new Query<number>('count', this);
  }
  with(...args: Unbound<P>): ListableElement<[]> {
    return this.bindArgs(args);
  }
}

// ── Factories: what page definitions call. A type argument declares parameters:
//    ADD_TO_CART: clickable<[slug: string]>()   ->  locator template uses {0}
export const clickable = <P extends readonly Param[] = []>(): ClickableElement<NoInfer<P>> => new ClickableElement<P>();
export const typeable = <P extends readonly Param[] = []>(): TypeableElement<NoInfer<P>> => new TypeableElement<P>();
export const readOnly = <P extends readonly Param[] = []>(): ReadOnlyElement<NoInfer<P>> => new ReadOnlyElement<P>();
export const checkable = <P extends readonly Param[] = []>(): CheckableElement<NoInfer<P>> => new CheckableElement<P>();
export const selectable = <P extends readonly Param[] = []>(): SelectableElement<NoInfer<P>> => new SelectableElement<P>();
export const dropdown = <P extends readonly Param[] = []>(): DropdownElement<NoInfer<P>> => new DropdownElement<P>();
export const listable = <P extends readonly Param[] = []>(): ListableElement<NoInfer<P>> => new ListableElement<P>();
// NoInfer on the return type matters: without it, a bare `clickable()` inside definePage's object
// literal infers P from the contextual type (UIElement<any>) as `any`, which silently disables the
// parameter checks. With it, P falls back to its default `[]` (tests/types/element-api.typecheck.ts).
