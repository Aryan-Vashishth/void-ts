import { expect, type Locator, type Page } from '@playwright/test';
import { PlaywrightHelper } from '../utils/helpers/PlaywrightHelper';

/**
 * Shared base for page objects. Gives every page object the PlaywrightHelper (`this.ui`) so
 * all user-style interactions go through one place with one logging scheme. Page objects must
 * not call locator.click()/fill()/press() or page.goto() directly.
 *
 * No blanket post-action wait lives here. Each page object method waits on its OWN condition
 * afterwards (a heading, a URL, a specific element). A base class that added a fixed delay
 * after every action would impose that cost suite-wide from one file.
 *
 * Put helpers here only when several screens share them (a component library's checkbox, a
 * common toast). Screen-specific locators belong in the page object's constructor.
 */
export class BasePage {
  protected readonly ui: PlaywrightHelper;

  constructor(protected readonly page: Page) {
    this.ui = new PlaywrightHelper(page);
  }

  /**
   * What to click for a checkbox, radio or switch. Component libraries often render the native
   * input visually hidden under a drawn control, so a click on the input is intercepted; the
   * visible label takes it instead. Falls back to the control itself.
   */
  protected clickTargetFor(control: Locator): Locator {
    const label = control.locator('xpath=ancestor::label[1]').or(control.locator('xpath=following-sibling::label[1]'));
    return label.filter({ visible: true }).or(control).first();
  }

  /** Ticks a checkbox (if not already ticked) and waits until it reports checked. */
  protected async check(control: Locator, label?: string): Promise<void> {
    if (await control.isChecked()) return;
    await this.ui.click(this.clickTargetFor(control), { label });
    await expect(control).toBeChecked();
  }
}
