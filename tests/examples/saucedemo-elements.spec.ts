/**
 * EXAMPLE: the element API against SauceDemo (a public demo shop; its demo credentials are
 * printed on its own login page). Mirrors void's Java SauceDemo examples.
 *
 * Elements: pages/elements/saucedemo/*.ts   Locators: pages/locators/<Page>/locators.properties
 * Run: npx playwright test --project=examples
 * Shared data changed: none (demo app, per-browser state only)
 */
import { info } from '@void.01/advanced-logger';
import { test, expect } from '../../fixtures/pageFixtures';
import { flow } from '../../core/elements/actions';
import { SauceLoginPage } from '../../pages/elements/saucedemo/SauceLoginPage';
import { SauceProductsPage } from '../../pages/elements/saucedemo/SauceProductsPage';

const SAUCEDEMO = 'https://www.saucedemo.com/';
const { LoginForm, ErrorMessage } = SauceLoginPage;
const { Header, Inventory, SideMenu } = SauceProductsPage;

/** A reusable flow: plain data until app.run() executes it. */
const signIn = (user: string, password: string) =>
  flow(
    LoginForm.Credentials.USERNAME_FIELD.type(user),
    LoginForm.Credentials.PASSWORD_FIELD.type(password),
    LoginForm.Buttons.LOGIN_BUTTON.click()
  );

test.describe('SauceDemo through the element API', () => {
  test.beforeEach(async ({ app }) => {
    await app.navigate(SAUCEDEMO);
  });

  test('an empty sign-in shows the username error, which can be dismissed', async ({ app }) => {
    await app.run(LoginForm.Buttons.LOGIN_BUTTON.click());

    info.verifying('error banner text');
    expect(await app.read(ErrorMessage.Labels.ERROR_BANNER.getText())).toBe('Epic sadface: Username is required');

    await app.run(ErrorMessage.Buttons.ERROR_DISMISS.click());
    await expect(app.locate(ErrorMessage.Labels.ERROR_BANNER)).toBeHidden();
  });

  test('a signed-in user can add a product and sort the list', async ({ app }) => {
    await app.run(...signIn('standard_user', 'secret_sauce'));
    await expect(app.locate(Header.Labels.PAGE_TITLE)).toHaveText('Products');

    // Parameterized element: the slug fills {0} in the locator template.
    await app.run(Inventory.ADD_TO_CART.with('sauce-labs-backpack').click());
    await expect(app.locate(Header.Labels.CART_BADGE)).toHaveText('1');

    await app.run(Inventory.SORT_ORDER.select('Name (Z to A)'));
    const names = await app.read(Inventory.ITEM_NAMES.allTexts());
    info.verifying('names sorted Z to A', { count: names.length });
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual([...names].sort((a, b) => b.localeCompare(a)));

    await app.run(Inventory.SORT_ORDER.select('Price (low to high)'));
    const prices = (await app.read(Inventory.ITEM_PRICES.allTexts())).map((p) => Number(p.replace('$', '')));
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test('the side menu (a two-role dropdown) logs the user out', async ({ app }) => {
    await app.run(...signIn('standard_user', 'secret_sauce'));
    await app.run(SideMenu.MENU.select('Logout'));
    await expect(app.locate(LoginForm.Buttons.LOGIN_BUTTON)).toBeVisible();
  });
});
