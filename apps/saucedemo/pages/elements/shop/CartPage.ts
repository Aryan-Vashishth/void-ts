import { clickable, listable, readOnly } from '@void-ts/web-automation/core/elements/capabilities';
import { definePage } from '@void-ts/web-automation/core/elements/definePage';

/**
 * SauceDemo's cart (`/cart.html`, behind sign-in). Locators: pages/locators/CartPage/.
 * The README's manual-automation walkthrough builds this page step by step.
 */
export const CartPage = definePage('CartPage', {
  Header: { Labels: { TITLE: readOnly() } },
  Items: { ITEM_NAMES: listable() },
  Buttons: { CHECKOUT: clickable() },
});
