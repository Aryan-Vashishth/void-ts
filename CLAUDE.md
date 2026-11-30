# void-ts

Playwright end-to-end suite driven by Claude Code, run against a shared QA environment (`dev`
by default). Ticket-to-test work follows the `qa-playwright` skill
(`.claude/skills/qa-playwright/SKILL.md`). Deeper detail lives in `ARCHITECTURE.md`: open only
the section you need, not the whole file.

## Commands

- `npm test` (standard profile), `npm run test:fast`, `npm run test:headed`, `npm run test:watch`,
  `npm run test:api`, `npm run test:smoke`. `npm run auth` refreshes saved sessions,
  `npm run auth:adhoc` captures a one-off login by hand. `npm run codegen -- --load-storage=<persona>`.
- `TEST_ENV` picks where (default `dev`), `QA_PROFILE` picks how (`watch|standard|fast`).
  One-off overrides go in the shell (`npx cross-env QA_BROWSER=edge npm test`). Never commit a
  casual edit to `env/settings.env`; it is shared.
- `npm run check` before opening or updating a PR: compares the committed branch with
  `origin/main` and reports env keys, run records, nav-map flows and coverage records the
  way reviewers would. ERROR lines block; WARN lines need a reason in the PR. Read-only.
- `npm run report` serves the last HTML report; `npm run dashboard` builds the QA dashboard.
- `npm run test:unit` runs the framework's offline unit tests; `npm run test:examples` runs the
  element-API examples against a public demo site (opt-in, never part of `npm test`).
- `npm run locators` syncs the locator registry (`-- --check` in CI); `npm run locators:discover`
  generates registry values from a live page (see "Element API").

## Running tests while debugging

- Run one test at a time, for one persona:
  `npx playwright test <file> --project=<persona> --grep "<title>" --retries=0 --max-failures=1`.
  Every persona project collects every spec, so without `--project` each persona's setup login
  runs too (which can pause for OTP). Run the wider suite once, at the end.
- Never pass `--reporter`: it replaces the config's reporters and drops the HTML report and the
  `docs/runs/` record.
- On failure, read the error message first. `error-context.md` is a full-page snapshot; open it
  only if the error doesn't explain the failure, and search it rather than reading it whole.

## Inspecting the UI

To find locators for a region, call `saveAriaSnapshot(region, name)`
(`utils/helpers/ariaSnapshot.ts`) on just that grid or dialog, then read the `.yml` path it
logs. Pick the smallest region that answers the question: a data table can run to tens of
thousands of characters, so snapshot its header row or one row. Don't use screenshots or
full-page dumps. Password fields and secret env values are masked. After a failed run the file
has moved to `test-results-archive/<stamp>/`. Remove the call once the page object exists.

## Nav map

`docs/nav-map.md` is a short index; the flows live in one file per app area under
`docs/nav-map/`. Read the index, then open only the area you need, or grep `docs/nav-map/` for
`#### flow: <name>` (or a route or label) and read only that entry. Never read every sub-map.
`_environment.md`, `_auth.md` and `_api.md` cover environment-wide gotchas, login/OTP and
endpoints. `docs/nav-map/screens/` holds generated screen manuals (annotated screenshot plus
what each numbered element does; `npm run manuals`). Add or update a flow whenever you
discover one, so the next ticket doesn't explore it live again; a new area gets a file and an
index row. Format: `.claude/skills/qa-playwright/references/nav-map-template.md`.

## Conventions

- New or touched specs use the Page Object Model: page objects in `pages/appPages/` extending
  `pages/BasePage.ts`, wired through `fixtures/pageFixtures.ts`. No inline locators in specs.
  Feature assertions live in specs; a page object may `expect` only its own landmark after an
  action.
- Page objects act through `this.ui` (`core/runtime/PlaywrightHelper.ts`), never
  `locator.click()/fill()` or `page.goto()` directly. No fixed sleeps: wait on a condition.
- One spec file per feature area, not per ticket. Shared helpers are `*.ts`, never `*.spec.ts`.
  Each spec's header comment names the nav-map flow(s) it relies on.
- Log through `@void.01/advanced-logger`, never `console.log`. Test data (names, emails,
  phones, passwords) comes from `utils/generators/fakerUtils.ts`.
- `tests/auth.setup.ts` always logs in fresh and overwrites the saved session.
- Per-environment data (users, records, search terms) is read with `requireEnv` through
  `fixtures/envData.ts`, never hard-coded or given a fallback. A new key goes into every
  `env/env.*.example` file in the same change.
- A confirmed product bug is `test.fixme` with the ticket key in the reason; never weaken an
  assertion to get green.
- Before opening or updating a PR, and when reviewing one, go through step 10 of the
  `qa-playwright` skill.

## Engineering rules (framework code)

Full list: `.claude/skills/qa-playwright/references/engineering-rules.md`; layer map:
`references/framework-architecture.md` in the same folder; reasons: `docs/decisions/` (ADRs).

- Strict OOP: behaviour that varies by kind is a method on a class, never a `switch`/`if`
  chain on a kind or type string. A new action, query or locator strategy is a new class.
- `core/` imports nothing outside `core/`; the boundaries are tests in
  `tests/unit/architecture.spec.ts`. Never relax one to pass.
- Framework failures throw a `VoidError` subclass (`core/errors.ts`) naming the file, key and fix.
- Log at every level with the category that names the act; secrets masked before any level.
- Every framework change has unit tests (`npm run test:unit`, offline, no env file needed) and,
  when it shapes the code, an ADR plus updates to `ARCHITECTURE.md` and the skill.

## Element API (prototype, branch element-api)

A void-style alternative to page objects, described in `docs/element-api.md`. Pages are typed
element trees (`pages/elements/`), locators live in `pages/locators/<Page>/locators.properties`,
and tests run actions through the `app` fixture. Rules when using it:

- Never put a locator in code, and don't hand-write one that discovery can produce. Add the
  element to its page, run `npm run locators`, then run discovery to fill the new key:
  - screen a URL reaches: `npm run locators:discover -- --url <path> --fill <Page> [--persona <p>]`
  - screen behind clicks: call `discoverLocators(page, { fill: <Page> })` in a spec at that point,
    run that one test, read the report it logs, remove the call.
  - new screen: `--scaffold <Page> --dir <area>` (or `{ scaffold: ... }`) writes the page definition
    and registry; then rename, regroup, delete noise, and `npm run locators -- --prune`.
- Discovery fills only empty keys and only with locators it verified unique on the live page.
  Read its report: `ambiguous`, `no match` and `skipped` keys need a value from you (often a list,
  a `{0}` template, or a test id the app lacks). Never edit `locators.json`: it is generated.
- Hand-written values prefer `role=` / `label=` / `testid=` over CSS and XPath (syntax in
  `core/locators/strategy.ts`). Watch for state-dependent accessible names ("Cart, empty").
- Comments directly above a key in `locators.properties` survive `npm run locators`; use them
  to say why a locator is scoped or which ticket asks for a test id.
- `npm run locators -- --check`, `npm run typecheck` and `npm run test:unit` must pass before a
  PR (CI runs them).

## Run records

Every run writes `docs/runs/<stamp>.json`. Commit only the records a PR, coverage doc or nav-map
entry cites, on that branch. `docs/runs/.ignore` keeps these JSONs out of Grep/Glob; search
them on purpose with `rg --no-ignore <pattern> docs/runs`.

## Adapting to a new app

Edit these, in this order (details in `.claude/skills/qa-playwright/references/setup.md`):

1. `env/env.dev.example` and `env/env.staging.example`: `BASE_URL`, `LOGIN_PATH`, persona
   credential keys, `OTP_URL_PATTERN` if the app has an OTP gate. Copy to `env/.env.<env>`.
2. `scripts/personas.cjs`: the roles (ships with `user` and `admin`).
3. `pages/appPages/LoginPage.ts`: the login form's selectors; plus `LOGIN_PATH` and the OTP
   settings in the env file.
4. `utils/otp/otpFetcher.ts`: only if you want automatic OTP (`OTP_MODE=auto`; ships with a
   Mailsac provider using `MAILSAC_API_KEY` from `env/secrets.env`).
5. The "App-specific rules" section of `.claude/skills/qa-playwright/SKILL.md`.
6. `docs/nav-map/_environment.md` and `docs/nav-map/_auth.md`.
