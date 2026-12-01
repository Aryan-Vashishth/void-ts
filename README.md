# void-ts

A web automation platform for Playwright and TypeScript, driven by Claude Code.
The TypeScript descendant of [VOID](https://github.com/Aryan-Vashishth/void).

**Element → Action → flow() → app.run() → PlaywrightHelper → Playwright**

void-ts separates describing a screen from acting on it.
Pages are typed element trees. Elements emit actions. Actions compose flows. Flows run through
one runtime that resolves locators from an external registry and logs every step.

Test code describes intent.
The runtime handles execution.
Claude Code does the rest: reads the ticket, maps the screens, writes and runs the tests.

[![Version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FAryan-Vashishth%2Fvoid-ts%2Fmain%2Fpackage.json&query=%24.version&label=void-ts&prefix=v&color=5f2d9c)](CHANGELOG.md)
[![E2E](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml/badge.svg)](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml)
![Node](https://img.shields.io/badge/Node-20+-339933?logo=nodedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)
![Playwright](https://img.shields.io/badge/Playwright-1.65-2EAD33?logo=playwright)
![Claude Code](https://img.shields.io/badge/Claude%20Code-skill-D97757)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

---

## Quick Start: the SauceDemo app

[SauceDemo](apps/saucedemo/README.md) is the working example application: a public demo shop,
tested through the element API, with generated screen manuals and verified run commands.

Prerequisites: Node 20+.

```bash
git clone https://github.com/Aryan-Vashishth/void-ts.git
cd void-ts
npm ci
npx playwright install chromium

cp apps/saucedemo/env/env.dev.example apps/saucedemo/env/.env.dev
npm run test:fast -w apps/saucedemo
```

Every command that runs one SauceDemo test on its own, verified:
[`apps/saucedemo/docs/run-commands.md`](apps/saucedemo/docs/run-commands.md).

---

## Driving it with Claude Code

Open the repository in Claude Code and say what to test. The
[`qa-playwright`](.claude/skills/qa-playwright/SKILL.md) skill takes it from there.

| You want | Say |
|---|---|
| Test a ticket | `Test PROJ-123` |
| Just the plan | `What's the test plan for PROJ-123?` |
| API coverage only | `Test PROJ-123, API tests only` |
| Re-test after a fix | `Dev pushed the fix for PROJ-123. Run it again.` |
| Start on a new application | `Test this application: https://orders.example.com` |

For a ticket, Claude proposes a test plan for you to confirm, extends existing coverage, picks the
cheapest layer per acceptance criterion, resolves click paths from the app's nav map, writes and
runs the specs, records verified run commands, and hands back a coverage table. For a new
application it scaffolds the app's package, maps its screens, generates screen manuals and writes
the first specs.

Claude never asks for passwords. Reading tickets needs the Atlassian (Jira) MCP connector.

---

## TL;DR

```ts
import { test, expect } from '../../fixtures/ui';
import { envData } from '../../fixtures/envData';
import { flow, navigateTo } from '@void-ts/web-automation/core/actions';
import { SauceLoginPage } from '../../pages/elements/shop/SauceLoginPage';
import { SauceProductsPage } from '../../pages/elements/shop/SauceProductsPage';

const { LoginForm } = SauceLoginPage;
const { Header } = SauceProductsPage;

test('a standard user signs in', async ({ app }) => {
  const { username: user, password } = envData.standardUser();
  await app.run(
    ...flow(
      navigateTo('/'),
      LoginForm.Credentials.USERNAME_FIELD.type(user),
      LoginForm.Credentials.PASSWORD_FIELD.type(password),
      LoginForm.Buttons.LOGIN_BUTTON.click()
    )
  );

  await expect(app.locate(Header.Labels.PAGE_TITLE)).toHaveText('Products');
});
```

The account comes from the app's env file through `fixtures/envData.ts`, never from code.

---

## Single Execution Path

void-ts enforces one execution path:

```text
Spec → app.run() / app.read() → Action / Query → PlaywrightHelper → Playwright
```

There is no alternative path for new code.
No `page.locator()` in specs.
No locator strings in code.
`app.locate()` exists for one reason only: Playwright's retrying `expect`.

Every step is logged at debug; a failure is logged at error naming the step, then rethrown
unchanged. That is what makes a failed run readable.

---

## Mental Model

| Layer | Responsibility | What it does | What it never does |
|---|---|---|---|
| `definePage()` element | description of a screen element | declare its capability, roles, parameters, `describedAs()` | execute anything |
| `Action` / `Query` | deferred intent | describe a step; perform or read itself when run | run on creation |
| `flow()` | composition | group actions into a reusable sequence | execute anything |
| `app` (`VoidApp`) | the runtime for one page | run actions, read queries, resolve locators, log steps | expose element operations |
| `PlaywrightHelper` | the gateway to the browser | click, fill, select, navigate; log each with its own category; mask secrets | act as test API |
| Locator registry | where elements are | map `<path>.<ROLE>` to a locator value | live in code |

Test code uses elements, actions, flows and `app`. Everything else is internal.

---

## What void-ts is / is not

### void-ts is
- typed element trees with capabilities the compiler enforces
- deferred execution through actions and flows, one class per action
- externalized, role-based locators, generated from the live page and verified unique
- one package per application, with isolated UI, API and manuals test layers
- an LLM workflow: ticket to plan to specs to verified commands to coverage record

### void-ts is not
- a Page Object Model framework (page objects exist only for the sign-in screen)
- an engine abstraction: Playwright is used directly and auto-waits
- a hooks or profiles system: Playwright's actionability checks cover what VOID's profiles did
- a place for `page.locator(...)`, CSS strings or fixed sleeps in specs

---

## Elements

A page is a typed tree. Each element comes from a capability factory and allows only that
capability's actions; `ERROR_BANNER.click()` on a read-only element does not compile.

From [`apps/saucedemo/pages/elements/shop/SauceLoginPage.ts`](apps/saucedemo/pages/elements/shop/SauceLoginPage.ts):

```ts
export const SauceLoginPage = definePage('SauceLoginPage', {
  LoginForm: {
    Credentials: {
      USERNAME_FIELD: typeable().describedAs('The account name to sign in with'),
      PASSWORD_FIELD: typeable().describedAs("The account's password; shown masked"),
    },
    Buttons: {
      LOGIN_BUTTON: clickable().describedAs('Signs in with the entered username and password'),
    },
  },
  ErrorMessage: {
    Labels: { ERROR_BANNER: readOnly().describedAs('Explains why the last sign-in attempt failed') },
    Buttons: { ERROR_DISMISS: clickable().describedAs('Closes the error banner') },
  },
});
```

- Groups are PascalCase, elements UPPER_SNAKE (enforced). The path is the registry key.
- Display text is the element name in words (`LOGIN_BUTTON` → "Login Button").
- `describedAs()` says what the element does; screen manuals print it.
- Parameterized elements take typed arguments: `clickable<[slug: string]>()`, then
  `.with('sauce-labs-backpack').click()`. Calling `.click()` before `.with()` does not compile.

Capabilities: `clickable`, `typeable`, `readOnly`, `checkable`, `selectable` (native select),
`dropdown` (trigger + option), `listable`.

---

## Actions and Queries

Elements do not execute. They emit an `Action` or a `Query`.

```ts
LoginForm.Buttons.LOGIN_BUTTON.click();              // Action
LoginForm.Credentials.USERNAME_FIELD.type('standard_user');
Inventory.SORT_ORDER.select('Name (Z to A)');
Inventory.ITEM_NAMES.allTexts();                      // Query<string[]>
```

- No browser work happens when an action is created.
- `app.run(...actions)` performs them in order; `app.read(query)` reads once and logs the value.
- Each action is its own class that performs itself. A new kind of action is a new class; the
  runtime never changes.

---

## Flows

A flow is a reusable sequence of actions, kept in the app's `helpers/`:

```ts
export class ShopFlows {
  static signIn(username: string, password: string): Action[] {
    return flow(
      LoginForm.Credentials.USERNAME_FIELD.type(username),
      LoginForm.Credentials.PASSWORD_FIELD.type(password),
      LoginForm.Buttons.LOGIN_BUTTON.click()
    );
  }
}

await app.run(...ShopFlows.signInAsStandardUser());
```

---

## Locators

Locators are externalized and role-based. Code never contains one.

Each page has a registry in the app, `pages/locators/<Page>/locators.properties` (edited) and
`locators.json` (generated, read at runtime):

```properties
LoginForm.Credentials.PASSWORD_FIELD.INPUT=role=textbox name="Password"
LoginForm.Buttons.LOGIN_BUTTON.TRIGGER=role=button name="Login"
```

Value syntax: `role=`, `label=`, `placeholder=`, `text=`, `testid=`, XPath, CSS, and ` >> ` to
scope one step inside another. An unknown prefix is an error, not CSS.

### Locator resolution pipeline

1. `LOGIN_BUTTON.click()` emits a `ClickAction`.
2. `app.run()` logs the step and calls `action.perform(app)`.
3. The action asks `app.locate(element)` for its `TRIGGER` role.
4. The registry reads `SauceLoginPage.LoginForm.Buttons.LOGIN_BUTTON.TRIGGER` from the app's
   `locators.json`.
5. The value is parsed into steps, and each step builds its own Playwright locator.
6. `PlaywrightHelper.click()` logs `Click: Login` and clicks.

### Generate locators, don't write them

```bash
npm run locators -w apps/<app>                                        # add keys for new elements
npm run locators:discover -w apps/<app> -- --url /login --fill LoginPage   # fill them from the live page
npm run locators -w apps/<app> -- --check                             # CI and pre-PR
```

Discovery reads the page's accessibility tree and writes only values it verified unique on the
live page.

---

## Applications and Test Layers

One repository tests many applications. Each is its own package with its own env files,
personas, pages, tests, nav map and run records:

```bash
npm run new-app -- orders            # creates apps/orders from templates/app
```

Inside an app, test layers are isolated:

| Layer | Folder | Runs with | Browser |
|---|---|---|---|
| ui | `tests/ui/` | `npm run test:ui -w apps/<app>` | yes |
| api | `tests/api/` | `npm run test:api -w apps/<app>` | never |
| manuals | `tests/manuals/` | `npm run manuals -w apps/<app>` | yes, opt-in |

Projects are `<layer>:<persona>` (`ui:admin`, `api:user`). An app never imports another app; an
API spec never touches the UI. Both are enforced by unit tests.

---

## Screen Manuals

Every element on a screen gets a callout: a red outline, a `#id` badge with a leader line, and
its name. `page.md` says what each `#id` does, taken from `describedAs()`.

<img src="apps/saucedemo/docs/nav-map/screens/sign-in/images/sign-in.png" alt="SauceDemo sign-in screen manual" width="640"/>

[`apps/saucedemo/docs/nav-map/screens/sign-in/page.md`](apps/saucedemo/docs/nav-map/screens/sign-in/page.md),
generated by `npm run manuals -w apps/saucedemo`.

---

## Project Structure

```text
void-ts/
├── frameworks/
│   └── web-automation/           # @void-ts/web-automation
│       ├── core/                 # elements, actions, locators, runtime, app context, errors
│       ├── config/               # defineAppConfig(), test layers
│       ├── fixtures/             # ui and api test bases, requireEnv
│       ├── auth/                 # shared login flow (LoginForm), OTP
│       ├── utils/                # waits, test data, screen manuals, run commands, scaffolding
│       ├── scripts/              # the `void` tools, run recorder, pre-PR check
│       ├── bin/                  # `void` CLI
│       └── tests/                # the framework's unit and type tests
├── apps/
│   └── saucedemo/                # the working example app
│       ├── pages/                # elements/<area>/, locators/<Page>/
│       ├── helpers/              # flows
│       ├── tests/                # ui/, manuals/
│       └── docs/                 # nav map, screen manuals, run commands, runs
├── templates/app/                # the skeleton every new app is copied from
├── docs/decisions/               # architecture decision records
└── .claude/skills/qa-playwright/ # the Claude Code workflow skill
```

Every package and framework folder has a README.md.

---

## Commands

| Command | What it does |
|---|---|
| `npm run test -w apps/<app>` | The app's tests, standard profile |
| `npm run test:fast -w apps/<app>` | Headless, traces only on failure |
| `npm run test:watch -w apps/<app>` | Playwright UI Mode |
| `npm run auth -w apps/<app>` | Sign every persona in, save sessions |
| `npm run manuals -w apps/<app>` | Generate screen manuals |
| `npm run commands -w apps/<app>` | Verify and record per-test run commands |
| `npm run new-app -- <name>` | Scaffold a new app |
| `npm run test:unit` | The framework's unit tests (offline) |
| `npm run check` | Pre-PR checks against `origin/main` |

The full list is in [`CLAUDE.md`](CLAUDE.md).

---

## Documentation

| Document | Description |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | How apps, layers, config, auth, logging and records fit together |
| [`CLAUDE.md`](CLAUDE.md) | Working rules for Claude Code in this repository |
| [`docs/element-api.md`](docs/element-api.md) | The element API in full |
| [`docs/decisions/`](docs/decisions/README.md) | Architecture decision records (0001 to 0021) |
| [`docs/coverage-records.md`](docs/coverage-records.md) | The per-ticket coverage record |
| [`docs/test-plans.md`](docs/test-plans.md) | Where confirmed test plans are kept |
| [`.claude/skills/qa-playwright/`](.claude/skills/qa-playwright/SKILL.md) | The workflow skill and its references |
| [`frameworks/web-automation/`](frameworks/web-automation/README.md) | The framework package |
| [`CHANGELOG.md`](CHANGELOG.md) | Version history |

---

## License

[MIT](LICENSE) © 2025-2026 Aryan Vashishth
