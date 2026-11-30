import { clickable, dropdown, listable, readOnly, selectable } from '../../../core/elements/capabilities';
import { definePage } from '../../../core/elements/definePage';

/**
 * EXAMPLE element page: SauceDemo's product list. Shows a parameterized element
 * (ADD_TO_CART takes the product's slug: its locator template uses {0}), a native select,
 * a list read as a whole, and a two-role composite (the side menu: TRIGGER opens it, OPTION
 * is each link it shows).
 */
export const SauceProductsPage = definePage('SauceProductsPage', {
  Header: {
    Labels: {
      PAGE_TITLE: readOnly(),
      CART_BADGE: readOnly(),
    },
    Buttons: {
      CART_LINK: clickable(),
    },
  },
  Inventory: {
    ITEM_NAMES: listable(),
    ITEM_PRICES: listable(),
    ADD_TO_CART: clickable<[slug: string]>(),
    SORT_ORDER: selectable(),
  },
  SideMenu: {
    MENU: dropdown(),
  },
});
