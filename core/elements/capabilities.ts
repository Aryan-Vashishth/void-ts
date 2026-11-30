import {
  AllTextsQuery,
  AppendAction,
  CheckedQuery,
  ClearAction,
  ClickAction,
  CountQuery,
  HoverAction,
  PressAction,
  SelectNativeAction,
  SelectOptionAction,
  SetCheckedAction,
  TextQuery,
  TypeAction,
  type Action,
  type Query,
} from '../actions';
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
 * `with()`, plus a factory. A new kind of action is a new class in core/actions/ that performs
 * itself; the runtime never changes.
 */

type Unbound<P extends readonly Param[]> = P;

export class ClickableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Clickable';
  readonly roles = [ElementRole.TRIGGER] as const;

  click(this: ClickableElement<[]>): Action {
    return new ClickAction(this);
  }
  hover(this: ClickableElement<[]>): Action {
    return new HoverAction(this);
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
    return new TypeAction(this, text);
  }
  /** Adds to the end of the field's content. */
  append(this: TypeableElement<[]>, text: string): Action {
    return new AppendAction(this, text);
  }
  clear(this: TypeableElement<[]>): Action {
    return new ClearAction(this);
  }
  /** Presses a key in the field, e.g. "Enter". */
  press(this: TypeableElement<[]>, key: string): Action {
    return new PressAction(this, key);
  }
  value(this: TypeableElement<[]>): Query<string> {
    return new TextQuery(this);
  }
  with(...args: Unbound<P>): TypeableElement<[]> {
    return this.bindArgs(args);
  }
}

export class ReadOnlyElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'ReadOnly';
  readonly roles = [ElementRole.TEXT] as const;

  getText(this: ReadOnlyElement<[]>): Query<string> {
    return new TextQuery(this);
  }
  with(...args: Unbound<P>): ReadOnlyElement<[]> {
    return this.bindArgs(args);
  }
}

export class CheckableElement<P extends readonly Param[] = []> extends UIElement<P> {
  readonly capability = 'Checkable';
  readonly roles = [ElementRole.INPUT] as const;

  check(this: CheckableElement<[]>): Action {
    return new SetCheckedAction(this, true);
  }
  uncheck(this: CheckableElement<[]>): Action {
    return new SetCheckedAction(this, false);
  }
  isChecked(this: CheckableElement<[]>): Query<boolean> {
    return new CheckedQuery(this);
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
    return new SelectNativeAction(this, label);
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
    return new SelectOptionAction(this, option);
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
    return new AllTextsQuery(this);
  }
  count(this: ListableElement<[]>): Query<number> {
    return new CountQuery(this);
  }
  with(...args: Unbound<P>): ListableElement<[]> {
    return this.bindArgs(args);
  }
}

// ── Factories: what page definitions call.
//
//   LOGIN_BUTTON: clickable()                 no parameters
//   ADD_TO_CART: clickable<[slug: string]>()   one parameter: the locator template uses {0}
//
// Each factory is overloaded so the compiler can never quietly lose an element's parameter types.
// The bare call resolves to the first, NON-generic signature: there is no type parameter for
// TypeScript to infer from context (an earlier generic version inferred `any` from definePage's
// object literal, which disabled every parameter check without an error). The second signature
// applies only when parameters are written explicitly, and requires at least one. definePage()
// additionally rejects any element whose parameters are `any`. tests/types/element-api.typecheck.ts
// pins all of this.

/** One or more locator parameters. */
export type Params = readonly [Param, ...Param[]];

export function clickable(): ClickableElement<[]>;
export function clickable<P extends Params>(): ClickableElement<P>;
export function clickable(): ClickableElement<readonly Param[]> {
  return new ClickableElement();
}

export function typeable(): TypeableElement<[]>;
export function typeable<P extends Params>(): TypeableElement<P>;
export function typeable(): TypeableElement<readonly Param[]> {
  return new TypeableElement();
}

export function readOnly(): ReadOnlyElement<[]>;
export function readOnly<P extends Params>(): ReadOnlyElement<P>;
export function readOnly(): ReadOnlyElement<readonly Param[]> {
  return new ReadOnlyElement();
}

export function checkable(): CheckableElement<[]>;
export function checkable<P extends Params>(): CheckableElement<P>;
export function checkable(): CheckableElement<readonly Param[]> {
  return new CheckableElement();
}

export function selectable(): SelectableElement<[]>;
export function selectable<P extends Params>(): SelectableElement<P>;
export function selectable(): SelectableElement<readonly Param[]> {
  return new SelectableElement();
}

export function dropdown(): DropdownElement<[]>;
export function dropdown<P extends Params>(): DropdownElement<P>;
export function dropdown(): DropdownElement<readonly Param[]> {
  return new DropdownElement();
}

export function listable(): ListableElement<[]>;
export function listable<P extends Params>(): ListableElement<P>;
export function listable(): ListableElement<readonly Param[]> {
  return new ListableElement();
}
