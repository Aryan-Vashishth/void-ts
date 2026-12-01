# void-ts

Playwright end-to-end platform driven by Claude Code. npm workspaces: one framework package
(`frameworks/web-automation/`, `@void-ts/web-automation`) and one package per application under test
(`apps/<app>/`, `@apps/<app>`). Tests run against an already-deployed environment (`TEST_ENV`,
default `dev`). Ticket work and exploring a new app follow the `qa-playwright` skill
(`.claude/skills/qa-playwright/SKILL.md`). `ARCHITECTURE.md` has the detail: open only the
section you need. Decisions and their reasons: `docs/decisions/` (ADRs).

## Layout

| Path | What it is |
|---|---|
| `frameworks/web-automation/` | The framework: `core/`, `config/`, `auth/`, `fixtures/`, `pages/BasePage.ts`, `utils/`, `scripts/`, `bin/void.cjs`, `tests/unit/` |
| `apps/<app>/` | One app: `app.config.cjs`, `playwright.config.ts`, `env/`, `pages/`, `fixtures/`, `helpers/`, `tests/`, `docs/` |
| `templates/app/` | The skeleton `npm run new-app -- <name>` copies. Never run. |
| `apps/saucedemo/` | The working example app (element API, screen manuals, verified commands) |

## Commands

Run app commands from the repository root with `-w apps/<app>`. The same script runs inside
`apps/<app>/` without `-w`.

| Command | What it does |
|---|---|
| `npm run test -w apps/<app>` | Every layer except manuals, standard profile |
| `npm run test:fast -w apps/<app>` | Same, fast profile (traces on failure only) |
| `npm run test:headed -w apps/<app>` | Visible browser, slowed by `QA_SLOWMO` |
| `npm run test:watch -w apps/<app>` | Playwright UI Mode |
| `npm run test:ui -w apps/<app>` | UI layer only |
| `npm run test:api -w apps/<app>` | API layer only (apps created from the template) |
| `npm run test:smoke -w apps/<app>` | `@smoke`-tagged tests |
| `npm run manuals -w apps/<app>` | Manuals layer only: regenerates screen manuals |
| `npm run auth -w apps/<app>` | Logs every persona in fresh, saves sessions (apps with personas) |
| `npm run auth:adhoc -w apps/<app>` | Captures a one-off login by hand, session only |
| `npm run codegen -w apps/<app> [-- --load-storage=<persona>]` | Playwright codegen against the app's `BASE_URL` |
| `npm run locators -w apps/<app>` | Syncs the app's locator registry (`-- --check`, `-- --prune`, `-- --print <Page>`) |
| `npm run locators:discover -w apps/<app> -- ...` | Fills or scaffolds registry values from the live page |
| `npm run commands -w apps/<app> [-- <spec>]` | Runs and records verified per-test commands in `docs/run-commands.md` |
| `npm run dashboard -w apps/<app>` | Builds `apps/<app>/docs/dashboard/index.html` |
| `npm run report -w apps/<app>` | Serves the app's last HTML report |
| `npm run new-app -- <name>` | Creates `apps/<name>/` from `templates/app/` |
| `npm run typecheck` | `tsc --noEmit` over packages, apps and the template |
| `npm run test:unit` | Framework unit tests: offline, no app, no browser |
| `npm run locators:check` | `--check` on every app's locator registry |
| `npm run check` | Pre-PR check of the committed branch against `origin/main`, every app. ERROR blocks; WARN needs a reason in the PR. Read-only. |

`TEST_ENV` picks where (default `dev`; `prod` and `production` are refused), `QA_PROFILE` picks
how (`watch|standard|fast`). A one-off override goes in the shell:
`npx cross-env TEST_ENV=staging npm run test -w apps/<app>`. NEVER commit an edit to
`apps/<app>/env/settings.env`; it is shared.

## Running tests while debugging

- ALWAYS run tests through the app's npm scripts. NEVER run `npx playwright test` directly: on
  Windows it can load `@playwright/test` twice (drive-letter case), and `defineAppConfig` stops
  the run with the fix.
- One test, one project:
  `npm run test:fast -w apps/<app> -- <spec>:<line> --project=<project> --retries=0 --max-failures=1`.
  `<spec>` is app-relative (`tests/ui/shop.spec.ts`). `<project>` is `<layer>:<persona>`
  (`ui:user`, `api:admin`) or `<layer>` (`ui`) for an app with no personas. Manuals-layer
  tests use `npm run manuals` in place of `npm run test:fast`.
- Every persona project of a layer collects every spec of that layer. Without `--project`,
  each persona runs and each persona's `setup` login runs too (which can pause for OTP).
- Run the wider suite once, at the end.
- NEVER pass `--reporter`: it replaces the config's reporters and drops the HTML report and the
  run record.
- On failure, read the error message first. `error-context.md` is a full-page snapshot: open it
  only if the error does not explain the failure, and search it, never read it whole.

## Inspecting the UI

For a screen that is not yet an element page, use discovery (see "Element API"). To read one
region's roles and names, call `saveAriaSnapshot(region, name)`
(`@void-ts/web-automation/utils/helpers/ariaSnapshot`) on that grid or dialog only, then read the
`.yml` path it logs. Snapshot a header row or one row of a data table, never the whole table.
NEVER use screenshots or full-page dumps. Password fields and secret env values are masked.
After a failed run the file is under `apps/<app>/test-results-archive/<stamp>/`. Remove the
call before committing.

## Nav map

Each app has its own: `apps/<app>/docs/nav-map.md` (index) plus `apps/<app>/docs/nav-map/`
(`<area>.md`, `_environment.md`, `_auth.md`, `_api.md`, `screens/<screen>/page.md`). NEVER
read a whole sub-map: grep for `#### flow: <name>` (or a route or label), then read that entry
with offset/limit. Add or update a flow whenever you discover one. A sub-map stays under 400
lines. `docs/nav-map/README.md` describes the folder and is not a sub-map. A screen link is
`screens/<screen>/page.md`. Every relative link in an app's docs MUST resolve to an existing file
(`npm run test:unit` enforces it). Format: `.claude/skills/qa-playwright/references/nav-map-template.md`.

## Conventions

- App and layer isolation (enforced by `frameworks/web-automation/tests/unit/architecture.spec.ts`):
  - An app imports the framework only as `@void-ts/web-automation/...`, never by relative path, and
    never imports another app. The framework never imports an app.
  - API specs (`tests/api/`) NEVER import `pages/`, `fixtures/ui`, or the framework's UI side
    (`fixtures/ui`, `core/runtime`, `core/elements`, `pages`), and NEVER use the `page`, `app`
    or `context` fixtures. UI specs (`tests/ui/`) NEVER import `fixtures/api`.
- No inline locators in specs. A screen's locators live in its element page's registry
  (`pages/locators/<Page>/locators.properties`) or, for page objects, in the page object's
  constructor (`pages/appPages/`, extending `@void-ts/web-automation/pages/BasePage`).
- Page objects act through `this.ui` (`PlaywrightHelper`), never `locator.click()/fill()` or
  `page.goto()`. Element pages act through `app.run()` / `app.read()`. No fixed sleeps: wait on
  a condition.
- Feature assertions live in specs. A page object may `expect` only its own landmark after an
  action. Reusable flows live in `apps/<app>/helpers/`.
- One spec file per feature area, not per ticket. Shared helpers are `*.ts`, never `*.spec.ts`.
  Each spec's header comment names the nav-map flow(s) it relies on.
- Log through `@void.01/advanced-logger`, never `console.*`. Test data (names, emails, phones,
  passwords) comes from `@void-ts/web-automation/utils/generators/fakerUtils`.
- Per-environment data is read with `requireEnv` through the app's `fixtures/envData.ts`, never
  hard-coded and never with a fallback. A new key goes into every `apps/<app>/env/env.*.example`
  file in the same change.
- A confirmed product bug is `test.fixme` with the ticket key in the reason. NEVER weaken an
  assertion to get green.
- Every package, framework folder, `core/` folder, app and app `docs/nav-map/` has a
  `README.md` (what it is for, a table of its contents, its MUST/NEVER rules). A new one gets
  its README in the same change; adding, removing or renaming a file a README lists updates that
  README. `npm run test:unit` (`readmes.spec.ts`) fails a missing README or a broken link in one.
- After a test passes, record its verified command: `npm run commands -w apps/<app> -- <spec>`.
- Before opening or updating a PR, and when reviewing one, follow step 10 of the `qa-playwright`
  skill: `npm run typecheck`, `npm run locators:check`, `npm run test:unit`, `npm run check`.

## Element API

Pages are typed element trees (`apps/<app>/pages/elements/`), locators live in
`apps/<app>/pages/locators/<Page>/locators.properties`, and specs act through the `app`
fixture. Full reference: `docs/element-api.md`.

- NEVER put a locator in code, and NEVER hand-write one that discovery can produce. Add the
  element to its page, run `npm run locators -w apps/<app>`, then run discovery to fill the key:
  - screen a URL reaches: `npm run locators:discover -w apps/<app> -- --url <path> --fill <Page> [--persona <persona>]`
  - screen behind clicks: call `discoverLocators(page, { fill: <Page> })`
    (`@void-ts/web-automation/core/locators/discover`) in a spec at that point, run that one test,
    read the report it logs, remove the call.
  - new screen: `npm run locators:discover -w apps/<app> -- --url <path> --scaffold <Page> --dir <area>`;
    then rename, regroup, delete noise, and `npm run locators -w apps/<app> -- --prune`.
- Discovery fills only empty keys, and only with locators it verified unique on the live page.
  Keys reported `ambiguous`, `no match` or `skipped` need a value from you (a list, a `{0}`
  template, or a test id the app lacks). NEVER edit `locators.json`: it is generated.
- Hand-written values use `role=`, `label=` or `testid=` before CSS or XPath (syntax:
  `frameworks/web-automation/core/locators/strategy.ts`). Watch for state-dependent accessible names
  ("Cart, empty").
- Give every element `describedAs('<what it does>')`: screen manuals print it.

## Run records

Every run writes `apps/<app>/docs/runs/<stamp>.json`. Commit only the records a PR, coverage
record or nav-map entry cites, on that branch. `docs/runs/.ignore` keeps them out of Grep and
Glob; search them on purpose with `rg --no-ignore <pattern> apps/<app>/docs/runs`.

## Adding an app

Follow the skill's "Exploration workflow" (`.claude/skills/qa-playwright/SKILL.md`). It starts
with `npm run new-app -- <name>`.
