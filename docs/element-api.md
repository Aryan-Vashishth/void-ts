# Element API

Pages are typed vocabularies of elements, locators live outside code in a registry, and a CLI
keeps the two in step. Built on Playwright; every action runs through the logged
`PlaywrightHelper`. Working example: `apps/saucedemo/`.

```
apps/<app>/pages/elements/<area>/<Page>.ts            what is on the page and what it can do (code)
apps/<app>/pages/locators/<Page>/locators.properties  where each element is (edited)
apps/<app>/pages/locators/<Page>/locators.json        generated from the .properties; read at runtime
```

All commands below run from the repository root with `-w apps/<app>`.

## 1. Declare a page

```ts
import { clickable, listable, readOnly, typeable } from '@void-ts/web-automation/core/elements/capabilities';
import { definePage } from '@void-ts/web-automation/core/elements/definePage';

export const LoginPage = definePage('LoginPage', {
  LoginForm: {
    Credentials: {
      USERNAME_FIELD: typeable().describedAs('The account name to sign in with'),
      PASSWORD_FIELD: typeable().describedAs("The account's password; shown masked"),
    },
    Buttons: { LOGIN_BUTTON: clickable().describedAs('Signs in with the entered username and password') },
  },
  Results: {
    ROW_TITLES: listable().describedAs('Result titles, in list order'),
    OPEN_ROW: clickable<[id: string]>().describedAs('Opens that result'), // parameterized: its locator uses {0}
  },
});
```

- Groups are PascalCase, elements UPPER_SNAKE (enforced). The path is the registry key, so a
  rename shows up as a missing key plus an orphan.
- Every element MUST have `describedAs('<what it does for the user>')`: screen manuals print
  it, and a missing one renders as **MISSING**.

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
`frameworks/web-automation/tests/types/element-api.typecheck.ts` pins these rules; `npm run typecheck`
checks them.

Each action and query is a class in `frameworks/web-automation/core/actions/` (`ClickAction`,
`TypeAction`, `SetCheckedAction`, `TextQuery`, ...) that performs or reads itself. A capability
method only constructs one (decisions 0004, 0005).

## 2. Generate and fill the registry

```bash
npm run locators -w apps/<app>                       # adds `<path>.<ROLE>=` lines for new elements, regenerates JSON
npm run locators -w apps/<app> -- --prune            # also removes keys whose element is gone
npm run locators -w apps/<app> -- --print LoginPage  # shows the resolved JSON, writes nothing
npm run locators -w apps/<app> -- --check            # fails on missing, empty, orphan, invalid or stale
npm run locators:check                               # --check for every app (CI)
```

Values name their strategy with a prefix:

```properties
LoginForm.Buttons.LOGIN_BUTTON.TRIGGER=role=button name="Log in"
LoginForm.Credentials.PASSWORD_FIELD.INPUT=label="Password"
Results.ROW_TITLES.LIST=testid=row-title
Results.OPEN_ROW.TRIGGER=role=row name=/{0}/ >> role=link
Legacy.THING.TEXT=//div[@id='legacy']
```

- Strategies: `role=`, `label=`, `placeholder=`, `text=`, `testid=`, XPath (`//`, `xpath=`),
  CSS (`css=`, and any value no other strategy claims). Syntax:
  `frameworks/web-automation/core/locators/strategy.ts`.
- `" >> "` scopes each step inside the previous one. In text, `"quoted"` is exact, `/regex/i` is
  a regex, bare text is a case-insensitive substring.
- An unknown `word=` prefix (`testId=`, `lable=`) throws `LocatorSyntaxError`, so `--check`
  catches the typo (0007).
- A comment directly above a key survives sync (0011). Use it for why a locator is scoped or
  which ticket asks for a test id.
- NEVER edit `locators.json`.

## 3. Fill values from the live page (discovery)

`frameworks/web-automation/core/locators/discover.ts` reads a region's ARIA snapshot and writes only
values it verified unique on the live page. NEVER hand-write a value discovery can produce.

| Situation | Command |
|---|---|
| Fill empty keys of an existing page, screen reachable by URL | `npm run locators:discover -w apps/<app> -- --url <path> --fill <Page>` |
| Create a new page from a screen reachable by URL | `npm run locators:discover -w apps/<app> -- --url <path> --scaffold <Page> --dir <area>` |
| Screen behind clicks | In a spec, at that state: `await discoverLocators(page, { fill: <Page> })` or `{ scaffold: { name: '<Page>', dir: '<area>' } }`; run that one test; remove the call |

CLI options: `--persona <persona>` (open with that saved session), `--region "<locator>"` (read
only that part), `--headed`, `--force` (let `--scaffold` overwrite). `discoverLocators` is
imported from `@void-ts/web-automation/core/locators/discover`.

- **fill** writes a value only when the best match is unique and unambiguous. Set values are
  never touched.
- **scaffold** writes `pages/elements/<area>/<Page>.ts` and a filled registry: every named
  control, heading, alert or status, grouped by its nearest form, dialog, navigation or
  landmark. Then rename, regroup, delete what no test needs, add `describedAs()`, and run
  `npm run locators -w apps/<app> -- --prune`.
- The report (logged; attached to the test, or under `apps/<app>/.locator-discovery/` from the
  CLI) lists every key as `filled`, `created`, `already set`, `ambiguous`, `no match` or
  `skipped`. Password values and secret env values are masked (0009).
- Discovery never invents a `{0}` template, never fills lists or dropdown options, and never
  picks between equal candidates. Those keys need a value from you. A state-dependent name
  ("Cart, empty") is correctly `ambiguous`: ask the dev team for a test id.

## 4. Use it in a spec

```ts
import { flow, navigateTo } from '@void-ts/web-automation/core/actions';
import { test, expect } from '../../fixtures/ui';
import { LoginPage } from '../../pages/elements/auth/LoginPage';

const { LoginForm, Results } = LoginPage;

test('...', async ({ app }) => {
  await app.run(navigateTo('/login'), LoginForm.Credentials.USERNAME_FIELD.type(user));   // actions are values until run
  expect(await app.read(Results.ROW_TITLES.count())).toBeGreaterThan(0);                 // one-shot read
  await expect(app.locate(Results.ROW_TITLES)).toHaveCount(3);                            // retrying assertion
  await app.run(Results.OPEN_ROW.with('A-17').click());
});
```

- Every step goes through `app.run` or `app.read`; `app.navigate(url)` runs a `NavigateAction`.
  Each step logs at debug; a failure logs at error naming the step and is rethrown unchanged.
- `app.locate` is the one escape hatch, for Playwright's retrying `expect` (0006).
- A sequence used by more than one spec is a static method returning `flow(...)` on a class in
  `apps/<app>/helpers/` (example: `apps/saucedemo/helpers/ShopFlows.ts`).

## 5. Screen manuals

In a manuals-layer spec (`apps/<app>/tests/manuals/`), bring the screen to the state worth
documenting, then:

```ts
import { ScreenManual } from '@void-ts/web-automation/utils/manual/ScreenManual';

await new ScreenManual(app).capture(LoginPage, { screen: 'sign-in', title: 'Sign in' });
```

`npm run manuals -w apps/<app>` writes `apps/<app>/docs/nav-map/screens/sign-in/page.md` and
`images/sign-in.png`. Each on-screen element gets a `#id` callout (`#login-button`); page.md
lists `#id`, element, type and description, then the elements not on the screen and why
(0019). Example: `apps/saucedemo/tests/manuals/screens.spec.ts`.

## How it differs from void (Java)

| void | here |
|---|---|
| nested interfaces of enums implementing capability interfaces | `definePage()` tree of capability factories, checked by `tsc` |
| `ElementRole` enum | `ElementRole` const (TRIGGER, INPUT, TEXT, LIST, OPTION) |
| `JsonMigratorCli --sync/--prune/--print` | `npm run locators` with the same modes plus `--check` |
| XPATH / CSS / ID / NAME strategies | role, label, placeholder, text, testid, XPath, CSS, with `>>` scoping |
| `Flow.of(...)`, `app.run`, `app.reader().query` | `flow(...)`, `app.run`, `app.read` |
| facade never exposes resolution (ADR-011) | departure: `app.locate` exists for retrying `expect` (0006) |
| `UIEngine` with its own waits and retries | Playwright directly; no engine abstraction (0002) |
| profiles and hooks per action | none; Playwright's actionability checks (0005) |
| `%s` placeholders | `{0}` placeholders, argument types checked by the compiler |
| keys `Page.Enum.CONSTANT.ROLE` | keys omit the page (the folder names it): `Group.CONSTANT.ROLE` |
| no custom exceptions | `VoidError` subclasses (0008) |

Same word, different meaning:

| Name | void | here |
|---|---|---|
| Checkable | extends Clickable, role TRIGGER | own capability, role INPUT |
| Selectable | custom dropdown: TRIGGER + LIST | native `<select>`, role INPUT; the custom one is `dropdown()` |
| Hover | `Hoverable`, a ReadOnly subtype | `hover()` on `clickable()` |
| Profile | per-action hook profile | run profile (`QA_PROFILE`); per-action settings would be a policy |

## Not built yet

Tables (row, column, cell roles), searchable and multi-select dropdowns, uploads, frames as a
scope, locator families (void's `LocatorFamily`). Discovery does not yet propose parameterized
elements or read test ids as alternatives to state-dependent names.
