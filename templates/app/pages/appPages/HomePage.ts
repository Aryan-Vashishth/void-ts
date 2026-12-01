import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from '@void-ts/web-automation/pages/BasePage';

/**
 * EXAMPLE page object: the screen a signed-in user reaches at HOME_PATH (default "/").
 * Replace the locators with ones from your app's nav map (docs/nav-map/), or delete this
 * file once you have real page objects.
 *
 * Conventions every page object follows:
 *  - locators declared in the constructor, role- and label-based first, data-testid next;
 *  - actions go through this.ui (logged, masked, highlighted in the watch profile);
 *  - a method may `expect` only its own landmark after acting; feature assertions stay in specs.
 */
export class HomePage extends BasePage {
  readonly path = process.env.HOME_PATH || '/';
  /** Something present on every signed-in page: proves the session is live. */
  readonly landmark: Locator;
  readonly mainNav: Locator;

  constructor(page: Page) {
    super(page);
    this.landmark = page.getByRole('main');
    this.mainNav = page.getByRole('navigation').first();
  }

  async open(): Promise<void> {
    await this.ui.navigate(this.path);
    await expect(this.landmark).toBeVisible();
  }

  /** The visible names of the main navigation's links, for specs to assert on. */
  async navLinkNames(): Promise<string[]> {
    const names = await this.mainNav.getByRole('link').allInnerTexts();
    return names.map((n) => n.trim()).filter(Boolean);
  }
}
