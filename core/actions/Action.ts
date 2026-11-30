import type { Locator } from '@playwright/test';
import type { ElementRole } from '../elements/roles';
import type { UIElement } from '../elements/UIElement';
import type { PlaywrightHelper } from '../runtime/PlaywrightHelper';

/**
 * What an action needs from the runtime to perform itself: the logged interaction gateway and a
 * way to turn an element into a Playwright locator. VoidApp is the implementation; unit tests
 * pass a recording fake. Actions see nothing else of the runtime.
 */
export interface ActionContext {
  readonly ui: PlaywrightHelper;
  locate(element: UIElement<any>, role?: ElementRole): Locator;
}

/**
 * One step of a flow. Actions are values: an element (or the page) creates one, a flow is a
 * list of them, and the runtime runs them in order by calling `perform`. Each concrete action
 * owns its own behaviour, so adding one is a new class, never an edit to the runtime.
 */
export abstract class Action {
  /** Human description for logs and errors, e.g. "click Login Button". */
  abstract describe(): string;

  /** Performs the action. Called only by the runtime (VoidApp.run). */
  abstract perform(context: ActionContext): Promise<void>;
}

/** An action on one element: the element's display text is its label in every log line. */
export abstract class ElementAction<E extends UIElement<any> = UIElement<any>> extends Action {
  /** The verb shown in logs, e.g. "click". */
  protected abstract readonly verb: string;

  constructor(readonly element: E) {
    super();
  }

  describe(): string {
    return `${this.verb} ${this.element.displayText}`;
  }

  /** The `label` passed to PlaywrightHelper: used when the locator has no readable text. */
  protected get label(): { label: string } {
    return { label: this.element.displayText };
  }
}
