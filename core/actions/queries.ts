import type { Locator } from '@playwright/test';
import type { UIElement } from '../elements/UIElement';
import type { ActionContext } from './Action';

/**
 * Reads from the page. Like actions they are values an element creates, and each concrete query
 * reads itself; the runtime (VoidApp.read) resolves the locator, runs it and logs the result.
 * For assertions that should retry, use `app.locate(EL)` with Playwright's `expect` instead.
 */
export abstract class Query<T> {
  /** What is read, as logged: "text", "count", ... */
  abstract readonly subject: string;

  constructor(readonly element: UIElement<any>) {}

  describe(): string {
    return `read ${this.subject} of ${this.element.displayText}`;
  }

  /** Reads the value. Called only by the runtime. */
  async read(context: ActionContext): Promise<T> {
    return this.readFrom(context.locate(this.element));
  }

  /** The value as it may appear in a log line. Overridden where the value can be a secret. */
  loggable(value: T): unknown {
    return value;
  }

  protected abstract readFrom(locator: Locator): Promise<T>;
}

/** Element names whose text values are never logged. */
const SECRET_NAME = /PASS(WORD|PHRASE)?|SECRET|TOKEN|OTP|CODE/i;

/** An input's value, or any other element's rendered text, trimmed. */
export class TextQuery extends Query<string> {
  readonly subject = 'text';
  loggable(value: string): unknown {
    return SECRET_NAME.test(this.element.name) ? '****' : value;
  }
  protected async readFrom(locator: Locator): Promise<string> {
    const text = await locator.evaluate((node) =>
      node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value : (node as HTMLElement).innerText
    );
    return text.trim();
  }
}

/** Every match's rendered text, trimmed, in DOM order. */
export class AllTextsQuery extends Query<string[]> {
  readonly subject = 'all texts';
  protected async readFrom(locator: Locator): Promise<string[]> {
    return (await locator.allInnerTexts()).map((text) => text.trim());
  }
}

export class CountQuery extends Query<number> {
  readonly subject = 'count';
  protected readFrom(locator: Locator): Promise<number> {
    return locator.count();
  }
}

/** A snapshot, not a wait: false the moment it's asked if the element isn't visible yet. */
export class VisibleQuery extends Query<boolean> {
  readonly subject = 'visibility';
  protected readFrom(locator: Locator): Promise<boolean> {
    return locator.isVisible();
  }
}

export class CheckedQuery extends Query<boolean> {
  readonly subject = 'checked state';
  protected readFrom(locator: Locator): Promise<boolean> {
    return locator.isChecked();
  }
}

export class AttributeQuery extends Query<string | null> {
  constructor(
    element: UIElement<any>,
    readonly name: string
  ) {
    super(element);
  }
  get subject(): string {
    return `attribute "${this.name}"`;
  }
  protected readFrom(locator: Locator): Promise<string | null> {
    return locator.getAttribute(this.name);
  }
}
