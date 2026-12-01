# Nav map: Shop

Signing in, the product list (cart badge, add to cart, sorting) and the side menu. Elements
are element-API pages (`pages/elements/shop/SauceLoginPage.ts`, `SauceProductsPage.ts`); the flows
are code in `helpers/ShopFlows.ts`.

## Screens

- [Sign in](screens/sign-in/page.md)
- [Products](screens/products/page.md)

#### flow: sign-in
**Status:** unverified (explored 2026-11-30, dev)
**Persona:** none (demo account from env)
**Route:** `/`
**Preconditions:** none
**Steps:**
1. Open `/` (`ShopFlows.openSignIn`)
2. Type the username: `SauceLoginPage.LoginForm.Credentials.USERNAME_FIELD`
3. Type the password: `SauceLoginPage.LoginForm.Credentials.PASSWORD_FIELD`
4. Click `SauceLoginPage.LoginForm.Buttons.LOGIN_BUTTON`
**Success signal:** `SauceProductsPage.Header.Labels.PAGE_TITLE` reads "Products"
**Teardown:** none needed
**Used by:** `helpers/ShopFlows.ts`, `tests/ui/shop.spec.ts`, `tests/manuals/screens.spec.ts`
**Notes:** An empty submit shows `ERROR_BANNER` ("Epic sadface: Username is required"),
dismissed with `ERROR_DISMISS`.

#### flow: add-to-cart
**Status:** unverified (explored 2026-11-30, dev)
**Persona:** none (demo account from env)
**Route:** `/inventory.html`
**Preconditions:** signed in (`sign-in`)
**Steps:**
1. Click `SauceProductsPage.Inventory.ADD_TO_CART.with('<product-slug>')`
**Success signal:** `Header.Labels.CART_BADGE` shows the item count
**Teardown:** none needed (cart state is per browser session)
**Used by:** `tests/ui/shop.spec.ts`
**Notes:** The slug is the product name in kebab-case (`sauce-labs-backpack`). The button
then reads "Remove". The cart badge is not rendered while the cart is empty.

#### flow: sort-products
**Status:** unverified (explored 2026-11-30, dev)
**Persona:** none (demo account from env)
**Route:** `/inventory.html`
**Preconditions:** signed in (`sign-in`)
**Steps:**
1. Select an option in `SauceProductsPage.Inventory.SORT_ORDER` (native select):
   "Name (A to Z)", "Name (Z to A)", "Price (low to high)", "Price (high to low)"
**Success signal:** `Inventory.ITEM_NAMES` / `ITEM_PRICES` read in the chosen order
**Teardown:** none needed
**Used by:** `tests/ui/shop.spec.ts`

#### flow: logout
**Status:** unverified (explored 2026-11-30, dev)
**Persona:** none (demo account from env)
**Route:** any signed-in page
**Preconditions:** signed in (`sign-in`)
**Steps:**
1. `SauceProductsPage.SideMenu.MENU.select('Logout')` (opens the menu, picks the link)
**Success signal:** `SauceLoginPage.LoginForm.Buttons.LOGIN_BUTTON` is visible
**Teardown:** none needed
**Used by:** `tests/ui/shop.spec.ts`
