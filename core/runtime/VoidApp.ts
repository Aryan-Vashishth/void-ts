import { expect, type Locator, type Page } from '@playwright/test';
import { debug, info } from '@void.01/advanced-logger';
import type { Action, Query } from '../elements/actions';
import type { ElementRole } from '../elements/roles';
import type { UIElement } from '../elements/UIElement';
import { registry as defaultRegistry, type LocatorRegistry } from '../locators/registry';
import { parseLocator, toLocator } from '../locators/strategy';
import { PlaywrightHelper } from '../../utils/helpers/PlaywrightHelper';

/**
 * Executes element actions and queries against a Playwright page. Tests describe intent
 * (`app.run(LOGIN_BUTTON.click())`); this resolves each element through the locator registry
 * and performs the action through PlaywrightHelper, so every step is logged, secrets are masked
 * and the watch profile highlights, exactly as page-object code does.
 *
 * Waiting is Playwright's: actions auto-wait for the element to be actionable. For assertions,
 * take a Locator with `locate()` and use Playwright's retrying `expect`.
 */
export class VoidApp {
  readonly ui: PlaywrightHelper;

  constructor(
    readonly page: Page,
    private readonly registry: LocatorRegistry = defaultRegistry
  ) {
    this.ui = new PlaywrightHelper(page);
  }

  /** The Playwright Locator for an element's role (its primary role by default). */
  locate(element: UIElement<any>, role: ElementRole = element.primaryRole): Locator {
    const value = this.registry.value(element, role);
    debug.search(`Resolve ${element.key}.${role}`, { locator: value });
    return toLocator(this.page, parseLocator(value));
  }

  async navigate(url: string): Promise<void> {
    await this.ui.navigate(url);
  }

  /** Runs actions in order: a flow. */
  async run(...actions: Action[]): Promise<void> {
    for (const action of actions) await this.execute(action);
  }

  async read<T>(query: Query<T>): Promise<T> {
    const el = query.element;
    const loc = this.locate(el);
    let result: unknown;
    switch (query.kind) {
      case 'text':
        result = (await loc.evaluate((n) => (n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement ? n.value : (n as HTMLElement).innerText))).trim();
        break;
      case 'allTexts':
        result = (await loc.allInnerTexts()).map((t) => t.trim());
        break;
      case 'count':
        result = await loc.count();
        break;
      case 'visible':
        result = await loc.isVisible();
        break;
      case 'checked':
        result = await loc.isChecked();
        break;
      case 'attribute':
        result = await loc.getAttribute(query.name!);
        break;
    }
    const shown = SECRET_NAME.test(el.name) && query.kind === 'text' ? '****' : result;
    info.result(`Read ${query.kind}: ${el.displayText}`, { element: el.key, value: shown as never });
    return result as T;
  }

  private async execute(action: Action): Promise<void> {
    const el = action.element;
    const label = el.displayText;
    switch (action.kind) {
      case 'click':
        return this.ui.click(this.locate(el), { label });
      case 'hover':
        return this.ui.hover(this.locate(el), { label });
      case 'type':
        return this.ui.fill(this.locate(el), action.value!, { label });
      case 'clear':
        return this.ui.fill(this.locate(el), '', { label });
      case 'append': {
        const loc = this.locate(el);
        await this.ui.press('End', loc, { label });
        return this.ui.typeSequentially(loc, action.value!, { label });
      }
      case 'press':
        return this.ui.press(action.value!, this.locate(el), { label });
      case 'check':
      case 'uncheck': {
        const loc = this.locate(el);
        const want = action.kind === 'check';
        if ((await loc.isChecked()) !== want) await this.ui.click(loc, { label });
        await expect(loc).toBeChecked({ checked: want });
        return;
      }
      case 'selectNative':
        return this.ui.selectNativeOption(this.locate(el), action.value!, { label });
      case 'selectOption': {
        await this.ui.openDropdown(this.locate(el, 'TRIGGER'), { field: label });
        const options = this.locate(el, 'OPTION');
        const option = options.filter({ hasText: new RegExp(`^\\s*${escapeRegex(action.value!)}\\s*$`) }).first();
        return this.ui.selectOption(option, { dropdown: label });
      }
    }
  }
}

/** Element names whose read values are never logged. */
const SECRET_NAME = /PASS(WORD|PHRASE)?|SECRET|TOKEN|OTP|CODE/i;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
