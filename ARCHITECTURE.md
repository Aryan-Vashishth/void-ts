# Architecture

How the platform is built. Each section stands alone: read only the one you need. What an
application under test does lives in that app's nav map and specs, not here. Decisions and
their reasons: `docs/decisions/` (cited as `0016` etc.).

The platform runs against an already-deployed environment and never builds, starts or seeds an
application. Node 20+; TypeScript for tests and framework code, `.cjs`/`.mjs` for Node scripts.

---

## 1. Repository layout (0016)

npm workspaces (`frameworks/*`, `apps/*`).

| Path | Package | Holds |
|---|---|---|
| `frameworks/web-automation/` | `@void-ts/web-automation` | Everything shared. Never imports an app. |
| `apps/<app>/` | `@apps/<app>` | Everything app-specific. One package per application under test. |
| `templates/app/` | (not a workspace) | The skeleton `npm run new-app -- <name>` copies. Never run. |

**Framework** (`frameworks/web-automation/`):

| Folder | Holds |
|---|---|
| `core/` | `elements/`, `actions/`, `runtime/` (`VoidApp`, `PlaywrightHelper`), `locators/`, `app/` (`AppContext.cjs`, `environment.cjs`, `personas.cjs`), `errors.ts` |
| `config/` | `defineAppConfig.ts` (every app's Playwright config), `TestLayer.ts` |
| `auth/` | `LoginForm.ts` (interface), `defineAuthSetup.ts`, `login.ts`, `otp/otpFetcher.ts` |
| `fixtures/` | `ui.ts` (`uiTest`), `api.ts` (`apiTest`), `envData.ts` (`requireEnv`) |
| `pages/` | `BasePage.ts` (page-object base) |
| `utils/` | `manual/` (screen manuals), `commands/` (run-command registry), `scaffold/` (new-app), `helpers/` (`ariaSnapshot`, `safely`), `wait/`, `generators/fakerUtils.ts`, `timeouts.ts`, `dates.ts` |
| `scripts/` | The CLIs behind `void <command>`, plus `run-recorder.mjs`, `nav-map.cjs`, `redact-artifacts.mjs` |
| `bin/void.cjs` | The `void` CLI |
| `tests/unit/` | Offline unit tests, architecture rules included |
| `tests/types/` | `element-api.typecheck.ts` (compile-time rules of the element API) |

**App** (`apps/<app>/`); `AppContext` (`core/app/AppContext.cjs`) is the only code that knows
this layout:

| Path | Holds |
|---|---|
| `app.config.cjs` | `name` (kebab-case), `personas`, `adhocSlots` |
| `playwright.config.ts` | `defineAppConfig({ root: __dirname })`, nothing else |
| `package.json` | The app's npm scripts (section 2) |
| `env/` | `settings.env` (committed), `env.<env>.example` (committed), `.env.<env>` and `secrets.env` (gitignored) |
| `pages/elements/` | Element pages (`definePage` trees) |
| `pages/locators/<Page>/` | `locators.properties` (edited) and `locators.json` (generated) |
| `pages/appPages/` | Page objects, `LoginPage.ts` implementing `LoginForm` |
| `fixtures/ui.ts`, `fixtures/api.ts`, `fixtures/envData.ts` | The app's test bases and env-data accessors |
| `helpers/` | App flows and API clients |
| `tests/ui/`, `tests/api/`, `tests/manuals/`, `tests/auth.setup.ts` | Specs per layer; the login setup |
| `docs/nav-map.md`, `docs/nav-map/` | Nav-map index and sub-maps; `screens/<screen>/page.md` + `images/` |
| `docs/coverage/`, `docs/test-plans/`, `docs/runs/` | Coverage records, test plans, run records |
| `docs/run-commands.md`, `docs/run-commands.json` | Verified run commands (generated) |

Generated per app and gitignored: `playwright/.auth/`, `playwright-report/`, `test-results/`,
`test-results-archive/`, `logs/`, `docs/dashboard/index.html`, `.run-in-progress/`,
`.locator-discovery/`.

---

## 2. The `void` CLI and npm scripts

`frameworks/web-automation/bin/void.cjs` is the package's `void` bin. Apps and the root call it by
name, never by path. Each command runs for the app in the current folder (an app's npm scripts
run in `apps/<app>/`).

| Command | Script | Called by |
|---|---|---|
| `void test` | Playwright's test CLI | app scripts `test*`, `manuals`, `auth` |
| `void locators` | `scripts/locators.ts` | app `locators`; root `locators:check` |
| `void discover` | `scripts/discover.ts` | app `locators:discover` |
| `void codegen` | `scripts/codegen.mjs` | app `codegen`, `auth:adhoc` |
| `void commands` | `scripts/commands.ts` | app `commands` |
| `void dashboard` | `scripts/dashboard.mjs` | app `dashboard` |
| `void check` | `scripts/pr-check.mjs` | root `check` |
| `void new-app` | `scripts/new-app.ts` | root `new-app` |

`void test` first aligns the working directory's Windows drive-letter case with the framework's
workspace link. Without it Node loads `@playwright/test` twice and Playwright refuses the spec's
`test.describe()`. `defineAppConfig` throws `VoidConfigError` with the fix when a run bypasses
`void test` from a differently-cased path. So every test run goes through an app npm script.

**App scripts** (`apps/<app>/package.json`, from `templates/app/package.json`):

| Script | Runs |
|---|---|
| `test` | `QA_PROFILE=standard void test` |
| `test:fast` | `QA_PROFILE=fast void test` |
| `test:headed` | `QA_PROFILE=watch void test --headed` |
| `test:watch` | `QA_PROFILE=watch void test --ui` |
| `test:ui` | fast, `--project="ui*"` |
| `test:api` | fast, `--project="api*"` |
| `test:smoke` | fast, `--grep @smoke` |
| `manuals` | `QA_MANUALS=1`, fast, `--project="manuals*"` |
| `auth` | `void test --project=setup` |
| `auth:adhoc` | `void codegen --save-storage=adhoc` |
| `codegen`, `locators`, `locators:discover`, `commands`, `dashboard` | the matching `void` command |
| `report` | `playwright show-report --port 0` |

`apps/saucedemo` has no `test:api`, `auth` or `auth:adhoc`: it has no API layer and no
personas.

**Root scripts:** `typecheck` (`tsc --noEmit`), `test:unit`, `locators:check`, `check`,
`new-app`.

---

## 3. Environment resolution

`core/app/environment.cjs` (`Environment`), per app, lazily (nothing is read at require time).

**`TEST_ENV`** precedence: the shell, then `apps/<app>/env/settings.env`, then `dev`. The value
must match `^[a-z0-9-]+$`; `prod` and `production` are refused. A shell value that overrides a
different `settings.env` value logs a warning naming both. The resolved value is written back
to `process.env.TEST_ENV` so workers see it. The run knobs in `settings.env` (`QA_PROFILE`,
`QA_BROWSER`, `QA_SLOWMO`) follow the same shell-first precedence.

| File (under `apps/<app>/env/`) | Committed | Contents |
|---|---|---|
| `settings.env` | yes | `TEST_ENV`, `QA_PROFILE`, `QA_BROWSER`, `QA_SLOWMO` |
| `env.<env>.example` | yes | Template for `.env.<env>`; every example file has the same keys |
| `.env.<TEST_ENV>` | no | `BASE_URL`, `LOGIN_PATH`, persona credentials, OTP settings, per-environment data |
| `secrets.env` | no | Secrets shared by every environment (`MAILSAC_API_KEY`); a key may not be in both |

`defineAppConfig` throws when `BASE_URL` is unset. Bootstrap log lines (`[app]`, `[env]`,
`[personas]`) print only in the main process; the logic runs in every worker.

---

## 4. Layers, personas and projects (0016, 0017)

`config/defineAppConfig.ts` builds one app's config; `config/TestLayer.ts` declares each layer
once.

| Layer | Folder | Test base | Browser | Registers | npm script for one test |
|---|---|---|---|---|---|
| `ui` | `tests/ui/` | `fixtures/ui.ts` | yes | when the folder exists | `test:fast` |
| `api` | `tests/api/` | `fixtures/api.ts` | never | when the folder exists | `test:fast` |
| `manuals` | `tests/manuals/` | `fixtures/ui.ts` | yes | when the folder exists and `QA_MANUALS=1` | `manuals` |

**Personas** come from `app.config.cjs`: `{ name, emailVar, passwordVar }`. A persona registers
only when both its env vars are set in `env/.env.<TEST_ENV>`. An ad-hoc slot (`adhocSlots`)
registers only when its saved session exists.

| Project | When | Session |
|---|---|---|
| `setup` | at least one persona has credentials | runs `tests/auth.setup.ts`; always headed |
| `<layer>:<persona>` | per registered persona | `playwright/.auth/<TEST_ENV>/<persona>.json`; depends on `setup` |
| `<layer>:<slot>` | per ad-hoc slot with a saved session | `playwright/.auth/<TEST_ENV>/<slot>.json` |
| `<layer>` | the app declares no personas and no slots | none |

Each project's `testDir` is `tests/<layer>`, with no `testMatch`: every persona project of a
layer collects every spec of that layer. Select with `--project=ui:user`, or `--project="ui*"`
for every persona.

---

## 5. Authentication and OTP

An app's `tests/auth.setup.ts` is one call:
`defineAuthSetup((page) => new LoginPage(page))` (`auth/defineAuthSetup.ts`). It declares one
setup test per persona with credentials, each logging in fresh through `auth/login.ts` and
overwriting `playwright/.auth/<TEST_ENV>/<persona>.json`. It throws when no persona has
credentials.

The app's `pages/appPages/LoginPage.ts` implements `LoginForm` (`auth/LoginForm.ts`):
`loginPath`, `otpError`, `open()`, `signIn(username, password)`, `submitOtp(code)`. The login
flow:

1. `open()`, record the submit time, `signIn()`.
2. Wait until the URL leaves `loginPath`. It never asserts a landing page.
3. When `OTP_URL_PATTERN` is set and matches, handle the OTP gate by `OTP_MODE`.

| `OTP_MODE` | Behaviour |
|---|---|
| `manual` | `page.pause()` in the headed setup browser; a human types the code and resumes |
| `auto` | `auth/otp/otpFetcher.ts` polls Mailsac (`MAILSAC_API_KEY` in `env/secrets.env`) for a code sent after the submit |
| unset | `auto` when the provider key is set, else `manual` |

Under `CI` a manual gate fails instead of pausing. `npm run auth:adhoc -w apps/<app>` opens
codegen with `--save-storage=adhoc`: a person signs in by hand and only the session is saved.

---

## 6. Run profiles

`QA_PROFILE`, set by the app scripts (section 2):

| Profile | Headless | Trace | Video |
|---|---|---|---|
| `watch` | no | on | off |
| `standard` | yes | on | retain on failure |
| `fast` | yes | retain on failure | off |

Other knobs: `QA_BROWSER` (`chromium` | `chrome` | `edge`), `QA_SLOWMO` (ms, watch only),
`QA_TIMEZONE` (default `UTC`), `QA_TIMEOUT_SCALE` (stretches `scaled()` in `utils/timeouts.ts`;
`watch` doubles it), `QA_BLOCK_HOSTS` (comma-separated regexes of hosts aborted in UI tests).
Fixed: `testIdAttribute: 'data-testid'`, `locale: 'en-US'`, `actionTimeout` 15 s,
`navigationTimeout` 30 s, `fullyParallel: true`, retries 1 locally and 2 under `CI`,
`forbidOnly` under `CI`.

---

## 7. Fixtures and page objects

- `fixtures/ui.ts` exports `uiTest` (the logger's `test` plus `app: VoidApp` and host blocking)
  and `expect`. An app's `fixtures/ui.ts` extends it with its page objects.
- `fixtures/api.ts` exports `apiTest` (the logger's `test`; `request` only) and `expect`. An
  app's `fixtures/api.ts` extends it with its API clients.
- Specs import `test` and `expect` only from their app's `fixtures/ui` or `fixtures/api`.
- `pages/BasePage.ts` gives a page object `page` and `ui` (a `PlaywrightHelper`). It adds no
  post-action wait.

`core/runtime/PlaywrightHelper.ts` is the one gateway for user-style actions (`click`, `fill`,
`clear`, `setChecked`, `typeSequentially`, `press`, `openDropdown`, `selectOption`,
`selectNativeOption`, `scrollIntoView`, `hover`, `navigate`, ...). Every action logs at info
under its own category with a readable field name and at debug with the raw locator; masks the
value when the field is `type=password` or its name matches `SECRET_FIELD`, keeping it out of
the report and trace through `fillSecret`; logs the breadcrumb when `QA_BREADCRUMB_SELECTOR` is
set; outlines the target in the `watch` profile; and adds no post-action wait.

---

## 8. Element API core (0002-0009, 0011)

Users' guide: `docs/element-api.md`.

| Package | Holds | Depends on |
|---|---|---|
| `core/elements/` | `UIElement`, capabilities, `definePage`, roles: descriptions | `core/actions` (to construct actions) |
| `core/actions/` | `Action`, `ElementAction`, one class per action and query, `NavigateAction`, `flow()` | element and runtime types only |
| `core/runtime/` | `VoidApp` (`run`, `read`, `navigate`, `locate`), `PlaywrightHelper` | actions, locators |
| `core/locators/` | registry, strategy, properties and sync, discovery, ARIA parsing, `maskSecrets` | `core/errors`, element types |
| `core/errors.ts` | `VoidError`, `LocatorRegistryError`, `LocatorSyntaxError`, `LocatorTemplateError` | nothing |

Rules: behaviour lives on classes, no switch on a kind (0004); elements describe, actions
execute (0005); every step goes through `VoidApp.run` or `VoidApp.read`, `app.locate` is the one
escape hatch for retrying `expect` (0006); locator strategies are an ordered open list and an
unknown `word=` prefix throws (0007); framework failures are `VoidError` subclasses (0008);
anything written from a snapshot is masked (0009); registry sync keeps the comment above each
key (0011).

**A step:** `app.run(LOGIN_BUTTON.click())`. The capability constructs a `ClickAction`;
`VoidApp.run` logs the step at debug and calls `perform(app)`; the action calls
`app.locate(element)`, which reads the registry value and builds the Playwright locator;
`PlaywrightHelper.click` logs at info and clicks. A failure is logged at error naming the step
and rethrown unchanged.

---

## 9. Per-environment data

Records, users and search terms that differ per environment are read through the app's
`fixtures/envData.ts`, whose named accessors call `requireEnv(key)`
(`@void-ts/web-automation/fixtures/envData`). It throws naming the key; there is no fallback. Call
accessors inside a test, never at module load. A new key goes into every
`apps/<app>/env/env.*.example` in the same change; `npm run check` flags a missing one.

---

## 10. Logging (0012)

`@void.01/advanced-logger` is the only logger; `console.*` fails an architecture rule.

- `frameworks/web-automation/global-setup.ts` sets one run id for all workers.
- Config: the app's own `logger.config.ts` when it has one, else
  `frameworks/web-automation/logger.config.ts` (`VOID_LOG_CONFIG` overrides). `VOID_LOG_*` env vars
  change one run.
- Output: console, plus per-worker files under `logs/<date>/` in the folder the command ran in.

| Level | For |
|---|---|
| `debug` | mechanics: resolved locators, step starts, files loaded |
| `info` | what the user did and what was read, under the category that names the act (`info.click`, `info.input`, `info.checkbox`, `info.dropdown`, `info.navigate`, `info.result`) |
| `warn` | degraded but continuing: a skipped persona, a shell override |
| `error` | a failure naming the step, before it propagates (`error.failed`) |

Secret values are masked before any level: `SECRET_FIELD` and `fillSecret` in
`PlaywrightHelper`, `TextQuery.loggable` for reads, `core/locators/maskSecrets.ts` for snapshots.

---

## 11. Run records

Reporters, in order: `list`, `html`, then `scripts/run-recorder.mjs`, which MUST stay last (it
moves `test-results/` in `onEnd()`). NEVER pass `--reporter` on the command line.

After every real run the recorder writes `apps/<app>/docs/runs/<stamp>.json`: timestamp,
profile, `testEnv` and its source, personas, projects, counts, per-test results, `commit` and
`uncommitted` paths with the blob hash of what ran. `VOID_RUN_RECORD=off` disables it (used by
`npm run commands`). For a run with a failed or flaky test, `test-results/` moves to
`test-results-archive/<stamp>/` (last 20 kept), with known secret values redacted from
`error-context.md` and `trace.zip`. Commit only the records a PR, coverage record or nav-map
entry cites.

---

## 12. Verified run commands (0018)

`npm run commands -w apps/<app> [-- <spec>...] [-- --grep <title>]` (`scripts/commands.ts`,
`utils/commands/RunCommandRegistry.ts`):

1. Lists the app's tests (`void test --list`, manuals included).
2. Builds, per spec file and per test, the command that runs only it from the repository root,
   with the layer's npm script: `npm run test:fast -w apps/<app> -- tests/ui/x.spec.ts:12 --project=ui:user --retries=0`.
3. Runs exactly that command with `VOID_RUN_RECORD=off`.
4. Records it in `docs/run-commands.json` and renders `docs/run-commands.md` only if it passed;
   a failing command removes the old record.

Both files are generated, never edited. Line numbers move when a spec changes: rerun it.

---

## 13. Nav map and screen manuals (0014, 0015, 0019)

Per app:

```
apps/<app>/docs/nav-map.md                          index: statuses, lookup, one row per sub-map
apps/<app>/docs/nav-map/_environment.md             environment-wide quirks
apps/<app>/docs/nav-map/_auth.md                    login, OTP, sessions
apps/<app>/docs/nav-map/_api.md                     API endpoints
apps/<app>/docs/nav-map/<area>.md                   one app area's `#### flow:` entries
apps/<app>/docs/nav-map/screens/<screen>/page.md    generated screen manual
apps/<app>/docs/nav-map/screens/<screen>/images/<screen>.png
```

`scripts/nav-map.cjs` (`NavMap`) is the only reader of this layout. `npm run check` fails a lost
or duplicated flow and warns on a sub-map over 400 lines. `tests/unit/navMap.spec.ts` fails, per
app, a sub-map missing from the index, a duplicated flow, or an oversized sub-map.
`tests/unit/docLinks.spec.ts` fails any relative link in an app's `docs/` or in
`templates/app/docs/` whose target does not exist. `docs/nav-map/README.md` describes the folder;
`NavMap` ignores it (not a sub-map).

**READMEs.** `frameworks/web-automation/`, each of its folders, each `core/` folder, every app, the
template, and every app's `docs/nav-map/` have a `README.md`. `tests/unit/readmes.spec.ts` fails a
missing one or a broken relative link in one.

**Screen manuals:** a manuals-layer spec brings a screen to a state and calls
`new ScreenManual(app).capture(Page, { screen, title })` (`utils/manual/ScreenManual.ts`;
`{ region }` captures one part). Every element of the page that is on screen gets a callout: a
red outline, a `#id` badge outside it joined by a leader line, and the element's name.
`CalloutIds` derives the `#id` (the shortest kebab-case tail of the element path unique on the
page); `CalloutLayout` places each callout on the first free side; `ScreenPage` renders
`page.md` (`#id`, element, type, `describedAs()` text, then elements not on the screen and why).
A missing description renders as **MISSING**. Generated, never edited.

---

## 14. Pre-PR check, coverage records, dashboard

`npm run check` (`scripts/pr-check.mjs`) reads the committed state (HEAD) against the merge base
with `origin/main`, per app, and reports ERROR or WARN for: env keys missing from an example
file; run records committed but not cited, or cited but missing; changed specs whose newest run
failed or predates their code; shared code (`pages/`, `helpers/`, `fixtures/`, the framework)
changed with no run of the specs that use it; nav-map flows lost or duplicated, oversized
sub-maps; ticket-named specs; coverage records whose counts do not add up or whose `date` is
stale; run records from production; environment hosts in code. Options: `--body <file>`,
`--base <ref>`, `--no-gh`, `--uses <repo-relative spec>`. Exit code 1 on any ERROR.

Coverage records: `apps/<app>/docs/coverage/<TICKET>.json`, schema in
`docs/coverage-records.md`. `npm run dashboard -w apps/<app>` builds
`apps/<app>/docs/dashboard/index.html` from git history, the nav map, `tests/`, coverage and run
records (`QA_DASHBOARD_REF` picks a ref other than `HEAD`).

---

## 15. CI (`.github/workflows/`)

| Job | When | Does |
|---|---|---|
| `framework` (`e2e.yml`) | every push to `main`, every pull request, every manual dispatch | `npm ci`, `npm run typecheck`, `npm run locators:check`, `npm run test:unit`. Offline. |
| `e2e` (`e2e.yml`) | manual dispatch with an `app` input | after `framework`: writes `apps/<app>/env/.env.<test_env>` from the `ENV_FILE` secret (and `env/secrets.env` from `SECRETS_FILE` when set) of the GitHub Environment `<app>-<test_env>`, runs `npm run test:fast -w apps/<app>` (`--grep` from the `grep` input), redacts artifacts, deletes the env files, uploads `docs/runs/` and `test-results-archive/` |
| `saucedemo` (`saucedemo.yml`) | every push to `main`, every pull request, every manual dispatch | copies SauceDemo's public env example, runs `npm run test:fast -w apps/saucedemo` and `npm run manuals -w apps/saucedemo`, uploads run records, failure traces and the regenerated manuals. No secrets. |

The README's CI and SauceDemo badges show the `framework` and `saucedemo` results on `main`.

---

## 16. Boundaries (0003, 0016, 0017)

`frameworks/web-automation/tests/unit/architecture.spec.ts` checks every rule against the framework,
every app and the template:

- `core/` never imports `utils/`, `pages/`, `fixtures/`, `tests/`, `scripts/`, `auth/` or `config/`.
- `core/elements/` never imports `core/runtime/`; `core/locators/` never imports `core/runtime/`
  or `core/actions/`.
- The framework never imports `apps/`, `templates/` or an `@apps/` package.
- An app imports no other app and the framework only as `@void-ts/web-automation/...`.
- API specs never import the app's `pages/` or `fixtures/ui`, nor `@void-ts/web-automation/fixtures/ui`,
  `core/runtime`, `core/elements` or `pages`, and never use the `page`, `app` or `context`
  fixtures. UI specs never import the app's `fixtures/api`.
- No `console.*` call anywhere.

---

## 17. Extending

| To add | Do this |
|---|---|
| An app | `npm run new-app -- <name>`, then the skill's Exploration workflow |
| A persona | An entry in the app's `app.config.cjs` and its two keys in every `env/env.*.example` |
| An environment | `apps/<app>/env/env.<name>.example`, copy to `.env.<name>`, `npx cross-env TEST_ENV=<name> npm run auth -w apps/<app>` |
| A layer | One `TestLayer.LAYERS` entry, an app script, and the folder |
| A secret env var | A name containing `PASSWORD`, `SECRET`, `API_KEY`, `TOKEN` or `PRIVATE_KEY` (`scripts/secretForms.mjs` redacts it automatically); any other name also goes into `SECRET_ENV_VARS` in `scripts/run-recorder.mjs` |
| An action, query, capability or locator strategy | A new class (`.claude/skills/qa-playwright/references/framework-architecture.md`) |
| A decision | `docs/decisions/NNNN-*.md` from the template in its README, plus the index row |
