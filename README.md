# VOID-ts

Playwright + TypeScript test automation, driven by Claude Code.
The TypeScript descendant of [VOID](https://github.com/Aryan-Vashishth/void).

[![Version](https://img.shields.io/badge/VOID--ts-v0.1.0-5f2d9c)](CHANGELOG.md)
[![CI](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml/badge.svg?branch=main)](https://github.com/Aryan-Vashishth/void-ts/actions/workflows/e2e.yml?query=branch%3Amain)
![Node](https://img.shields.io/badge/Node-20+-339933?logo=nodedotjs)
![Playwright](https://img.shields.io/badge/Playwright-1.65-2EAD33?logo=playwright)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

Use it two ways: tell Claude what to test and it does the work, or write and run the tests
yourself. Both use the same framework and the same files.

## Setup

Needs Node 20+.

```bash
git clone https://github.com/Aryan-Vashishth/void-ts.git
cd void-ts
npm ci
npx playwright install chromium
cp apps/saucedemo/env/env.dev.example apps/saucedemo/env/.env.dev
```

`apps/saucedemo/` is the example application: [SauceDemo](apps/saucedemo/README.md), a public
demo shop.

---

## LLM-driven (Claude Code)

Open the folder in Claude Code and say what to test:

| You want | Say |
|---|---|
| Test a ticket | `Test PROJ-123` |
| Just the test plan | `What's the test plan for PROJ-123?` |
| Re-test after a fix | `Dev pushed the fix for PROJ-123. Run it again.` |
| Test a new application | `Test this application: https://orders.example.com` |

For a ticket, Claude proposes a test plan for you to confirm, writes and runs the tests, and
hands back what is covered and what still needs a human. For a new application it sets up the
app's folder, maps its screens, documents them and writes the first tests.

- Claude never asks for passwords; you put credentials in the app's env file.
- Reading tickets needs the Atlassian (Jira) connector.
- How Claude works here: [`CLAUDE.md`](CLAUDE.md) and the
  [`qa-playwright` skill](.claude/skills/qa-playwright/SKILL.md).

---

## Manual automation

### Run tests

Run from the repository root; replace `<app>` with a folder under `apps/` (try `saucedemo`).

| Command | What it does |
|---|---|
| `npm run test:fast -w apps/<app>` | Run the app's tests |
| `npm run test:watch -w apps/<app>` | Run them in Playwright's UI |
| `npm run report -w apps/<app>` | Open the last report |
| `npm run check` | Check before opening a pull request |

Each test's own run command, verified to pass: `apps/<app>/docs/run-commands.md`
([SauceDemo's](apps/saucedemo/docs/run-commands.md)).

### Add an application

```bash
npm run new-app -- orders
```

That creates `apps/orders/` from [`templates/app/`](templates/app/README.md). Its README lists
what to fill in first.

### Write a test

```ts
test('a standard user signs in', async ({ app }) => {
  await app.run(...ShopFlows.signInAsStandardUser());
  await expect(app.locate(Header.Labels.PAGE_TITLE)).toHaveText('Products');
});
```

No selectors in tests: elements are declared once per page, their locators live in a separate
registry, and every step is logged. How to declare pages, use actions and generate locators:
[`docs/element-api.md`](docs/element-api.md).

---

## Where things are

```text
apps/<app>/                 one folder per application under test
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
