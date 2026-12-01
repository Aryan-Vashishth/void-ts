/**
 * SauceDemo's screen manuals (docs/nav-map/screens/<screen>/): each test brings a screen to the
 * state worth documenting and captures it: an annotated screenshot (images/) with a #id callout per
 * element, and page.md saying what each #id does. Runs only with `npm run manuals` (the manuals
 * layer is opt-in); the files it writes are committed.
 *
 * Nav-map flows (docs/nav-map/shop.md): sign-in
 * Shared data changed: none (demo app, per-browser state only)
 */
import * as fs from 'node:fs';
import { ScreenManual } from '@void-ts/framework/utils/manual/ScreenManual';
import { test, expect } from '../../fixtures/ui';
import { ShopFlows } from '../../helpers/ShopFlows';
import { SauceLoginPage } from '../../pages/elements/SauceLoginPage';
import { SauceProductsPage } from '../../pages/elements/SauceProductsPage';

test.describe('Screen manuals', () => {
  test('sign-in screen', async ({ app }) => {
    await app.run(...ShopFlows.openSignIn());

    const screen = await new ScreenManual(app).capture(SauceLoginPage, { screen: 'sign-in', title: 'Sign in' });

    expect(screen.entries.map((e) => e.key)).toEqual([
      'SauceLoginPage.LoginForm.Credentials.USERNAME_FIELD',
      'SauceLoginPage.LoginForm.Credentials.PASSWORD_FIELD',
      'SauceLoginPage.LoginForm.Buttons.LOGIN_BUTTON',
    ]);
    expect(screen.absent.map((a) => a.key)).toContain('SauceLoginPage.ErrorMessage.Labels.ERROR_BANNER');
    expect(fs.readFileSync(screen.page, 'utf8')).toContain('| `#login-button` | Login Button | Clickable | Signs in with the entered username and password |');
    await expect(app.page.locator('#__void_screen_manual__')).toHaveCount(0); // overlay removed
  });

  test('product list', async ({ app }) => {
    await app.run(...ShopFlows.signInAsStandardUser());

    const screen = await new ScreenManual(app).capture(SauceProductsPage, { screen: 'products', title: 'Products' });

    expect(screen.entries.find((e) => e.key.endsWith('ITEM_NAMES'))?.matches).toBeGreaterThan(1);
    expect(screen.absent.find((a) => a.key.endsWith('ADD_TO_CART'))?.reason).toMatch(/argument/);
  });
});
