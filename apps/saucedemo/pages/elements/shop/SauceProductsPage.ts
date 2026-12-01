import { clickable, dropdown, listable, readOnly, selectable } from '@void-ts/web-automation/core/elements/capabilities';
import { definePage } from '@void-ts/web-automation/core/elements/definePage';

/**
 * EXAMPLE element page: SauceDemo's product list. Shows a parameterized element
 * (ADD_TO_CART takes the product's slug: its locator template uses {0}), a native select,
 * a list read as a whole, and a two-role composite (the side menu: TRIGGER opens it, OPTION
 * is each link it shows).
 */
export const SauceProductsPage = definePage('SauceProductsPage', {
  Header: {
    Labels: {
      PAGE_TITLE: readOnly().describedAs('Names the current section of the shop'),
      CART_BADGE: readOnly().describedAs('How many items are in the cart; hidden when it is empty'),
    },
    Buttons: {
      CART_LINK: clickable().describedAs('Opens the cart'),
    },
  },
  Inventory: {
    ITEM_NAMES: listable().describedAs('Product names, in the current sort order'),
    ITEM_PRICES: listable().describedAs('Product prices, in the same order as the names'),
    ADD_TO_CART: clickable<[slug: string]>().describedAs("Adds that product to the cart; becomes 'Remove' once added"),
    SORT_ORDER: selectable().describedAs('Sorts the products by name or price'),
  },
  SideMenu: {
    MENU: dropdown().describedAs('Opens the side menu: all items, about, logout, reset app state'),
  },
});
