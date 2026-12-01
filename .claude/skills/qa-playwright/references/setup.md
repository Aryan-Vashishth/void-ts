# Setup and runbook

**Part A**: once per repository owner. **Part B**: once per engineer. **Part C**: adding an app
or an environment. **Part D**: the daily loop. All commands run from the repository root.

---

## Part A: repository owner

### A1. Where the tests live

In this dedicated test repository, one package per application under test (`apps/<app>/`).

1. A suite often spans several app repositories (submit through the UI, verify through the API).
2. QA needs Node and nothing else; no app runs locally.
3. Test commits stay out of app PRs.

The cost: tests can drift from the app, because a UI change does not touch this repository. The
nav map is the one place to fix a changed path, and the `e2e` CI job run after each deploy
catches drift within hours.

### A2. Persona accounts

A **persona** is a role (a standard user, an admin); a **test account** is its credential.

- One account per role, fixed. Nobody deletes or repurposes them. Name added ones by attribute
  (`user-readonly`, `user-trial`), never by person.
- Addresses on a catch-all test mail domain (Mailsac) so any mail a test triggers is
  retrievable.
- Keep an admin persona only for criteria about admin behaviour.
- A personal sandbox user NEVER appears in an automated spec.

### A3. Credentials

- Persona credentials live in the team's shared secret store and each engineer's local
  `apps/<app>/env/.env.<TEST_ENV>`. NEVER in the repository, NEVER in chat.
- `.gitignore` covers `env/.env.*`, `env/secrets.env`, `playwright/.auth/`, `playwright-report/`,
  `test-results/`, `test-results-archive/` and `logs/` at any depth.
- A one-off account is captured by the engineer with `npm run auth:adhoc -w apps/<app>`: they
  sign in in a real browser and only the session is saved to
  `apps/<app>/playwright/.auth/<TEST_ENV>/adhoc.json`. Specs then run with
  `--project=<layer>:adhoc`. Sessions expire: repeat daily. An account needed every sprint
  becomes a persona.

### A4. CI

`.github/workflows/e2e.yml`:

1. The `framework` job runs on every push to `main` and every pull request. Nothing to configure.
2. For the `e2e` job, create a GitHub Environment named `<app>-<test_env>` (e.g.
   `saucedemo-dev`) with the secret `ENV_FILE` = the full contents of
   `apps/<app>/env/.env.<test_env>`. Add `SECRETS_FILE` = the contents of
   `apps/<app>/env/secrets.env` when the app uses automatic OTP.
3. Run it from the Actions tab (workflow_dispatch) with inputs `app`, `test_env` and an optional
   `grep`.
4. If the environment restricts by IP, point the job's `runs-on` at a self-hosted runner.

`.github/workflows/saucedemo.yml` runs the example app (tests and screen manuals) on every push
to `main` and every pull request. Nothing to configure: SauceDemo's env example holds its public
demo account.

---

## Part B: each engineer, once

Requirements: Node 20+, Claude Code, and the Atlassian (Jira) MCP connector for tickets.

```bash
git clone <repo-url> && cd <repo>
npm ci
npx playwright install chromium
```

Then, per app you work on:

1. `cp apps/<app>/env/env.dev.example apps/<app>/env/.env.dev` and fill `BASE_URL` and your
   persona credentials from the secret store.
2. Automatic OTP only: `cp apps/<app>/env/secrets.env.example apps/<app>/env/secrets.env` and
   set `MAILSAC_API_KEY`.
3. App with personas: `npm run auth -w apps/<app>`.
4. `npm run test:smoke -w apps/<app>`. When it passes, you are set up.

---

## Part C: adding an app or an environment

**A new app:** follow the "Exploration workflow" in `SKILL.md`. It starts with
`npm run new-app -- <name>` and covers env, `app.config.cjs`, `LoginPage`, sessions, element
pages, nav map, screen manuals, specs and verified commands.

**A new environment for an app:**

1. Create `apps/<app>/env/env.<name>.example` with exactly the keys of the existing example
   files (`npm run check` enforces it), and commit it.
2. `cp apps/<app>/env/env.<name>.example apps/<app>/env/.env.<name>` and fill it.
3. `npx cross-env TEST_ENV=<name> npm run auth -w apps/<app>` (its `playwright/.auth/<name>/`
   starts empty).
4. Create the GitHub Environment `<app>-<name>` (A4).

### Environment and run settings

`TEST_ENV` picks where tests run; `QA_PROFILE` picks how.

- Precedence: the shell, then `apps/<app>/env/settings.env` (committed, shared), then `dev`.
  Every run logs which applied (`[env] TEST_ENV=dev (...)`) and warns when the shell overrides
  the file.
- `TEST_ENV` must match `^[a-z0-9-]+$`. `prod` and `production` are refused.
- One-off override, in every shell: `npx cross-env TEST_ENV=staging npm run test -w apps/<app>`,
  `npx cross-env QA_BROWSER=edge npm run test -w apps/<app>`.
- NEVER commit an edit to `settings.env`. Revert a local one:
  `git checkout -- apps/<app>/env/settings.env`.

### OTP

If the app shows a one-time-code screen after login, set `OTP_URL_PATTERN` (a regex matching
its URL) in every env file of the app. Unset means no OTP gate.

| `OTP_MODE` | Behaviour |
|---|---|
| `manual` | The setup browser (always headed) pauses: type the code, verify, click Resume in the Inspector |
| `auto` | Polls Mailsac (`MAILSAC_API_KEY` in `env/secrets.env`) for a code sent after the submit |
| unset | `auto` when `MAILSAC_API_KEY` is set, else `manual` |

Under `CI` a manual gate fails instead of hanging.

---

## Part D: the daily loop

One Claude Code session per ticket, one engineer, start to finish. Open the session in this
repository and say `Test PROJ-123`. The skill gathers the ticket, proposes a plan (check it
before saying go), extends existing specs, runs them, records verified commands and hands back a
coverage table. Open the report (`npm run report -w apps/<app>`), review traces on anything red,
and do the manual work the table lists. After a dev fix, in the same session:
`Dev pushed the fix for PROJ-123. Run it again.`

| You want | Say |
|---|---|
| Full run for a ticket | `Test PROJ-123` |
| Plan an epic | `Plan testing for PROJ-100 and its stories` |
| API coverage only | `Test PROJ-123, API tests only` |
| Just the plan | `What's the test plan for PROJ-123?` |
| Watch it run | `Test PROJ-123 and let me watch it` |
| Capture a new path | `Add a nav map flow for the settings page in apps/<app>` |
| Start on a new application | `Test this application: <URL>` |

### Run profiles

| You want | Command |
|---|---|
| Normal ticket testing (standard) | `npm run test -w apps/<app>` |
| Watch it, step through it (UI Mode) | `npm run test:watch -w apps/<app>` |
| A visible browser, slowed down | `npm run test:headed -w apps/<app>` |
| Regression sweep (fast) | `npm run test:fast -w apps/<app>` |
| Record a flow | `npm run codegen -w apps/<app> -- --load-storage=<persona>` |
| Rerun one test | its block in `apps/<app>/docs/run-commands.md` |
| An archived failure's trace | `npx playwright show-trace apps/<app>/test-results-archive/<stamp>/<test-folder>/trace.zip` |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Every test fails at login | Saved sessions expired | `npm run auth -w apps/<app>` |
| `The working directory is on d: but the framework resolves to D:` | A run bypassed the app's npm scripts | Run through `npm run <script> -w apps/<app>` |
| `No application found` | A `void` command ran outside an app folder | Run it as `npm run <script> -w apps/<app>` |
| `BASE_URL is not set in apps/<app>/env/.env.<env>` | No env file for that `TEST_ENV` | Copy the example file and fill it |
| One test fails, passed yesterday | Shared data changed under it | The test asserts on a pre-existing row: make it create its own data |
| Locator not found | Markup changed | Rerun discovery or update the page object, fix the nav map, ask devs for a `data-testid` |
| Whole suite red at once | Environment mid-deploy or down | Check the environment, then re-run |
| `npm run report` shows an empty report | The last command was a `--list` dry run | Rerun the real test |

## What this does not cover

Live third-party integrations, load and performance testing, visual design review, exploratory
testing. Automating regression buys time for these.

## Expectations

The first ticket through a feature area is slower than testing it by hand: the nav map, element
pages and persona accounts are the investment, paid back over the next tickets in that area.
