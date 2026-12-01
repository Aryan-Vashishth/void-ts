---
name: qa-playwright
description: >-
  Turn a Jira ticket, story or epic into runnable Playwright tests against the configured QA
  environment, then report which acceptance criteria are covered by automation and which
  still need a human. Also explores a new application end to end when asked to "test this
  application" (or given an app name or URL with no ticket): scaffolds its package, maps its
  screens, generates screen manuals and writes the first specs. Use this whenever someone
  gives a Jira ticket key and asks to test, QA, verify, or regression-check it; asks to write,
  update, or extend tests for a feature; asks to re-test after a dev fix; asks what still
  needs manual testing; or asks to test or onboard an application. Also use it whenever the
  request touches Playwright, test plans, test cases, test coverage, traces, navigation paths,
  screen manuals, or QA of a feature in an application under test, even if Playwright is never
  mentioned by name.
---

# QA: Playwright runner

Two workflows on one platform:

- **Ticket workflow**: a Jira ticket becomes extended or new specs, a run, a coverage table and
  a coverage record.
- **Exploration workflow**: "test this application" (or an app name or URL with no ticket)
  becomes a new app package, a nav map, screen manuals, first specs and verified commands.

Every application under test is its own package, `apps/<app>/`. Every command names it
(`-w apps/<app>`). Identify the app first; if the request does not make it clear, ask which
app (list `apps/`).

## What this is for, and what it is not

It removes the repetitive part of QA (clicking the same regression paths every sprint) so the
team spends its time on exploratory testing, integration edge cases and judgement calls.

- It does not decide whether a ticket passes. A green run is evidence, not a verdict. NEVER
  write "ticket can be closed."
- It does not build or run the application. Tests execute against a deployed environment, with
  no local build and no database.
- Red-green (breaking code to prove a test catches it) is a developer discipline in the app
  repo. QA's signal is the same test failing when the feature is broken.

## Working agreement

- One Claude Code session per ticket (or per exploration), one QA engineer, start to finish.
- Run the session from this repository. If the working directory is an application repo, stop
  and say so.
- Before context fills, write everything durable back to the repo (specs, nav-map entries, a
  note on the ticket) so a fresh session can resume. NEVER carry undocumented state in
  conversation.
- A step that is blocked (missing credentials, an OTP you cannot get, an environment that is
  down, an attachment you cannot open) is reported to the engineer with what is missing. NEVER
  work around it.

## Before you start (every session)

For `apps/<app>/`, check:

1. `apps/<app>/env/.env.<TEST_ENV>` exists and has `BASE_URL` (and persona credentials when
   `app.config.cjs` declares personas).
2. For an app with personas: `apps/<app>/playwright/.auth/<TEST_ENV>/` has a session file per
   persona, or `npm run auth -w apps/<app>` succeeds.

If either fails, stop and point at `references/setup.md`. NEVER improvise an environment.

## App and layer isolation

Enforced by `frameworks/web-automation/tests/unit/architecture.spec.ts` (`npm run test:unit`).

- An app MUST import the framework only as `@void-ts/web-automation/...`. It NEVER imports the
  framework by relative path and NEVER imports another app.
- The framework NEVER imports an app or the template.
- API specs (`tests/api/`) NEVER import the app's `pages/` or `fixtures/ui`, NEVER import
  `@void-ts/web-automation/fixtures/ui`, `core/runtime`, `core/elements` or `pages`, and NEVER use
  the `page`, `app` or `context` fixtures. They use `request` and API clients from `helpers/`.
- UI specs (`tests/ui/`) and manuals specs (`tests/manuals/`) import `test`/`expect` from the
  app's `fixtures/ui`. UI specs NEVER import `fixtures/api`.
- Test runs ALWAYS go through the app's npm scripts (`npm run <script> -w apps/<app>`). NEVER
  `npx playwright test`.

## Engineering rules

Before changing anything under `frameworks/web-automation/`, read `references/engineering-rules.md`
and `references/framework-architecture.md`. The rules broken most often:

- Strict OOP: varying behaviour is a method on a class, never a `switch`/`if` chain on a kind or
  type string. A new action, query, strategy or layer is a new class or table entry.
- Nothing hardcoded: env data through `requireEnv`, locators only in registries or page objects.
- Logging through `@void.01/advanced-logger` at the right level and category. NEVER `console.*`.
- Unit tests for every framework change (`npm run test:unit`).
- An ADR, this skill and `ARCHITECTURE.md` updated in the same change when layout or rules change.

## Screen style: element pages or page objects

- A new screen MUST be an element page (`apps/<app>/pages/elements/<area>/<Page>.ts`), created
  and filled by discovery. Specs act on it through `app.run()` / `app.read()`.
- A screen that already has a page object (`apps/<app>/pages/appPages/`) keeps it. NEVER mix
  both styles in one spec.
- The sign-in screen is ALWAYS a page object, `pages/appPages/LoginPage.ts`, implementing
  `LoginForm` (`@void-ts/web-automation/auth/LoginForm`): the framework's login flow drives it.

---

## Exploration workflow

Use when the engineer says "test this application" or names an app or URL with no ticket. Run
every step in order. Each step names its exact command.

1. **Scaffold the app.** Pick a kebab-case name and run `npm run new-app -- <name>`. It creates
   `apps/<name>/` from `templates/app/` and links the workspace. Rewrite the copied
   `apps/<name>/README.md` for this app (what it tests, a table of what it contains, its
   MUST/NEVER rules) and keep it current as files are added.
2. **Fill the environment and config.**
   1. `cp apps/<name>/env/env.dev.example apps/<name>/env/.env.dev`. Set `BASE_URL`. The engineer
      fills persona credentials; NEVER ask for or type a password.
   2. `apps/<name>/app.config.cjs`: one persona per user type, each with its own
      `emailVar`/`passwordVar`; add both keys to every `apps/<name>/env/env.*.example`. An app
      with no login: `personas: []`, `adhocSlots: []`, delete `tests/auth.setup.ts` and
      `pages/appPages/LoginPage.ts`, and skip steps 3 and 4.
3. **Capture the login.** `npm run codegen -w apps/<name>`. Record the sign-in form's
   locators (and the OTP screen, if any) into `apps/<name>/pages/appPages/LoginPage.ts`, which
   implements `LoginForm`. Set `LOGIN_PATH` (and `OTP_URL_PATTERN` if there is an OTP gate) in
   every env file. Write `#### flow: login` in `apps/<name>/docs/nav-map/_auth.md`.
4. **Save sessions.** `npm run auth -w apps/<name>`. It MUST pass before any further step.
5. **Map the screens.** For each screen in scope, one area at a time:
   1. Create the element page with discovery:
      `npm run locators:discover -w apps/<name> -- --url <path> --scaffold <Page> --dir <area> [--persona <persona>]`.
      For a screen reached only by clicks, call `discoverLocators(page, { scaffold: { name: '<Page>', dir: '<area>' } })`
      in a spec at that state, run that one test, then remove the call.
   2. Edit the generated page: rename to domain names, regroup, delete what no test needs.
   3. `npm run locators -w apps/<name> -- --prune`, then fill each `ambiguous`, `no match` or
      `skipped` key the report lists (lists, `{0}` templates, test ids). NEVER hand-write a value
      discovery produced or can produce.
6. **Write the nav map.** Per area: `apps/<name>/docs/nav-map/<area>.md` with one
   `#### flow: <outcome>` entry per path, `Status: unverified`, and its row in
   `apps/<name>/docs/nav-map.md`. Quirks go in `_environment.md`, endpoints in `_api.md`.
   Format: `references/nav-map-template.md`.
7. **Capture screen manuals.**
   1. Give every element `describedAs('<what it does for the user>')`.
   2. Create `apps/<name>/tests/manuals/screens.spec.ts`: one test per screen that brings it to
      the state worth documenting and calls
      `new ScreenManual(app).capture(<Page>, { screen: '<screen>', title: '<Title>' })`.
   3. `npm run manuals -w apps/<name>`.
   4. Link each screen from its area file under `## Screens` as
      `- [<Title>](screens/<screen>/page.md)`.
8. **Write the specs.** Per area: `apps/<name>/tests/ui/<area>.spec.ts` and, when the app has an
   API, `apps/<name>/tests/api/<area>.spec.ts`. Reusable action sequences go in
   `apps/<name>/helpers/<Area>Flows.ts`; API clients in `apps/<name>/helpers/`, taking a
   `request`. Replace or delete the template's examples (`tests/ui/home.spec.ts`,
   `tests/api/health.spec.ts`, `pages/appPages/HomePage.ts`, the `HOME_PATH`, `HEALTH_PATH` and
   `QA_SAMPLE_SEARCH_TERM` keys). Rules: `references/writing-specs.md`.
9. **Run them.** One test while debugging:
   `npm run test:fast -w apps/<name> -- <spec>:<line> --project=<project> --retries=0 --max-failures=1`.
   Then the whole app once: `npm run test -w apps/<name>`. Triage every failure (ticket step 8).
   Flip each flow a passing test uses to `verified`, citing the run record.
10. **Record verified commands.** `npm run commands -w apps/<name>`. Commit
    `apps/<name>/docs/run-commands.md` and `run-commands.json`.
11. **Pre-PR.** Ticket step 10.
12. **Hand off**: the areas mapped, the screens captured, the specs and their results, every
    blocked step and what it needs.

The rules of the ticket workflow apply here too: no inline locators, no fixed sleeps, no
hand-written locator discovery can produce, no weakened assertion, a blocked step reported and
never worked around.

---

## Ticket workflow

### 1. Gather the full ticket context

Fetch the issue with the Atlassian tools (`getJiraIssue`). Then walk the tree:

- **Epic**: find its children (`searchJiraIssuesUsingJql` with `parent = <KEY>`, and
  `"Epic Link" = <KEY>` for older links). Plan across the epic, run per story.
- **Story or Task**: fetch its subtasks and linked issues. A "blocks" or "relates to" link
  often carries a constraint the AC omits.
- **Always read the comments.** They carry what actually changed, earlier QA findings and scope
  cuts.
- A `## Notes` section is background, not a testable criterion.

State what you found before planning: "PROJ-123 is a story with 3 subtasks; subtask 2 is
back-end only, so it has no UI criteria." Name the app the ticket belongs to.

**Attachments.** If the description, AC or comments reference an attachment, design, mockup or
document, get it before planning. If it cannot be retrieved or rendered, stop and ask the
engineer to paste it: "AC2 references an attached mockup I can't open. Paste it in and I'll
continue." NEVER infer what a design shows.

**No proper acceptance criteria:**

1. Reconstruct candidate criteria from the description, comments, subtask titles and linked PR.
2. Present them labelled **inferred** and ask the engineer to confirm, correct or fill gaps.
3. Name each ambiguity explicitly ("the description says the status updates, but not which
   status field").
4. If nothing defensible can be reconstructed, say so and ask for the AC.

Once confirmed, ask whether to post the reconstructed AC to the ticket as a comment
(`addCommentToJiraIssue`). `references/acceptance-criteria-template.md` is the format product
is asked to use.

### 2. Build the test plan and get it confirmed

For each criterion, one or more scenarios, each with: persona, precondition (what data must
exist), action, observable outcome, and layer (API, UI or manual). Present it as a table and
get the engineer's confirmation before writing code.

Decide preconditions here using "Test data", "Environment data" and "Shared data writes" in
`references/writing-specs.md`. When the engineer asks to keep the plan, save it as
`apps/<app>/docs/test-plans/<TICKET>-<short-topic>.md` (`docs/test-plans.md`).

### 3. Search for existing coverage before writing anything new

Grep `apps/<app>/tests/` for the route, the nav-map flow name and key field labels. Decide,
and say which and why:

- **Extend an existing spec**: the default when the feature area has one.
- **Update an existing test**: when behaviour changed. Update the assertion; never leave the
  old one as a duplicate.
- **New spec file**: only for a new feature area.

If an existing test contradicts the ticket's AC, raise it: either the ticket is an unflagged
breaking change or the old test encoded a bug. NEVER silently overwrite it.

### 4. Pick the cheapest layer that proves the criterion

1. **API** (`tests/api/`): no browser. Anything that is "given this input, does the system
   store or return the right thing": status transitions, validation, permissions,
   calculations.
2. **UI** (`tests/ui/`): only criteria about the user journey: a field appears, a button is
   enabled, a tab shows for a role.
3. **Manual**: visual polish, exploratory paths, a real third-party system, email beyond a
   test-inbox check.

Say which criteria go to manual and why. An AC tagged `[manual-only: reason]` on the ticket is
manual; sanity-check the reason.

### 5. Resolve the click path from the nav map, and write back what you learn

1. Read `apps/<app>/docs/nav-map.md` (the index), then open only the area file under
   `apps/<app>/docs/nav-map/`, or grep that folder for `#### flow: <name>`, a route or a label.
   Read only the matching entry. NEVER read every sub-map. Quirks, login and endpoints are in
   `_environment.md`, `_auth.md`, `_api.md`. A screen's manual
   (`apps/<app>/docs/nav-map/screens/<screen>/page.md`) shows what is on it and each element's
   `#id`.
2. **Flow missing:** capture it with `npm run codegen -w apps/<app> -- --load-storage=<persona>`
   (or discovery, for an element page), and add the entry to the area file with
   `Status: unverified`. A new area gets its own file and a row in the index.
3. **Flow wrong:** fix the map in this session, not just the spec that broke.
4. After a test using the flow passes, set
   `Status: verified (<date>, <env>, docs/runs/<stamp>.json)`.
5. A screen link MUST be `screens/<screen>/page.md`, never `screens/<screen>.md`. Every relative
   link you write in a doc MUST resolve to an existing file; `npm run test:unit`
   (`frameworks/web-automation/tests/unit/docLinks.spec.ts`) fails otherwise. Run it after writing or
   moving any doc.
6. When an element has no accessible name and no test id, record it in the flow's Notes and
   raise it with the dev team.

Format and rules: `references/nav-map-template.md`. At the end of a session that touched the
map, tell the engineer to commit and push it.

### 6. Write the spec

Follow `references/writing-specs.md`. The rules that matter most:

- No locators in specs. Element pages: add the element to its page, `npm run locators -w
  apps/<app>`, fill the value with discovery (CLAUDE.md, "Element API"). Page objects: locators
  in the constructor.
- No fixed waits. Wait on a condition.
- Prefer data the test creates. A shared record comes from an env key through
  `apps/<app>/fixtures/envData.ts` (`requireEnv`), added to every `apps/<app>/env/env.*.example`.
- Every assertion can fail on the bug ("Assertions that can fail" in `writing-specs.md`).
- Reusable sequences go in `apps/<app>/helpers/`. Feature assertions stay in specs.
- Log through `@void.01/advanced-logger` (below).

#### Logging

Every line goes through `@void.01/advanced-logger`: specs, page objects, helpers, fixtures,
scripts. NEVER `console.*` or `process.stdout.write` (an architecture rule fails it). A module
with nothing to report (pure data or formatting) skips the import. Waits, cleanups and data
lookups log: `info.wait` and its outcome, `safely()` logs a failed cleanup (`error.failed`),
`requireEnv` logs the missing key (`error.validation`).

**Where `test` comes from.** Specs take `test` and `expect` from the app's `fixtures/ui` (UI and
manuals layers) or `fixtures/api` (API layer). Both are built on the logger's `test`, so
per-test tagging, banners and the log attached on failure come with them. NEVER merge the
logger's `test` in again.

**User actions.** Element pages log through `app.run()`; page objects through `this.ui`
(`PlaywrightHelper`), which logs each action at info under its own category, the locator at
debug, masks passwords, and logs the breadcrumb when `QA_BREADCRUMB_SELECTOR` is set. Pass
`{ label }` when a locator has no readable text. Log an action yourself only when `this.ui` has
no method for it, with the matching category:

| Kind | Use for | Methods |
|---|---|---|
| Interaction | anything `this.ui` does not cover | `click`, `hover`, `checkbox`, `toggle`, `dropdown`, `input`, `text`, `clear`, `key`, `upload`, `password` |
| Navigation | where the test went | `navigate`, `tab`, `frame`, `breadcrumb` |
| Observation | waiting, and what came back | `wait`, `search`, `result` |
| Verification | right before each assertion | `verifying` |
| Data | grid and table contents | `grid`, `table`, `row` |
| Outcome | how a step ended | `success`, `complete`, `resolved`, `failed`, `error`, `timeout`, `validation`, `fallback`, `skip` |

Plain `info.log` / `warn.log` only for narration that fits none of these.

**One event, one call: heading plus fields.**

```ts
info.success('Export downloaded', { records: 9507, rows: 9507, MB: 0.9, seconds: 35 });
error.failed('Export', fields('endpoint', '/api/orders/export', 'code', 500, 'message', msg));
warn.skip('Orders: the grid has no data, export skipped');
```

**Tables.** `info.table(rows, 'Title')` (title required) prints the table and writes it to
`logs/<date>/attachments/csv|json/`. Use it for grid contents and API result sets.

**Levels.** `info`: steps, outcomes, what each assertion checks. `warn`: off but not failing (a
retry, a fallback, an empty grid, a 429). `error`: the failure with details. `debug`:
high-volume detail (each poll, raw locators, payloads).

**Secrets.** Put values in fields, never in message text: fields are redacted by key
(`redactKeys` in `frameworks/web-automation/logger.config.ts`). NEVER log credentials, OTP codes, a raw
API response body or a whole object: log an allowlisted set of fields. A secret going into a
field `this.ui.fill` does not recognise as secret goes through `fillSecret(locator, value)`
(`@void-ts/web-automation/core/runtime/PlaywrightHelper`), with a comment saying why; NEVER a raw
`locator.fill()`.

**Long lines.** INFO lines over 500 characters (`infoLogsCharLimit`) are cut on the console.
Make it a tree or a table; NEVER raise the limit.

**Config.** Change logger options in `logger.config.ts`, or for one run with `VOID_LOG_*` env
vars (`VOID_LOG_LEVEL=debug`). NEVER call `configure()` in specs.

### 7. Run it

| Purpose | Command |
|---|---|
| One test, while debugging | `npm run test:fast -w apps/<app> -- <spec>:<line> --project=<project> --retries=0 --max-failures=1` |
| One spec, standard profile (default) | `npm run test -w apps/<app> -- <spec> --project=<project>` |
| Watch it (UI Mode) | `npm run test:watch -w apps/<app>` |
| Regression sweep | `npm run test:fast -w apps/<app>` |
| Serve the report | `npm run report -w apps/<app>` |

- `<spec>` is app-relative (`tests/ui/orders.spec.ts`). `<project>` is `<layer>:<persona>`
  (`ui:user`) or `<layer>` (`ui`) for an app with no personas. A manuals test uses
  `npm run manuals` in place of `npm run test:fast`.
- ALWAYS pass `--project` while debugging: without it every persona runs, each with its setup
  login.
- NEVER pass `--reporter`: it drops the HTML report and the run record.
- Use the standard profile unless the engineer asks otherwise. Ask about watching at most once,
  and only for a complex multi-step form or an unreproducible bug.
- NEVER commit an edit to `apps/<app>/env/settings.env`. Override one run in the shell:
  `npx cross-env TEST_ENV=staging npm run test -w apps/<app>`. Before every commit, if
  `git status` shows `settings.env` modified, say so and revert it with
  `git checkout -- apps/<app>/env/settings.env` unless the engineer confirms the change is for
  the whole team.

### 8. Triage every failure before reporting it

A red test is one of three things. Say which:

- **The feature is broken**: a bug. Draft repro steps for the Jira comment and attach the trace.
- **The test is wrong**: bad locator, wrong assertion, stale nav map. Fix it, and the map.
- **The environment is wrong**: expired session, missing data, mid-deploy. Fix setup, re-run.

Read the error message first. Open `error-context.md` only if the error does not explain the
failure, and search it.

NEVER make a test pass by weakening it: no loosened assertion, no added `skip`, no deleted case.
A confirmed product bug is `test.fixme('<KEY>: <reason>')`.

### 9. Record verified commands, hand off, write the coverage record

1. **Record verified commands** for every spec you touched, once its tests pass:
   `npm run commands -w apps/<app> -- <spec> [<spec>...]`. It runs each command and records only
   those that passed in `apps/<app>/docs/run-commands.md` and `run-commands.json`. A command
   that fails is removed: fix the test or report it, NEVER edit the files by hand. With a manual
   OTP gate every command pauses at login for the code; if the engineer cannot enter it, report
   the step as blocked.
2. **Hand off** with exactly this:

   ```
   Ticket: <KEY>: <summary>
   App: apps/<app>
   Ran against: <env> at <timestamp>

   | AC | Scenario | Layer | Result |
   |----|----------|-------|--------|

   Automated and passing: <n> of <m> criteria
   Failing (likely bugs): <list, with repro steps>
   Still needs manual testing: <list, with the reason for each>
   Report: npm run report -w apps/<app>
   Specs touched: <files, extended or new>
   Nav map: <flows added or updated; commit these>
   Run commands: apps/<app>/docs/run-commands.md
   ```

3. **Write the coverage record** `apps/<app>/docs/coverage/<TICKET>.json` (schema:
   `docs/coverage-records.md`), overwriting any existing one. Take the counts from the table.
   `tests[].file` is app-relative. Commit it with the session's changes.

### 10. Before you open or update a PR

Run after the last code change and after every merge from main. Fix what fails before pushing.

1. **Mechanical checks, all MUST pass:**

   ```bash
   npm run typecheck
   npm run locators:check
   npm run test:unit        # architecture rules, nav-map structure, doc links, READMEs
   npm run check            # after committing; add -- --body <file> when the PR body is not posted
   ```

   Fix every ERROR of `npm run check`. For each WARN you leave, say why in the PR.
   `npm run check -- --uses <repo-relative spec>` shows what a spec depends on.
2. **No inline locators, sleeps or console in added lines.** Each prints nothing:

   ```bash
   git diff origin/main -- 'apps/*/tests' | grep -E "^\+.*(page\.(goto|locator|getBy|keyboard|mouse)|getBy(Role|Label|Text|TestId)\(|waitForTimeout|console\.)"
   git diff origin/main -- 'apps/*/pages' 'apps/*/helpers' | grep -E "^\+.*(this\.page\.(keyboard|mouse|goto)|waitForTimeout|console\.)"
   git diff origin/main -- packages | grep -E "^\+.*(console\.|process\.std(out|err)\.write)"
   ```

3. **Docs resolve.** Every relative link in a doc you wrote or moved points at an existing file
   (`npm run test:unit` checks every app's `docs/` and `templates/app/docs/`). Screen links are
   `screens/<screen>/page.md`.
4. **READMEs are complete** (`frameworks/web-automation/tests/unit/readmes.spec.ts`, in
   `npm run test:unit`). A new package, framework folder, `core/` folder or app has a
   `README.md` (what it is for, a table of what it contains, its MUST/NEVER rules). Every file
   this PR adds, removes or renames is reflected in the README that lists it.
5. **Verified commands are current.** Every spec you changed was rerun with
   `npm run commands -w apps/<app> -- <spec>` after its last change, and both
   `docs/run-commands.*` files are committed.
6. **The three judgement items** (`references/pre-pr-self-review.md`): the run evidence covers
   every env and persona the PR claims, with nothing changed since; the coverage record matches
   step 9's rule for "automated"; changed shared code ran where it is used.
7. **The words match the code.** Re-read the PR body, spec headers and changed doc comments
   against `git diff origin/main --stat`: test counts (`auth.setup` is not a test), the fixme
   list, env keys, shared-data changes, the env of each run.
8. **Framework changes meet the engineering rules** (`references/engineering-rules.md`, "Every
   change") when the PR touches `frameworks/web-automation/`.

Report the eight answers to the engineer before the PR goes up.

### 11. Re-test in the same session after a fix

1. Re-read the Jira comments for what changed.
2. Add a scenario if the fix revealed a gap.
3. Re-run and diff against the previous result.
4. Name any test that went green without a code change: flakiness or environment drift.
5. Rerun `npm run commands -w apps/<app> -- <spec>` for every spec you changed.

---

## App-specific rules

Domain rules of each application: facts that, if gotten wrong, produce tests that look right
and assert nonsense. Add a `### <app>` subsection per app as you learn them. These hold for
every app:

- **Post-login landing may vary.** Assert only that login left the login page, then navigate
  to the route under test.
- **Status fields that look alike are asserted separately.** NEVER treat one as a proxy for
  another.
- **A super-admin is not a substitute persona.** Use it only for criteria about admin behaviour.
- **No real customer data.** Test data comes from
  `@void-ts/web-automation/utils/generators/fakerUtils`; email goes to a catch-all test inbox.

### saucedemo

- Public demo accounts, no personas: specs sign in through `ShopFlows` with the account from
  `env/.env.dev`.

## Credentials

NEVER ask for, accept or write down a password in the conversation. If an engineer offers one,
decline and point at the ad-hoc login: `npm run auth:adhoc -w apps/<app>`. The engineer signs in
in a real browser and only the session is saved to
`apps/<app>/playwright/.auth/<TEST_ENV>/adhoc.json`; specs then run with `--project=<layer>:adhoc`.
Standing persona credentials live only in each engineer's local `apps/<app>/env/.env.<TEST_ENV>`
and in CI's `ENV_FILE` secret.

## Reference files

| File | Read |
|---|---|
| `references/setup.md` | when the "Before you start" check fails, or when adding an app or environment |
| `references/writing-specs.md` | at step 2 (data sections) and in full at step 6 and exploration step 8 |
| `references/nav-map-template.md` | when creating the map, adding a flow or screen, or marking one verified |
| `references/pre-pr-self-review.md` | at step 10 |
| `references/engineering-rules.md` | before any framework change, and at step 10 |
| `references/framework-architecture.md` | before adding a file under `frameworks/web-automation/` |
| `references/playwright-capabilities.md` | when someone asks to change how runs behave |
| `references/acceptance-criteria-template.md` | when a ticket's AC is too thin |
| `docs/coverage-records.md` | before writing a coverage record |
| `docs/element-api.md` | before declaring or changing an element page |
| `docs/decisions/` | before arguing with a rule; add an ADR for a new decision |
| `ARCHITECTURE.md` | the section you need, never the whole file |
