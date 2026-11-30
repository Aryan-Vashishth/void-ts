import type { Locator, Page } from '@playwright/test';
import { debug, error, info } from '@void.01/advanced-logger';
import { NavigateAction, type Action, type ActionContext, type Query } from '../actions';
import type { ElementRole } from '../elements/roles';
import type { UIElement } from '../elements/UIElement';
import { registry as defaultRegistry, type LocatorRegistry } from '../locators/registry';
import { parseLocator, toLocator } from '../locators/strategy';
import { PlaywrightHelper } from './PlaywrightHelper';

/**
 * The element API runtime for one page: the single path every action and query takes.
 *
 *   app.run(LOGIN_BUTTON.click())            actions: each performs itself (core/actions/)
 *   app.read(ERROR_BANNER.getText())         queries: each reads itself, the result is logged
 *   expect(app.locate(ERROR_BANNER))...      the one escape hatch: a Locator for Playwright's
 *                                             retrying assertions (docs/decisions/0006)
 *
 * Elements resolve through the locator registry; interactions go through PlaywrightHelper, so
 * every step is logged and secrets are masked exactly as in page-object code. Waiting is
 * Playwright's: actions auto-wait for the element to be actionable.
 *
 * Logging: debug per step (what is about to run, the resolved locator), info for read results
 * (from here) and for each interaction (from PlaywrightHelper), error naming the step that
 * failed before the failure propagates.
 */
export class VoidApp implements ActionContext {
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

  /** Shorthand for `run(navigateTo(url))`: navigation runs through the same pipeline as every action. */
  async navigate(url: string): Promise<void> {
    await this.run(new NavigateAction(url));
  }

  /** Runs actions in order: a flow. Stops at the first failure, naming the step. */
  async run(...actions: Action[]): Promise<void> {
    for (const [index, action] of actions.entries()) {
      const step = actions.length > 1 ? `step ${index + 1}/${actions.length}: ` : '';
      debug.log(`[run] ${step}${action.describe()}`);
      try {
        await action.perform(this);
      } catch (err) {
        error.failed(`Failed: ${step}${action.describe()}`, { reason: (err as Error).message.split('\n')[0] });
        throw err;
      }
    }
  }

  /** Reads a value from the page once (no retry). The result is logged, masked if secret. */
  async read<T>(query: Query<T>): Promise<T> {
    debug.log(`[read] ${query.describe()}`);
    try {
      const value = await query.read(this);
      info.result(`Read ${query.subject}: ${query.element.displayText}`, { element: query.element.key, value: query.loggable(value) as never });
      return value;
    } catch (err) {
      error.failed(`Failed: ${query.describe()}`, { reason: (err as Error).message.split('\n')[0] });
      throw err;
    }
  }
}
