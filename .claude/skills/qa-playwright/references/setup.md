# Setup and runbook

Two audiences. **Part A** is done once by whoever owns the test repo. **Part B** is what
each QA engineer does on their machine, once. **Part C** is the daily loop.

---

## Part A: one-time, repo owner

### A1. Where the tests live

**A dedicated test repo**, this one. Three reasons:

1. **The suite often spans several app repos.** A test that submits a form through the UI
   and then verifies it via the API cannot live inside one front-end or back-end repo.
2. **QA's machine needs Node and nothing else.** The moment QA has to stand up the app
   locally, one bottleneck has been replaced with a bigger one.
3. **Test commits stay out of app PRs.** Otherwise every test tweak lands on a feature branch
   and runs into review queues that have nothing to do with testing.

Trade-off, stated honestly: tests in a separate repo can drift from the app, because a PR that
changes the UI does not touch the test repo. Two mitigations: the nav map gives one place to
fix a changed path, and running the suite in CI against the QA environment after each deploy
catches drift within hours instead of at the next sprint.

### A2. Adapt the framework to your app

This repo is the starter. To point it at a new application:

| Edit | What to set |
|---|---|
| `env/env.dev.example`, `env/env.staging.example` | `BASE_URL`, `LOGIN_PATH` (default `/login`), persona credential keys, optional OTP keys. One template per environment; add or rename as needed. |
| `scripts/personas.cjs` | the roles. Ships with `user` (`QA_USER_EMAIL`/`QA_USER_PASSWORD`) and `admin` (`QA_ADMIN_EMAIL`/`QA_ADMIN_PASSWORD`). |
| `pages/appPages/LoginPage.ts` | the login form's locators (email, password, submit, OTP field). |
| `utils/otp/otpFetcher.ts` | only if you want automatic OTP; ships with a Mailsac provider. |
| `.claude/skills/qa-playwright/SKILL.md` | the "App-specific rules" section. |
| `docs/nav-map/_environment.md`, `docs/nav-map/_auth.md` | the environment quirks and how login works; then one `docs/nav-map/<area>.md` per app area as you capture flows, each listed in the `docs/nav-map.md` index. |

### A3. Create the persona accounts

A **persona** is the role (a standard user, an admin); a **test account** is the credential
instance. One persona can need several accounts once attributes matter (a plan tier, a
permission set), which is where the negative cases live.

Treat the set as infrastructure: one account per role, fixed. Nobody deletes or repurposes
them. Add more when a test needs an attribute combination none cover, and name them by the
attribute, not the person (`user-readonly`, `user-trial`).

Use a catch-all test mail domain (for example Mailsac) for their addresses so any mail a test
triggers is retrievable.

**Super-admin.** Keep an admin persona, but use it only for criteria genuinely about admin
behaviour. Testing user-facing behaviour as a super-admin frequently bypasses the permission
and visibility logic under test, so it passes where a real user would fail.

Individual engineers can keep their own sandbox users for manual exploration. Those must
never appear in an automated spec: a test that depends on one person's user is not portable.

### A4. Share the credentials

Put the persona credentials wherever your team already keeps shared secrets. **Not** in the
repo, and not pasted in chat where they scroll away. Every engineer's
`env/.env.<TEST_ENV>` holds the same values, so a spec behaves identically for everyone and
moves to CI later with no changes.

`.gitignore` already covers `env/.env.*`, `env/secrets.env`, `playwright/.auth/`,
`playwright-report/`, `test-results/` and `logs/`. Sessions and credentials never get
committed. `env/env.<env>.example` files are the tracked templates; `env/settings.env` is
committed and shared (see "Environment and run profiles" below).

For a ticket needing an account that is not in the standing set, **do not have anyone type a
password into a Claude Code chat.** It lands in the transcript. Use the ad-hoc login:

```bash
npm run auth:adhoc
```

That opens a real browser via codegen. The engineer signs in themselves, closes the window,
and Playwright saves only the session to `playwright/.auth/<TEST_ENV>/adhoc.json`. Specs then
run with `--project=adhoc`. Sessions expire, so this is a per-day action. If an account is
needed every sprint, promote it into the standing set.

---

## Part B: one-time, each engineer

Requirements: Node 20 or newer, and Claude Code.

```bash
git clone <repo-url> && cd <repo>
npm ci
npx playwright install chromium

cp env/env.dev.example env/.env.dev
# fill BASE_URL and at least one persona's credentials

# Optional, enables automatic OTP: cp env/secrets.env.example env/secrets.env, then set MAILSAC_API_KEY.

npm run auth                          # logs each persona in, saves sessions
npx playwright test --project=user    # smoke check
```

`dev` is `TEST_ENV`'s default: leave `TEST_ENV` unset and every command works unchanged. If
the last two commands pass, you are done.

---

## Part C: the daily loop

**One session per ticket, one engineer, start to finish.** Open a Claude Code session in the
test repo, work the ticket through plan, write, run, dev fix, re-run, close, and end the
session when the ticket closes.

```
Test PROJ-123
```

That is enough: the skill triggers on a ticket key plus a testing verb. What happens:

1. Pulls the ticket from Jira, walks subtasks and links, reads the comments
2. Fetches any attachments the AC reference, and asks you to paste anything it cannot open
3. Proposes a test plan: **check this before saying go**, it is the cheapest place to catch a
   misread
4. Searches for existing specs covering the area and extends them rather than duplicating
5. Writes or updates the spec, using the nav map (`docs/nav-map.md` index, then the area's sub-map) for click paths, and writes any newly
   captured path back into the map
6. Runs it against the configured environment
7. Serves the HTML report on localhost and hands you a coverage table

Then you open the report, review traces on anything red, and do the manual work the table
flagged. For an **epic**, it plans across the whole epic and runs per story.

### After a dev fix, same session

```
Dev pushed the fix for PROJ-123. Run it again.
```

It re-reads the Jira comments, adds a scenario if the fix exposed a gap, re-runs, and diffs
against the previous result.

### If the session gets long

Before context fills, tell it to write everything durable back to the repo (specs, nav map
entries, a note on the ticket), then start a fresh session and pick up.

### Environment and run profiles

Two independent dimensions: `TEST_ENV` picks **where** tests run (default `dev`; loads
`env/.env.<TEST_ENV>` and namespaces storage state under `playwright/.auth/<TEST_ENV>/`),
`QA_PROFILE` picks **how** they run.

To run once against a different environment or with a different knob, set it in the shell:

```bash
npx cross-env TEST_ENV=staging npm test
npx cross-env QA_BROWSER=edge npm test
```

`cross-env` works the same in bash, PowerShell and cmd.exe; a raw `TEST_ENV=... cmd` prefix
only works in a POSIX shell. In PowerShell, `$env:TEST_ENV="staging"` persists for the rest
of the window until `Remove-Item Env:TEST_ENV`; the `cross-env` form applies to one command
only.

#### `env/settings.env`

A committed, shared file holding what the team is working against right now: `TEST_ENV`,
`QA_PROFILE`, `QA_BROWSER` (`chromium` | `chrome` | `edge`) and `QA_SLOWMO` (ms).

**Precedence: shell value first, then `env/settings.env`, then the built-in default
(`dev`).** Nothing in the suite writes to this file. Every config load logs which value
applied (`[env] TEST_ENV=dev (from shell | env/settings.env | default)`), and warns when a
shell value overrides a different file value. Never commit a casual edit to it.

`TEST_ENV` values must match `^[a-z0-9-]+$`. **`prod` and `production` are refused** at config
load: production targets are blocked outright.

A new `TEST_ENV` needs its own `env/.env.<env>` (copied from an example) and a fresh
`npm run auth`, since `playwright/.auth/<env>/` starts empty.

#### OTP

If the app shows a one-time-passcode screen after login, set `OTP_URL_PATTERN` (a regex
matching the OTP page URL) in `env/.env.<TEST_ENV>`. Unset means no OTP gate.

- **`OTP_MODE=manual`**: the setup browser (always headed) pauses with `page.pause()`; type the
  code, click verify, then Resume in the Inspector.
- **`OTP_MODE=auto`**: `utils/otp/otpFetcher.ts` polls the persona's inbox (Mailsac provider,
  needs `MAILSAC_API_KEY` in `env/secrets.env`) for a code sent after the login submit.

Every run logs which mode was chosen. **CI never pauses**: a manual OTP gate under `CI`
fails fast instead of hanging.

### Run profiles

Default profile is **standard**: headless, traces on for every test, video on failure. The
skill uses it without asking.

| You want | Command |
|---|---|
| Watch it happen, step through it | `npm run test:watch` (UI Mode) |
| Record a flow for the nav map | `npm run codegen -- --load-storage=<persona>` |
| A visible browser window, slowed down | `npm run test:headed` |
| Normal ticket testing | `npm test` |
| Fast full regression sweep | `npm run test:fast` |

UI Mode is the better answer for "I want to see what's being tested": you can stop, scrub
back, and inspect the DOM at any step. Full option set:
`references/playwright-capabilities.md`.

### Useful phrasings

| You want | Say |
|---|---|
| Full run for a ticket | `Test PROJ-123` |
| Plan an epic | `Plan testing for PROJ-100 and its stories` |
| API coverage only | `Test PROJ-123, API tests only` |
| Just the plan, no code yet | `What's the test plan for PROJ-123?` |
| Watch it run | `Test PROJ-123 and let me watch it` |
| Capture a new path | `Add a nav map flow for the settings page` |
| Old ticket, no AC | `Test PROJ-45, there's no AC, work from the description` |
| Check what is missing | `What acceptance criteria on PROJ-123 can't be automated?` |

### Commands worth knowing

```bash
npm test -- --project=admin          # one persona
npm run test:api                     # API tests only
npm run test:smoke                   # @smoke-tagged subset
npm run report                       # serve the last HTML report
npm run codegen                      # record a new flow for the nav map
npm run auth                         # refresh expired persona sessions
npm run auth:adhoc                   # log in as a one-off account, by hand
npm run debug                        # step through a failing test
npm run dashboard                    # build the QA dashboard
npm run check                        # pre-PR checks against origin/main
npx playwright show-trace test-results-archive/<stamp>/<test-folder>/trace.zip  # an old failure's trace
```

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Every test fails at login | Saved sessions expired | `npm run auth` |
| One test fails, passed yesterday | Shared data changed under it | The test asserts on a pre-existing row. Make it create its own data. |
| Selector not found | Markup changed | Update the nav map, not the individual spec. Ask devs for a `data-testid`. |
| Whole suite red at once | Environment mid-deploy or down | Check the environment, then re-run |
| Passes locally, fails for a colleague | Test depends on a personal sandbox user | Move it to a shared persona |
| `npm run report` shows an empty report | The last command was `--list` (a dry run) | Playwright regenerates the report on `--list`. Rerun the real test. |

---

## What this does not cover

- **Anything needing a real third-party system on the other end.** Live integration
  handshakes still need manual verification.
- **Load and performance testing.** Different tooling.
- **Visual and design review.** Playwright can screenshot-diff, but judging whether something
  looks right is human work.
- **Exploratory testing.** Automating regression is meant to buy time for this.

## Training the team

Three things, maybe half a day total.

1. **The nav map is where paths live.** If a flow is missing, capture it, mark it
   `unverified`, commit it. If a flow is broken, fix the map, not just the spec that failed.
2. **Reading a trace.** Open the report, click the failed test, scrub the timeline, inspect the
   DOM before and after the failing step.
3. **The plan step is a checkpoint, not a formality.** A misread caught there costs a minute;
   caught after the spec is written and run, it costs an hour.

What does **not** need teaching: Playwright syntax. QA reads the plan, reviews the traces, and
judges the result.

## Realistic expectations

The first ticket through a feature area will be **slower** than testing it by hand. The nav map
and the persona accounts are the investment, paid back over the next few tickets in the same
area. The larger payoff is that coverage accumulates sprint over sprint instead of being
rewritten.
