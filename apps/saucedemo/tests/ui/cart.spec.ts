/**
 * SauceDemo's cart: what was added is what the cart lists.
 *
 * Nav-map flows (docs/nav-map/shop.md): sign-in, add-to-cart
 * Elements: pages/elements/shop/*.ts   Locators: pages/locators/<Page>/locators.properties
 * Personas: none (public demo; the flows sign in with the demo account from env/.env.<TEST_ENV>)
 * Shared data changed: none (demo app, per-browser state only)
 */
import { test, expect } from '../../fixtures/ui';
import { ShopFlows } from '../../helpers/ShopFlows';
import { CartPage } from '../../pages/elements/shop/CartPage';
import { SauceProductsPage } from '../../pages/elements/shop/SauceProductsPage';

const { Header, Inventory } = SauceProductsPage;

test.describe('Cart', () => {
  test('the cart lists the added product', async ({ app }) => {
    await app.run(...ShopFlows.signInAsStandardUser());
    await app.run(Inventory.ADD_TO_CART.with('sauce-labs-backpack').click(), Header.Buttons.CART_LINK.click());
    expect(await app.read(CartPage.Items.ITEM_NAMES.allTexts())).toEqual(['Sauce Labs Backpack']);
  });
});
