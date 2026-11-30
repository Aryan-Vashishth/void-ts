# Architecture

How the framework is built: configuration, personas, authentication, the interaction layer,
logging, run records, and tooling. It covers the framework only. What the application under
test does lives in the nav map (`docs/nav-map.md` and `docs/nav-map/`), the specs, and the `qa-playwright` skill. Each section
stands alone; read only the one you need.

It runs against an already-deployed environment and never builds, starts, or seeds the
application. Node 20+; TypeScript for tests and utils, `.cjs`/`.mjs` for Node scripts.

---

## 1. Environment resolution

All environment handling lives in `scripts/env.cjs`. It is CommonJS on purpose:
`playwright.config.ts` and `tests/auth.setup.ts` are transpiled to CJS and `require()` it,
while the `.mjs` scripts import it through Node's CJS interop.

**`TEST_ENV` (where tests run)** is resolved once, in this precedence:

1. the shell variable `TEST_ENV`
2. `env/settings.env` (committed, shared)
3. the built-in default, `dev`

The run knobs in `env/settings.env` (`QA_PROFILE`, `QA_BROWSER`, `QA_SLOWMO`) follow the same
shell-first precedence. For a one-off change, set the value in the shell
(`npx cross-env TEST_ENV=staging npm test`); a local edit to `env/settings.env` must not be
committed.

Rules enforced during resolution:

- The value is trimmed, then must match `^[a-z0-9-]+$` (case and whitespace variants would
  otherwise resolve to the same file on Windows).
- `prod` and `production` are refused outright.
- If a shell value overrides a different `settings.env` value, a warning names both.
- The resolved value is written back to `process.env.TEST_ENV` so workers see the same one.

**Env files:**

| File | Committed | Contents |
|---|---|---|
| `env/settings.env` | yes | `TEST_ENV`, `QA_PROFILE`, `QA_BROWSER`, `QA_SLOWMO` |
| `env/env.<env>.example` | yes | template for `env/.env.<env>` (`dev`, `staging` ship) |
| `env/.env.<TEST_ENV>` | no | `BASE_URL`, `LOGIN_PATH`, persona credentials, OTP settings, per-env test data keys |
| `env/secrets.env` | no | shared secrets such as `MAILSAC_API_KEY` (only needed for automatic OTP) |

`playwright.config.ts` fails fast with a specific message if `BASE_URL` is missing.

**Offline runs.** `npm run test:unit` sets `QA_OFFLINE=1`: the config then loads no env file,
registers no persona, setup or examples project, and runs only the `unit` project, so the
framework's unit tests run on a fresh clone and first in CI (`docs/decisions/0010`).

**Log-once guard.** Playwright re-evaluates the config in every worker, so bootstrap log lines
(`[env]`, `[personas]`, `[otp]`) print only in the main process
(`TEST_WORKER_INDEX === undefined`). The logic itself runs everywhere.

---

## 2. Personas and projects

`scripts/personas.cjs` is the single source of persona names:

- **Credential personas**: `user` (`QA_USER_EMAIL`/`QA_USER_PASSWORD`) and `admin`
  (`QA_ADMIN_EMAIL`/`QA_ADMIN_PASSWORD`). A persona registers **only if both** are set; a
  half-configured one would register a project that fails later on a missing session file.
- **Ad-hoc slot**: `adhoc`, a session captured by hand with `npm run auth:adhoc`. It registers
  only if its session file exists.

Projects are generated from that status, so adding credentials is enough to enable a persona:

| Project | Depends on | Session |
|---|---|---|
| `setup` | none | runs `tests/auth.setup.ts` for every registered persona; always headed |
| `user`, `admin` | `setup` | `playwright/.auth/<TEST_ENV>/<persona>.json` |
| `adhoc` | none | `playwright/.auth/<TEST_ENV>/adhoc.json` |

There is no per-project `testMatch`: every persona project collects every spec, and each
persona-specific spec skips itself (`test.skip(testInfo.project.name !== 'admin', ...)`). In
practice, run a spec with `--project=<persona>`.

---

## 3. Authentication and OTP

`tests/auth.setup.ts` logs each persona in **fresh** on every run and overwrites its saved
session. It uses `utils/auth/login.ts`, which drives `pages/appPages/LoginPage.ts`:

1. Open `LOGIN_PATH` (default `/login`), fill credentials, record the submit time.
2. If `OTP_URL_PATTERN` (a regex) is set and the URL matches it, handle the OTP gate. Unset
   means the app has no OTP gate.
3. Assert the page left the login (and OTP) route. It deliberately does not assert a specific
   landing page.
4. Write `storageState` to `playwright/.auth/<TEST_ENV>/<persona>.json`.

Sessions are namespaced by `TEST_ENV`, so switching environments never reuses another
environment's cookies.

**OTP modes** (`OTP_MODE`):

| Mode | Behaviour |
|---|---|
| `manual` | `page.pause()` in the headed setup browser: a human types the code, verifies, then resumes. |
| `auto` | `utils/otp/otpFetcher.ts` polls the persona's inbox for a code sent after the submit time (Mailsac provider, needs `MAILSAC_API_KEY`), fills it and verifies. |

**CI never pauses**: a manual OTP gate under `CI` fails fast instead of hanging. The setup
project is always headed so a window is already up if a human is needed.

**Ad-hoc sessions.** `npm run auth:adhoc` opens codegen with `--save-storage=adhoc`. The
engineer logs in by hand and only the session is saved; no credentials are stored.

---

## 4. Run profiles

`QA_PROFILE` selects one of three profiles in `playwright.config.ts`; the npm scripts set it.

| Profile | Headless | Trace | Video | Script |
|---|---|---|---|---|
| `watch` | no (UI Mode) | on | off | `test:watch`, `test:headed` |
| `standard` (default) | yes | on | retain on failure | `test` |
| `fast` | yes | retain on failure | off | `test:fast`, `test:smoke`, `test:api` |

Other knobs: `QA_BROWSER` (`chromium` | `chrome` | `edge`), `QA_SLOWMO` (ms, watch only),
`QA_TIMEZONE` (browser `timezoneId`, default `UTC`), `QA_TIMEOUT_SCALE` (stretches `scaled()`
timeouts; `watch` doubles them). `baseURL` comes from `BASE_URL`; `testIdAttribute` is
`data-testid`. Runner: `fullyParallel: true`, retries 1 locally and 2 under `CI`,
`forbidOnly` under `CI`.

---

## 5. Page objects and the interaction layer

```
spec -> fixture (pageFixtures.ts) -> XxxPage extends BasePage -> this.ui: PlaywrightHelper -> Locator / Page
```

- **`fixtures/pageFixtures.ts`** exports `test`/`expect` built on
  `@void.01/advanced-logger/playwright`, extended with one fixture per page object built from
  the test's own `page`. Specs import `test` and `expect` only from here.
- **`pages/BasePage.ts`** holds `page` and `ui` (a `PlaywrightHelper`). It contains no
  post-action wait; a blanket delay there would slow the whole suite.
- **Page objects** (`pages/appPages/`) declare locators in the constructor and expose
  intent-level methods (`goto`, `open...`, `save...`). They make no feature assertions; they
  may `expect` only their own landmark after an action.

**`core/runtime/PlaywrightHelper.ts`** is the single gateway for user-style actions: `click`,
`fill`, `clear`, `setChecked`, `typeSequentially`, `press`, `openDropdown`, `selectOption`,
`selectNativeOption`, `scrollIntoView`, `hover`, `navigate`, and a few more. It lives in
`core/runtime/` because both page objects and the element API (section 13) act through it.
Every action:

- logs at INFO under its own label with a readable field name derived from the locator (the
  caller's `label` is a fallback), and at DEBUG with the raw locator and full value;
- masks the value when the field is `type=password` or its name matches `SECRET_FIELD`
  (password, secret, token, OTP), and keeps it out of Playwright's report and trace via
  `fillSecret`;
- logs the page breadcrumb when it changed, if `QA_BREADCRUMB_SELECTOR` is set (best effort,
  never waits or throws);
- outlines the target briefly in the `watch` profile;
- adds no post-action wait: the page object waits for its own condition.

**Other utils:** `utils/wait/wait.ts` (wait for a loader to clear, a locator to disappear, a
toast to show a success or error text), `utils/timeouts.ts` (`scaled()` and shared
constants), `utils/helpers/safely.ts` (cleanup that records a failure without masking the
original error), `utils/helpers/ariaSnapshot.ts` (dump one region's accessibility tree to find
locators), `utils/generators/fakerUtils.ts` (Faker wrappers for all test data).

---

## 6. Per-environment test data

Records, users and search terms that differ per environment are read through
`fixtures/envData.ts` with `requireEnv(key)`, which throws a message naming the key when it is
unset. There is no fallback value: a default would silently run one environment's data on
another. Call it inside a test or `beforeEach`, after the persona skip, so a missing key fails
one test rather than collection. Every new key goes into every `env/env.*.example` in the same
change; `npm run check` flags one that doesn't.

---

## 7. Logging

`@void.01/advanced-logger` is the only logger; `console.log` is never used.

- `global-setup.ts` initialises one run id shared by all workers.
- Two entry points: the core (`info`, `warn`, `error`, `debug`, `fields`, `table`) for page
  objects, helpers and scripts, and `/playwright`, whose `test` adds per-test tagging,
  start/end banners and the log attached on failure (already merged into `pageFixtures`).
- Output: console, plus per-worker files under `logs/<date>/` (`partial-trace`, `debug-trace`,
  `full-trace`, optional `jsonl`). Tables are also written as CSV/JSON attachments.
- Config: `logger.config.ts`, or `VOID_LOG_*` env vars for one run. Fields are redacted by key
  (`redactKeys`).

Bootstrap and reporter code logs short tagged lines (`[env]`, `[personas]`, `[otp]`, `[auth]`,
`[archive]`), reserved for configuration and mode decisions.

**Levels and categories** (`docs/decisions/0012`). Use the category that names the act
(`info.click`, `info.input`, `info.checkbox`, `info.clear`, `info.dropdown`, `info.navigate`,
`info.result`, `error.failed`):

| Level | For | Example |
|---|---|---|
| `debug` | mechanics a maintainer needs | `[run] step 2/3: type Password Field (7 chars)`, resolved locator, registry file loaded |
| `info` | what the user did and what was read | `Click: Login`, `Read text: Error Banner` |
| `warn` | degraded but continuing | a skipped persona, a shell value overriding `settings.env` |
| `error` | a failure, naming the step, before it propagates | `Failed: step 2/3: click Login Button` |

Secret values are masked before any level: `SECRET_FIELD` and `fillSecret` in
`PlaywrightHelper`, `TextQuery.loggable` for reads, `core/locators/maskSecrets.ts` for snapshots.

---

## 8. Run recorder and `docs/runs`

Reporters, in order: `list`, `html` (served by `npm run report`), then
`scripts/run-recorder.mjs`, which **must stay last** because it moves `test-results/` contents
in `onEnd()`. Add any new reporter before it, and never pass `--reporter` on the command line.

After every real run (not `--list` or other dry runs) the recorder writes
`docs/runs/<stamp>.json`: timestamp, profile, `testEnv` and its source, registered and skipped
personas, projects, pass/fail/flaky/skip counts, per-test results, and git provenance
(`commit` at run start, and `uncommitted` paths with the blob hash of what ran). `npm run check`
uses that provenance to tell whether a record still covers the code being pushed. Filenames
replace `:` with `-` for Windows. Commit only the records a PR, coverage record or nav-map entry
cites.

For a run with a failed or flaky test, the recorder moves `test-results/` to
`test-results-archive/<stamp>/` (a bounded number of runs kept), redacting known secret values
(persona passwords, `SECRET_ENV_VARS`) from `error-context.md` and from the text entries of each
`trace.zip` (`scripts/zipTraceRedact.mjs`, Node built-ins only). Only the archived copy is
redacted. Every archive step is best effort and never changes the run's exit code.

---

## 9. Pre-PR check

`npm run check` (`scripts/pr-check.mjs`) is read-only. It compares the committed branch with
`origin/main` and reports, as ERROR or WARN: env keys missing from an `env/env.*.example`;
run records committed but not cited, or cited but missing; changed specs whose newest run
failed or predates their code (the spec plus the page objects, helpers and fixtures it
imports); shared code changed with no run of the specs that use it; `#### flow:` headings
removed from the nav map; ticket-named specs; coverage records whose counts don't add up or
whose `date` is stale. `--uses <spec>` prints a spec's dependency closure; `--body <file>`
checks a PR description not yet posted.

---

## 10. Coverage records and dashboard

`docs/coverage/<TICKET>.json` records, per ticket, the acceptance-criteria totals, how many are
automated versus manual, and which spec files cover them (schema in
`docs/coverage/README.md`). The skill writes it at hand-off; a re-test overwrites it.

`npm run dashboard` (`scripts/dashboard.mjs`) builds a self-contained HTML dashboard from git
history, the nav map, `tests/`, coverage and run records (`QA_DASHBOARD_REF` picks a ref
other than `HEAD`).

---

## 11. Nav map

The nav map is the shared, committed record of how to reach each screen: one
`#### flow: <name>` entry per outcome, `unverified` until a passing run is cited. Specs name
the flows they use in their header comment. Format and rules:
`.claude/skills/qa-playwright/references/nav-map-template.md`.

It is an index plus sub-maps (`docs/decisions/0014`), so a reader opens one area, never the
whole map:

```
docs/nav-map.md                 index: one row per sub-map
docs/nav-map/_environment.md    quirks        docs/nav-map/_auth.md   login, OTP
docs/nav-map/_api.md            endpoints     docs/nav-map/<area>.md  one app area's flows
docs/nav-map/screens/           screen manuals: <screen>.png + <screen>.md (generated)
```

`scripts/nav-map.cjs` (`NavMap`) is the only code that knows this layout: `npm run check` uses
it to fail a lost or duplicated flow and warn on a sub-map over 400 lines, the dashboard to
count flows at each month's commit. `tests/unit/navMap.spec.ts` fails when a sub-map is missing
from the index.

**Screen manuals** (`docs/decisions/0015`): `ScreenManual` (`utils/manual/`) numbers every
element of an element-API page definition that is on screen, screenshots it with the badges,
and writes a legend (`ScreenLegend`) of number, element, type and the element's
`describedAs()` text. Specs tagged `@manual` run only with `npm run manuals` (`QA_MANUALS=1`;
`grepInvert` keeps them out of every other run).

---

## 12. Extending

- **Add a persona:** add a role to `scripts/personas.cjs` and its email/password keys to every
  `env/env.*.example`. Setup, projects and the recorder pick it up.
- **Add an environment:** add `env/env.<name>.example`, create `env/.env.<name>` from it, run
  `npm run auth` with `TEST_ENV=<name>`.
- **Add a page object or spec:** see section 5 and
  `.claude/skills/qa-playwright/references/writing-specs.md`.
- **Add a secret:** add its env var name to `SECRET_ENV_VARS` in `scripts/run-recorder.mjs` so
  archived artifacts are scrubbed of it.
- **Add an action, query, capability or locator strategy:** a new class, never a branch in the
  runtime; the table in `.claude/skills/qa-playwright/references/framework-architecture.md`
  says where each goes.
- **Record a decision:** `docs/decisions/NNNN-*.md` from the template in its README.

---

## 13. Framework core (element API)

`core/` is the framework itself; it imports nothing outside `core/` (`docs/decisions/0003`).
The element API on top of it is described for users in `docs/element-api.md`.

| Package | Holds | Depends on |
|---|---|---|
| `core/elements/` | `UIElement`, capability classes and factories, `definePage`, roles: **descriptions** | `core/actions` (to construct actions) |
| `core/actions/` | `Action`, `ElementAction`, one class per action and per query, `NavigateAction`, `flow()`, `ActionContext` | element and runtime **types** only |
| `core/runtime/` | `VoidApp` (the `app` fixture: `run`, `read`, `navigate`, `locate`), `PlaywrightHelper` | actions, locators |
| `core/locators/` | registry (`locators.json` lookup), strategy (value to Playwright locator), properties and sync (registry files), discovery and ARIA parsing, `maskSecrets` | `core/errors`, element types |
| `core/errors.ts` | `VoidError` and subclasses | nothing |

**Design rules** (each a decision record):

- Behaviour lives on classes; nothing switches on a kind (0004). Each action `perform`s itself,
  each query `read`s itself, each locator strategy parses its own syntax and each step
  `apply`s itself.
- Elements describe, actions execute; no execution policy on a capability (0005).
- One execution path: every step goes through `VoidApp.run` or `VoidApp.read`, navigation
  included; `app.locate` is the one escape hatch, for Playwright's retrying `expect` (0006).
- Locator strategies are an ordered, open list; an unknown `word=` prefix fails at check time
  instead of becoming CSS (0007).
- Framework failures are `VoidError` subclasses naming file, key and fix; never cached, never
  turned into defaults (0008).
- Anything written from a page snapshot is masked (0009).
- Registry sync keeps the comments directly above each key (0011).

**A step, end to end:** `app.run(LOGIN_BUTTON.click())`: the capability constructs a
`ClickAction`; `VoidApp.run` logs the step at debug and calls `perform(app)`; the action asks
`app.locate(element)`, which reads the registry value, parses it into steps and builds the
Playwright locator; `PlaywrightHelper.click` logs `Click: Login` at info and the locator at
debug, then clicks. A failure is logged at error with the step's description and rethrown
unchanged.
