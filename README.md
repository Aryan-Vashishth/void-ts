# void-ts

An app-agnostic Playwright + TypeScript QA framework built to be driven by Claude Code. Give
Claude a Jira ticket key and the bundled `qa-playwright` skill takes it from there: it reads
the ticket and its comments, proposes a test plan for you to confirm, searches for existing
coverage to extend, picks the cheapest layer (API, UI or manual) per criterion, resolves click
paths from a committed nav map (and writes back what it learns), writes Page Object Model
specs, runs them, triages failures (bug, wrong test, or wrong environment), and hands back a
coverage table plus a `docs/coverage/<TICKET>.json` record. `npm run check` then holds the
branch to the same rules reviewers apply.

Tests run against an already-deployed environment. Nothing here builds, starts or seeds the
application.

## Quick start

Requirements: Node 20+.

```bash
npm ci
npx playwright install chromium

cp env/env.dev.example env/.env.dev
# fill BASE_URL and one persona's credentials (QA_USER_EMAIL / QA_USER_PASSWORD)

npm run auth     # logs each configured persona in, saves the session
npm test
```

Before the first real run against your app, adjust the login page object and personas; see
"Adapting to a new app" in `CLAUDE.md`.

## Driving it with Claude Code

Open this repo in Claude Code and give it a ticket:

```
Test PROJ-123
```

Other useful phrasings: `What's the test plan for PROJ-123?`, `Test PROJ-123, API tests only`,
`Dev pushed the fix for PROJ-123. Run it again.`, `Add a nav map flow for the settings page`.
Keep one Claude Code session per ticket, start to finish, so tests get maintained rather than
rewritten. Claude never asks for passwords: one-off accounts are captured with
`npm run auth:adhoc`, which saves only the session.

The Atlassian (Jira) MCP connector must be available to Claude Code for it to read tickets.

## Layout

```
.claude/skills/qa-playwright/   the workflow skill and its references
playwright.config.ts            env bootstrap, run profiles, persona projects, reporters
env/                            settings.env (committed), env.<env>.example (templates),
                                .env.<env> and secrets.env (gitignored)
scripts/                        env.cjs, personas.cjs, codegen, run-recorder, pr-check, dashboard
tests/                          auth.setup.ts, ui/*.spec.ts, api/*.spec.ts
pages/                          BasePage.ts, appPages/ (page objects)
fixtures/                       pageFixtures.ts (test/expect), envData.ts (requireEnv)
core/                           elements, actions, locators (registry, discovery), runtime (VoidApp, PlaywrightHelper)
utils/                          helpers (ariaSnapshot, safely), wait, timeouts,
                                generators (Faker), auth, otp
docs/nav-map.md                 nav map index: one row per area sub-map
docs/nav-map/                   per-area flows (unverified/verified), _environment, _auth, _api,
                                screens/ (generated screen manuals)
docs/decisions/                 architecture decision records
docs/coverage/<TICKET>.json     per-ticket AC coverage records
docs/runs/<stamp>.json          one record per test run
docs/test-plans/                optional confirmed test plans
```

## Commands

| Command | What it does |
|---|---|
| `npm test` | standard profile: headless, traces on, video on failure |
| `npm run test:watch` | UI Mode |
| `npm run test:headed` | visible browser, slowed by `QA_SLOWMO` |
| `npm run test:fast` | sweep profile: traces on failure only |
| `npm run test:api` | API specs only |
| `npm run test:smoke` | `@smoke`-tagged subset |
| `npm run auth` | log every persona in fresh and save sessions |
| `npm run auth:adhoc` | capture a one-off login by hand (session only) |
| `npm run codegen -- --load-storage=<persona>` | record a flow for the nav map |
| `npm run report` | serve the last HTML report |
| `npm run debug` | Playwright Inspector |
| `npm run dashboard` | build the QA dashboard from coverage and run records |
| `npm run check` | pre-PR checks against `origin/main` |

`TEST_ENV` picks the environment (default `dev`; `prod`/`production` are blocked) and
`QA_PROFILE` the run profile. Override per run in the shell:
`npx cross-env TEST_ENV=staging npm test`.

## Further reading

- `CLAUDE.md`: working rules for Claude Code in this repo.
- `ARCHITECTURE.md`: how config, auth, projects, logging and records fit together.
- `.claude/skills/qa-playwright/references/`: setup, spec conventions, nav-map format,
  pre-PR review, AC template.
