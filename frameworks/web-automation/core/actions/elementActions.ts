import type { UIElement } from '../elements/UIElement';
import { ElementAction, type ActionContext } from './Action';

/**
 * The concrete element actions. Capabilities (core/elements/capabilities.ts) create them; each
 * performs itself through the context's PlaywrightHelper, which does the logging.
 */

export class ClickAction extends ElementAction {
  protected readonly verb = 'click';
  async perform(context: ActionContext): Promise<void> {
    await context.ui.click(context.locate(this.element), this.label);
  }
}

export class HoverAction extends ElementAction {
  protected readonly verb = 'hover';
  async perform(context: ActionContext): Promise<void> {
    await context.ui.hover(context.locate(this.element), this.label);
  }
}

/** An action that carries text (typed text, a key, an option): logged by length, never by value. */
abstract class TextElementAction extends ElementAction {
  constructor(
    element: UIElement<any>,
    readonly text: string
  ) {
    super(element);
  }
  describe(): string {
    return `${super.describe()} (${this.text.length} chars)`;
  }
}

/** Replaces the field's content. */
export class TypeAction extends TextElementAction {
  protected readonly verb = 'type';
  async perform(context: ActionContext): Promise<void> {
    await context.ui.fill(context.locate(this.element), this.text, this.label);
  }
}

/** Adds to the end of the field's content, key by key. */
export class AppendAction extends TextElementAction {
  protected readonly verb = 'append';
  async perform(context: ActionContext): Promise<void> {
    const field = context.locate(this.element);
    await context.ui.press('End', field, this.label);
    await context.ui.typeSequentially(field, this.text, this.label);
  }
}

export class ClearAction extends ElementAction {
  protected readonly verb = 'clear';
  async perform(context: ActionContext): Promise<void> {
    await context.ui.clear(context.locate(this.element), this.label);
  }
}

/** Presses a key in the field, e.g. "Enter". */
export class PressAction extends ElementAction {
  protected readonly verb = 'press';
  constructor(
    element: UIElement<any>,
    readonly key: string
  ) {
    super(element);
  }
  describe(): string {
    return `press ${this.key} in ${this.element.displayText}`;
  }
  async perform(context: ActionContext): Promise<void> {
    await context.ui.press(this.key, context.locate(this.element), this.label);
  }
}

/** Sets a checkbox or radio to a state; Playwright verifies the state afterwards. */
export class SetCheckedAction extends ElementAction {
  constructor(
    element: UIElement<any>,
    readonly checked: boolean
  ) {
    super(element);
  }
  protected get verb(): string {
    return this.checked ? 'check' : 'uncheck';
  }
  async perform(context: ActionContext): Promise<void> {
    await context.ui.setChecked(context.locate(this.element), this.checked, this.label);
  }
}

/** Picks an option of a native `<select>` by its visible label. */
export class SelectNativeAction extends ElementAction {
  protected readonly verb = 'select';
  constructor(
    element: UIElement<any>,
    readonly optionLabel: string
  ) {
    super(element);
  }
  describe(): string {
    return `select "${this.optionLabel}" in ${this.element.displayText}`;
  }
  async perform(context: ActionContext): Promise<void> {
    await context.ui.selectNativeOption(context.locate(this.element), this.optionLabel, this.label);
  }
}

/** Opens a composite dropdown (its TRIGGER) and picks the OPTION whose text is exactly `option`. */
export class SelectOptionAction extends ElementAction {
  protected readonly verb = 'select';
  constructor(
    element: UIElement<any>,
    readonly option: string
  ) {
    super(element);
  }
  describe(): string {
    return `select "${this.option}" in ${this.element.displayText}`;
  }
  async perform(context: ActionContext): Promise<void> {
    await context.ui.openDropdown(context.locate(this.element, 'TRIGGER'), { field: this.element.displayText });
    const option = context
      .locate(this.element, 'OPTION')
      .filter({ hasText: SelectOptionAction.exactText(this.option) })
      .first();
    await context.ui.selectOption(option, { dropdown: this.element.displayText });
  }

  /** Matches the whole visible text (surrounding whitespace allowed), not a substring. */
  private static exactText(text: string): RegExp {
    return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
  }
}
