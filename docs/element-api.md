# Element API (prototype)

A TypeScript take on void's element model: pages are typed vocabularies of elements, locators
live outside code in a registry, and a CLI keeps the two in step. Built on Playwright; actions
run through the logged `PlaywrightHelper`.

```
pages/elements/<area>/<Page>.ts         what exists on the page and what it can do (code)
pages/locators/<Page>/locators.properties   where each element is (data, edited by people and the LLM)
pages/locators/<Page>/locators.json         generated from the .properties; read at runtime
```

## 1. Declare a page

```ts
export const LoginPage = definePage('LoginPage', {
  LoginForm: {
    Credentials: { USERNAME_FIELD: typeable(), PASSWORD_FIELD: typeable() },
    Buttons: { LOGIN_BUTTON: clickable() },
  },
  Results: {
    ROW_TITLES: listable(),
    OPEN_ROW: clickable<[id: string]>(), // parameterized: its locator uses {0}
  },
});
```

Groups are PascalCase, elements UPPER_SNAKE (enforced). The path is the registry key, so a
rename shows up as a missing key plus an orphan in the sync report.

An element can say what it does for the user, which screen manuals print beside its number
(`docs/decisions/0015`):

```ts
LOGIN_BUTTON: clickable().describedAs('Signs in with the entered username and password'),
```

| Capability | Roles (registry keys) | Actions / queries |
|---|---|---|
| `clickable()` | TRIGGER | `click()`, `hover()` |
| `typeable()` | INPUT | `type()`, `append()`, `clear()`, `press(key)`, `value()` |
| `readOnly()` | TEXT | `getText()` |
| `checkable()` | INPUT | `check()`, `uncheck()` (set the state; Playwright verifies it), `isChecked()` |
| `selectable()` | INPUT | `select(label)` (native `<select>`) |
| `dropdown()` | TRIGGER, OPTION | `select(option)` (opens, then picks by exact text) |
| `listable()` | LIST | `allTexts()`, `count()` |
| every element | | `isVisible()`, `attribute(name)` |

The compiler enforces the capability: `ERROR_BANNER.click()` on a read-only element, `.type()`
on a button, or `OPEN_ROW.click()` before `.with(id)` do not compile.
`tests/types/element-api.typecheck.ts` pins these rules and `npm run typecheck` checks it.

Each action and query is its own class in `core/actions/` (`ClickAction`, `TypeAction`,
`SetCheckedAction`, `TextQuery`, ...) that performs or reads itself; a capability method only
constructs one. A new kind of action is a new class, never a change to the runtime
(`docs/decisions/0004`, `0005`).

## 2. Generate and fill the registry

```bash
npm run locators                     # adds `<path>.<ROLE>=` lines for new elements, regenerates JSON
npm run locators -- --prune          # also removes keys whose element is gone
npm run locators -- --print LoginPage
npm run locators -- --check          # CI / pre-PR: fails on missing, empty, orphan, invalid or stale
```

Values infer their strategy from a prefix:

```properties
LoginForm.Buttons.LOGIN_BUTTON.TRIGGER=role=button name="Log in"
LoginForm.Credentials.PASSWORD_FIELD.INPUT=label="Password"
Results.ROW_TITLES.LIST=testid=row-title
Results.OPEN_ROW.TRIGGER=role=row name=/{0}/ >> role=link
Legacy.THING.TEXT=//div[@id='legacy']
```

`role=`, `label=`, `placeholder=`, `text=`, `testid=`, XPath (`//`, `xpath=`) and CSS (the
default, `css=`). `" >> "` scopes each step inside the previous one. In text, `"quoted"` is
exact, `/regex/i` is a regex, and bare text is a case-insensitive substring.

An unknown `word=` prefix (`testId=`, `lable=`) is an error, not CSS, so `--check` catches the
typo (`docs/decisions/0007`).

A comment directly above a key survives `npm run locators`; use it for why a locator is scoped
or which ticket asks for a test id (`docs/decisions/0011`):

```properties
# Two Save buttons exist; this is the footer one. Test id requested in APP-512.
Form.Buttons.SAVE.TRIGGER=role=contentinfo >> role=button name="Save"
```

## 3. Generate values from the live page (discovery)

`core/locators/discover.ts` reads a region's ARIA snapshot and writes registry values it has
verified on the live page, so locators are produced, not hand-typed.

```bash
# a screen a URL reaches (path against BASE_URL, or an absolute URL)
npm run locators:discover -- --url /login --fill LoginPage
npm run locators:discover -- --url /settings --persona admin --region "role=main" --scaffold SettingsPage --dir admin
```

```ts
// a screen behind clicks: call it at that state in a spec, run the one test, then remove the call
await discoverLocators(page, { fill: LoginPage });                       // after triggering the error banner
await discoverLocators(page, { region: 'role=dialog', scaffold: { name: 'EditUserDialog', dir: 'users' } });
```

- **fill** an existing page's EMPTY keys. Each element is matched by role compatibility (its
  capability) and name words (plus role words: ERROR_BANNER matches an `alert`, PAGE_TITLE a
  `heading`). A value is written only if the best match is unique on the page and unambiguous.
  Set values are never touched.
- **scaffold** a new page: every named control, heading, alert or status becomes an element,
  grouped by its nearest form, dialog, navigation or landmark; repeated identical controls
  become one list. Review the generated file: rename, regroup, delete what no test needs, then
  `npm run locators -- --prune`.
- Locator preference: `role=X name="Y"` if unique, else scoped by the nearest named container,
  else a nameless role that is unique (`role=alert`). Anything else is reported, not guessed.
- The report (logged, attached to the test, or `.locator-discovery/` from the CLI) lists every
  key as filled, created, already set, ambiguous, no match or skipped, plus the snapshot it read,
  with password values and secret env values masked (`docs/decisions/0009`).

What it will not do, by design: invent a `{0}` template, fill lists or dropdown options (no
stable name to match), or pick between equal candidates. It also can't tell that an accessible
name is state-dependent ("Cart, empty" becomes "Cart, 1 item"); an ambiguous result there is
correct, and a reviewer should prefer a test id.

## 4. Use it in a spec

```ts
import { test, expect } from '../../fixtures/pageFixtures';
import { flow, navigateTo } from '../../core/actions';

const signIn = (u: string, p: string) =>
  flow(navigateTo('/login'), USERNAME_FIELD.type(u), PASSWORD_FIELD.type(p), LOGIN_BUTTON.click());

test('...', async ({ app }) => {
  await app.run(...signIn(user, password));          // actions: values until run
  expect(await app.read(Header.TITLE.getText())).toBe('Home');
  await expect(app.locate(Results.ROW_TITLES)).toHaveCount(3);   // retrying assertions
  await app.run(Results.OPEN_ROW.with('A-17').click());
});
```

Every step goes through `app.run` or `app.read` (navigation too: `app.navigate(url)` runs a
`NavigateAction`). Each step is logged at debug; a failure is logged at error naming the step
(`step 2/4: type Password Field (7 chars)`) and rethrown unchanged. `app.locate` is the one
escape hatch, for Playwright's retrying `expect` (`docs/decisions/0006`).

Working example: `tests/examples/saucedemo-elements.spec.ts` (run `npm run test:examples`).
Unit tests (actions, queries, registry, grammar, architecture rules): `npm run test:unit`.

## 5. Screen manuals

`new ScreenManual(app).capture(LoginPage, { screen: 'login', title: 'Sign in' })` numbers every
element of the page that is on screen, screenshots it with the badges and writes
`docs/nav-map/screens/login.png` plus a legend `login.md` (number, element, type, what it
does). Put such calls in specs tagged `@manual`; `npm run manuals` runs only those. Example:
`tests/examples/saucedemo-manual.spec.ts`.

## How it differs from void (Java)

| void | here |
|---|---|
| nested interfaces of enums implementing capability interfaces | `definePage()` tree of capability factories; same compile-time guarantees, checked by `tsc` |
| `ElementRole` enum | `ElementRole` const (TRIGGER, INPUT, TEXT, LIST, OPTION so far) |
| `.properties` + `locators.json`, `JsonMigratorCli --sync/--prune/--print` | same files, `npm run locators` with the same modes plus `--check` |
| XPATH / CSS / ID / NAME strategies | role, label, placeholder, text, testid, XPath, CSS, with `>>` scoping |
| `Flow.of(...)`, `app.run`, `app.reader().query` | `flow(...)`, `app.run`, `app.read` |
| concrete action classes (ADR-014), capabilities describe (ADR-013) | same: one class per action and query in `core/actions/` |
| facade never exposes resolution (ADR-011) | **departure:** `app.locate` exists, because Playwright's retrying `expect` needs a Locator (decision 0006) |
| session operations through the pipeline (ADR-022) | same: navigation is a `NavigateAction` run by `app.run` |
| `UIEngine` with its own waits and retries | none: Playwright auto-waits; no engine abstraction until a second engine exists (decision 0002) |
| profiles (SAFE, RELIABLE, ...) and hooks per action | none yet: Playwright's actionability checks cover SAFE; app-specific hooks get added at the action or runner level when an app needs one (decision 0005) |
| `%s` placeholders, `.with()` checked at runtime | `{0}` placeholders, argument types checked by the compiler, counts checked at runtime |
| keys `Page.Enum.CONSTANT.ROLE` | keys omit the page (the folder names it): `Group.CONSTANT.ROLE`; the JSON nests under the page |
| no custom exceptions | `VoidError` subclasses (decision 0008) |

**Same word, different meaning** (watch when moving between the two codebases):

| Name | void | here |
|---|---|---|
| Checkable | extends Clickable, role TRIGGER | own capability, role INPUT |
| Selectable | custom dropdown: TRIGGER + LIST | native `<select>`, role INPUT; the custom one is `dropdown()` (TRIGGER + OPTION) |
| Hover | `Hoverable`, a ReadOnly subtype with TOOLTIP_CONTENT | `hover()` on `clickable()`; no tooltip role yet |
| Profile | per-action hook profile | run profile (`QA_PROFILE`); per-action settings would be called a policy |

## Not built yet

Tables (row, column, cell roles), searchable and multi-select dropdowns, uploads, frames as a
scope, and the skill's workflow rewritten around elements instead of page objects (which of
the two is canonical is an open team decision, decision 0006). Locator families (void's
`LocatorFamily`: sibling elements sharing one key, the argument derived from the element
name). For discovery: proposing a parameterized element when siblings share a phrase with a
varying part ("View details for <product>" -> `[name="View details for {0}"]`), and reading
test ids and anchors (`data-testid`, `data-test`, `id`, `name`, rejecting generated ids, as
void's region-snapshot plan does) as alternatives when an accessible name looks
state-dependent.
