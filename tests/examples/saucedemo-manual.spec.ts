/**
 * EXAMPLE: screen manuals (utils/manual/ScreenManual.ts) generated for SauceDemo, a public demo
 * shop. Each test brings a screen to the state worth documenting, then captures it: an
 * annotated screenshot plus a legend of what each numbered element does.
 *
 * The examples write into the test's own output folder, not docs/nav-map/screens/, because
 * SauceDemo is not the app under test. A real manual spec omits the second ScreenManual
 * argument and commits what it writes.
 *
 * Elements: pages/elements/saucedemo/*.ts   Run: npm run test:examples
 * Shared data changed: none (demo app, per-browser state only)
 */
import * as fs from 'node:fs';
import { test, expect } from '../../fixtures/pageFixtures';
import { flow, navigateTo } from '../../core/actions';
import { SauceLoginPage } from '../../pages/elements/saucedemo/SauceLoginPage';
import { SauceProductsPage } from '../../pages/elements/saucedemo/SauceProductsPage';
import { ScreenManual } from '../../utils/manual/ScreenManual';

const SAUCEDEMO = 'https://www.saucedemo.com/';
const { LoginForm } = SauceLoginPage;

test.describe('SauceDemo screen manuals', () => {
  test('the sign-in screen numbers its form and lists the error banner as absent', async ({ app }) => {
    await app.navigate(SAUCEDEMO);
    const manual = new ScreenManual(app, test.info().outputPath('manual'));

    const screen = await manual.capture(SauceLoginPage, { screen: 'sign-in', title: 'Sign in' });

    expect(screen.entries.map((e) => e.key)).toEqual([
      'SauceLoginPage.LoginForm.Credentials.USERNAME_FIELD',
      'SauceLoginPage.LoginForm.Credentials.PASSWORD_FIELD',
      'SauceLoginPage.LoginForm.Buttons.LOGIN_BUTTON',
    ]);
    expect(screen.absent.map((a) => a.key)).toContain('SauceLoginPage.ErrorMessage.Labels.ERROR_BANNER');
    expect(fs.statSync(screen.image).size).toBeGreaterThan(0);
    expect(fs.readFileSync(screen.legend, 'utf8')).toContain('| 3 | Login Button | Clickable | Signs in with the entered username and password |');
    await test.info().attach('sign-in.png', { path: screen.image, contentType: 'image/png' });
    await expect(app.page.locator('#__void_screen_manual__')).toHaveCount(0); // overlay removed
  });

  test('the product list numbers lists by their first match and skips the parameterized button', async ({ app }) => {
    await app.run(
      ...flow(
        navigateTo(SAUCEDEMO),
        LoginForm.Credentials.USERNAME_FIELD.type('standard_user'),
        LoginForm.Credentials.PASSWORD_FIELD.type('secret_sauce'),
        LoginForm.Buttons.LOGIN_BUTTON.click()
      )
    );
    const manual = new ScreenManual(app, test.info().outputPath('manual'));

    const screen = await manual.capture(SauceProductsPage, { screen: 'products', title: 'Products' });

    const names = screen.entries.find((e) => e.key.endsWith('ITEM_NAMES'));
    expect(names?.matches).toBeGreaterThan(1);
    expect(screen.absent.find((a) => a.key.endsWith('ADD_TO_CART'))?.reason).toMatch(/argument/);
    await test.info().attach('products.png', { path: screen.image, contentType: 'image/png' });
  });
});
