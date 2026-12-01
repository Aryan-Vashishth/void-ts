/**
 * Compile-time contract of the element API. Not a Playwright spec: `npm run typecheck` checks
 * it. Each `@ts-expect-error` line MUST fail to compile; if one starts compiling, tsc reports
 * "Unused '@ts-expect-error' directive" and the check fails. That is how this file proves the
 * capability rules hold.
 */
import { ClickableElement, clickable, dropdown, listable, readOnly, selectable, typeable } from '../../core/elements/capabilities';
import { definePage } from '../../core/elements/definePage';

// The contract's own pages: the framework never depends on an app (docs/decisions/0016).
const ContractLoginPage = definePage('ContractLoginPage', {
  LoginForm: {
    Credentials: { USERNAME_FIELD: typeable(), PASSWORD_FIELD: typeable() },
    Buttons: { LOGIN_BUTTON: clickable() },
  },
  ErrorMessage: { Labels: { ERROR_BANNER: readOnly() } },
});
const ContractProductsPage = definePage('ContractProductsPage', {
  Inventory: {
    ITEM_NAMES: listable(),
    ADD_TO_CART: clickable<[slug: string]>(),
    SORT_ORDER: selectable(),
  },
  SideMenu: { MENU: dropdown() },
});

const { LoginForm, ErrorMessage } = ContractLoginPage;
const { Inventory, SideMenu } = ContractProductsPage;

// Allowed: each capability's own actions.
LoginForm.Buttons.LOGIN_BUTTON.click();
LoginForm.Credentials.USERNAME_FIELD.type('someone');
ErrorMessage.Labels.ERROR_BANNER.getText();
Inventory.ITEM_NAMES.allTexts();
Inventory.SORT_ORDER.select('Name (A to Z)');
SideMenu.MENU.select('Logout');
Inventory.ADD_TO_CART.with('sauce-labs-backpack').click();
LoginForm.Buttons.LOGIN_BUTTON.isVisible(); // queries every element has

// @ts-expect-error a read-only element cannot be clicked
ErrorMessage.Labels.ERROR_BANNER.click();

// @ts-expect-error a button cannot be typed into
LoginForm.Buttons.LOGIN_BUTTON.type('x');

// @ts-expect-error a text field has no getText(): read its value() instead
LoginForm.Credentials.USERNAME_FIELD.getText();

// @ts-expect-error a list is read, never clicked as a whole
Inventory.ITEM_NAMES.click();

// @ts-expect-error a parameterized element refuses actions until .with() supplies its argument
Inventory.ADD_TO_CART.click();

// @ts-expect-error .with() takes exactly the declared parameters
Inventory.ADD_TO_CART.with('a', 'b');

// @ts-expect-error a non-parameterized element takes no arguments
LoginForm.Buttons.LOGIN_BUTTON.with('x');

// @ts-expect-error elements are declared, not invented: a typo is a compile error
LoginForm.Buttons.LOGIN_BTN.click();

// ── The inference hole stays closed ───────────────────────────────────────────────────────
// A bare factory inside definePage must keep `[]` parameters (an earlier version inferred `any`
// here, which made every check below pass silently).
const Probe = definePage('ProbePage', { Group: { PLAIN: clickable(), ONE: clickable<[id: string]>() } });
Probe.Group.PLAIN.click();
Probe.Group.ONE.with('x').click();
// @ts-expect-error bare element: no arguments
Probe.Group.PLAIN.with('x');
// @ts-expect-error parameterized element: actions refused until .with()
Probe.Group.ONE.click();

// @ts-expect-error parameterized factories need at least one declared parameter
clickable<[]>();

// @ts-expect-error definePage rejects an element whose parameters are `any`, however it was made
definePage('AnyPage', { Group: { LOOSE: new ClickableElement<any>() } });
