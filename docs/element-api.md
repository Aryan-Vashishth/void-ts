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

## 3. Use it in a spec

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

Working example: `tests/examples/saucedemo-elements.spec.ts` (run `npx playwright test --project=examples`).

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
scope, an aria-snapshot-to-registry generator for the LLM, and the skill's workflow rewritten
around elements instead of page objects.
