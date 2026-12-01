# VOID-ts

Playwright + TypeScript test automation, driven by an AI agent (Claude Code or ChatGPT Codex).
The TypeScript descendant of [VOID](https://github.com/Aryan-Vashishth/void).

[![Version](https://img.shields.io/badge/VOID--ts-v0.1.0-5f2d9c)](CHANGELOG.md)
[![CI](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml/badge.svg?branch=main)](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml?query=branch%3Amain)
[![SauceDemo](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/saucedemo.yml/badge.svg?branch=main)](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/saucedemo.yml?query=branch%3Amain)
![Node](https://img.shields.io/badge/Node-20+-339933?logo=nodedotjs)
![Playwright](https://img.shields.io/badge/Playwright-1.65-2EAD33?logo=playwright)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

Use it two ways: tell an AI agent what to test and it does the work (recommended), or write and
run the tests yourself. Both use the same framework and the same files.

In commands and paths, `<application-name>` is a folder under `apps/`. The example application is
[`saucedemo`](apps/saucedemo/README.md), a public demo shop.

## Setup

Needs Node 20+.

```bash
git clone https://github.com/Aryan-Vashishth/void-ts.git
cd void-ts
npm ci
npx playwright install chromium
cp apps/<application-name>/env/env.dev.example apps/<application-name>/env/.env.dev   #--- E.g.:- apps/saucedemo ---
```

---

## LLM-driven (recommended)

Works with Claude Code or ChatGPT Codex. Open the folder in either and say what to test:

| You want | Say |
|---|---|
| Test a ticket | `Test PROJ-123` |
| Just the test plan | `What's the test plan for PROJ-123?` |
| Re-test after a fix | `Dev pushed the fix for PROJ-123. Run it again.` |
| Test a new application | `Test this application: https://orders.example.com` |

For a ticket, the agent proposes a test plan for you to confirm, writes and runs the tests, and
hands back what is covered and what still needs a human. For a new application it sets up the
app's folder, maps its screens, documents them and writes the first tests.

**Watch the nav map grow.** Every time the agent finds its way to a screen, it writes the path
down in the app's nav map, `apps/<application-name>/docs/nav-map/` (#--- E.g.:-
[`apps/saucedemo/docs/nav-map.md`](apps/saucedemo/docs/nav-map.md) ---), with an annotated
screenshot of each screen. The next ticket reuses those paths instead of exploring again, so
each session starts with what every earlier session learned. Paths start `unverified` and turn
`verified` once a passing test uses them.

- The agent never asks for passwords; you put credentials in the app's env file.
- Reading tickets needs a Jira (Atlassian) connector or MCP server in your agent.
- Its rules: [`CLAUDE.md`](CLAUDE.md) (Claude Code) and [`AGENTS.md`](AGENTS.md) (**LLMs must
  read**: Codex and every other agent; same rules), and the
  [`qa-playwright` skill](.claude/skills/qa-playwright/SKILL.md).

---

## Manual automation

You write the page, the framework writes the locator template, you fill it, then you write
flows and tests. Run every command from the repository root. The examples are how SauceDemo's
cart page and test were built; every file they show exists in `apps/saucedemo/`. For a new
application run `npm run new-app -- <application-name>` first.

### 1. Declare a page

One file per screen: `apps/<application-name>/pages/elements/<area>/<PageName>.ts`. List what
is on the screen and what each element can do; no locators here.

```ts
// apps/<application-name>/pages/elements/<area>/<PageName>.ts   #--- E.g.:- apps/saucedemo/pages/elements/shop/CartPage.ts ---
import { clickable, listable, readOnly } from '@void-ts/web-automation/core/elements/capabilities';
import { definePage } from '@void-ts/web-automation/core/elements/definePage';

export const CartPage = definePage('CartPage', {
  Header: { Labels: { TITLE: readOnly() } },
  Items: { ITEM_NAMES: listable() },
  Buttons: { CHECKOUT: clickable() },
});
```

Capabilities: `clickable`, `typeable`, `readOnly`, `checkable`, `selectable`, `dropdown`,
`listable`.

### 2. Generate the locator template

```bash
npm run locators -w apps/<application-name>   #--- E.g.:- apps/saucedemo ---
```

It creates `apps/<application-name>/pages/locators/<PageName>/locators.properties` with one
empty line per element:

```properties
# --- Header.Labels ---
Header.Labels.TITLE.TEXT=

# --- Items ---
Items.ITEM_NAMES.LIST=

# --- Buttons ---
Buttons.CHECKOUT.TRIGGER=
```

### 3. Fill the template

Use one of two methods.

#### Method A: type the values yourself

Type each value after `=`:

```properties
Header.Labels.TITLE.TEXT=[data-test="title"]
Items.ITEM_NAMES.LIST=[data-test="inventory-item-name"]
Buttons.CHECKOUT.TRIGGER=role=button name="Checkout"
```

Value syntax: `role=`, `label=`, `placeholder=`, `text=`, `testid=`, XPath, CSS; ` >> ` scopes
one step inside another.

<h3 align="center">OR</h3>

#### Method B: let the framework fill them from the live page

It writes only values it verified unique on the page. This works for a screen a URL opens
directly; [`docs/element-api.md`](docs/element-api.md) shows how for a screen behind sign-in,
like this cart:

```bash
npm run locators:discover -w apps/<application-name> -- --url <path> --fill <PageName>   #--- E.g.:- apps/saucedemo -- --url / --fill SauceLoginPage ---
```

#### Then, after either method

Generate `locators.json` and check nothing is missing:

```bash
npm run locators -w apps/<application-name>              #--- E.g.:- apps/saucedemo ---
npm run locators -w apps/<application-name> -- --check   #--- E.g.:- apps/saucedemo ---
```

### 4. Create flows

A flow is a reusable list of steps, kept in `apps/<application-name>/helpers/`:

```ts
// apps/<application-name>/helpers/<Area>Flows.ts   #--- E.g.:- apps/saucedemo/helpers/ShopFlows.ts ---
export class ShopFlows {
  static signIn(username: string, password: string): Action[] {
    return flow(
      LoginForm.Credentials.USERNAME_FIELD.type(username),
      LoginForm.Credentials.PASSWORD_FIELD.type(password),
      LoginForm.Buttons.LOGIN_BUTTON.click()
    );
  }
}
```

### 5. Write and run the test

```ts
// apps/<application-name>/tests/ui/<area>.spec.ts   #--- E.g.:- apps/saucedemo/tests/ui/cart.spec.ts ---
test('the cart lists the added product', async ({ app }) => {
  await app.run(...ShopFlows.signInAsStandardUser());
  await app.run(Inventory.ADD_TO_CART.with('sauce-labs-backpack').click(), Header.Buttons.CART_LINK.click());
  expect(await app.read(CartPage.Items.ITEM_NAMES.allTexts())).toEqual(['Sauce Labs Backpack']);
});
```

```bash
npm run test:fast -w apps/<application-name>                     #--- E.g.:- apps/saucedemo ---
npm run commands -w apps/<application-name> -- tests/ui/<spec>   #--- E.g.:- apps/saucedemo -- tests/ui/cart.spec.ts ---
```

The second command records the verified one-line command for each test in
`apps/<application-name>/docs/run-commands.md`
([SauceDemo's](apps/saucedemo/docs/run-commands.md)).

| Also useful | What it does |
|---|---|
| `npm run test:watch -w apps/<application-name>` | Run tests in Playwright's UI |
| `npm run report -w apps/<application-name>` | Open the last report |
| `npm run check` | Check before opening a pull request |

The full element API: [`docs/element-api.md`](docs/element-api.md).

---

## Where things are

```text
apps/<application-name>/    one folder per application under test   #--- E.g.:- apps/saucedemo/ ---
frameworks/web-automation/  the shared framework
templates/app/              what `npm run new-app` copies
docs/                       design decisions and guides
```

## Learn more

- [`ARCHITECTURE.md`](ARCHITECTURE.md): how it all fits together
- [`docs/element-api.md`](docs/element-api.md): pages, actions, locators
- [`docs/decisions/`](docs/decisions/README.md): why it is built this way
- [`CHANGELOG.md`](CHANGELOG.md): what changed

## License

[MIT](LICENSE) © 2025-2026 Aryan Vashishth
