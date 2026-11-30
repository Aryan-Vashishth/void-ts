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

| Capability | Roles (registry keys) | Actions / queries |
|---|---|---|
| `clickable()` | TRIGGER | `click()`, `hover()` |
| `typeable()` | INPUT | `type()`, `append()`, `clear()`, `press(key)`, `value()` |
| `readOnly()` | TEXT | `getText()` |
| `checkable()` | INPUT | `check()`, `uncheck()`, `isChecked()` |
| `selectable()` | INPUT | `select(label)` (native `<select>`) |
| `dropdown()` | TRIGGER, OPTION | `select(option)` (opens, then picks by exact text) |
| `listable()` | LIST | `allTexts()`, `count()` |
| every element | | `isVisible()`, `attribute(name)` |

The compiler enforces the capability: `ERROR_BANNER.click()` on a read-only element, `.type()`
on a button, or `OPEN_ROW.click()` before `.with(id)` do not compile.
`tests/types/element-api.typecheck.ts` pins these rules and `npm run typecheck` checks it.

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
  key as filled, created, already set, ambiguous, no match or skipped, plus the snapshot it read.

What it will not do, by design: invent a `{0}` template, fill lists or dropdown options (no
stable name to match), or pick between equal candidates. It also can't tell that an accessible
name is state-dependent ("Cart, empty" becomes "Cart, 1 item"); an ambiguous result there is
correct, and a reviewer should prefer a test id.

## 4. Use it in a spec

```ts
import { test, expect } from '../../fixtures/pageFixtures';
import { flow } from '../../core/elements/actions';

const signIn = (u: string, p: string) =>
  flow(USERNAME_FIELD.type(u), PASSWORD_FIELD.type(p), LOGIN_BUTTON.click());

test('...', async ({ app }) => {
  await app.run(...signIn(user, password));          // actions: data until run
  expect(await app.read(Header.TITLE.getText())).toBe('Home');
  await expect(app.locate(Results.ROW_TITLES)).toHaveCount(3);   // retrying assertions
  await app.run(Results.OPEN_ROW.with('A-17').click());
});
```

Working example: `tests/examples/saucedemo-elements.spec.ts` (run `npm run test:examples`).
Unit tests for the parser and grammar: `npm run test:unit`.

## How it differs from void (Java)

| void | here |
|---|---|
| nested interfaces of enums implementing capability interfaces | `definePage()` tree of capability factories; same compile-time guarantees, checked by `tsc` |
| `ElementRole` enum | `ElementRole` const (TRIGGER, INPUT, TEXT, LIST, OPTION so far) |
| `.properties` + `locators.json`, `JsonMigratorCli --sync/--prune/--print` | same files, `npm run locators` with the same modes plus `--check` |
| XPATH / CSS / ID / NAME strategies | role, label, placeholder, text, testid, XPath, CSS, with `>>` scoping |
| `Flow.of(...)`, `app.run`, `app.reader().query` | `flow(...)`, `app.run`, `app.read`; plus `app.locate` for Playwright's retrying `expect` |
| `UIEngine` with its own waits and retries | none: Playwright auto-waits; no engine abstraction until a second engine exists |

## Not built yet

Tables (row, column, cell roles), searchable and multi-select dropdowns, uploads, frames as a
scope, and the skill's workflow rewritten around elements instead of page objects. For
discovery: proposing a parameterized element when siblings share a phrase with a varying part
("View details for <product>" -> `[name="View details for {0}"]`), and reading test ids
(`data-testid`, `data-test`) as alternatives when an accessible name looks state-dependent.
