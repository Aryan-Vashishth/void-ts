# void-ts

An app-agnostic Playwright + TypeScript QA platform driven by Claude Code. One repository
tests several applications: each lives in its own package under `apps/`, on a shared framework
in `frameworks/web-automation/`. Give Claude a Jira ticket key and the `qa-playwright` skill reads the
ticket, proposes a test plan for you to confirm, extends existing coverage, picks the cheapest
layer (API, UI or manual) per criterion, resolves click paths from the app's nav map, writes and
runs the specs, records verified run commands, and hands back a coverage table plus a coverage
record. Give it an application with no ticket and it explores it: scaffolds the app, maps its
screens, generates screen manuals and writes the first specs.

Tests run against an already-deployed environment. Nothing here builds, starts or seeds an
application.

## Quick start

Requirements: Node 20+.

```bash
npm ci
npx playwright install chromium

# the working example app (a public demo shop; its example values are real)
cp apps/saucedemo/env/env.dev.example apps/saucedemo/env/.env.dev
npm run test -w apps/saucedemo
```

To add your own application: `npm run new-app -- <name>`, then follow the "Exploration
workflow" in `.claude/skills/qa-playwright/SKILL.md`.

## Driving it with Claude Code

Open this repository in Claude Code and say what to test:

| You want | Say |
|---|---|
| Test a ticket | `Test PROJ-123` |
| Just the plan | `What's the test plan for PROJ-123?` |
| API coverage only | `Test PROJ-123, API tests only` |
| Re-test after a fix | `Dev pushed the fix for PROJ-123. Run it again.` |
| Start on a new application | `Test this application: https://orders.example.com` |

Keep one Claude Code session per ticket, start to finish. Claude never asks for passwords:
one-off accounts are captured with `npm run auth:adhoc -w apps/<app>`, which saves only the
session. Reading tickets needs the Atlassian (Jira) MCP connector.

## Layout

```
frameworks/web-automation/            @void-ts/web-automation: element API, runtime, config, auth, fixtures,
                               tooling (the `void` CLI), unit tests
apps/<app>/                    one application under test (its own package, env, pages, tests, docs)
apps/saucedemo/                the working example app
templates/app/                 the skeleton `npm run new-app -- <name>` copies
docs/decisions/                architecture decision records
docs/element-api.md            the element API
docs/coverage-records.md       the per-ticket coverage record schema
docs/test-plans.md             where confirmed test plans are kept
.claude/skills/qa-playwright/  the workflow skill and its references
.github/workflows/e2e.yml      CI: framework checks on every PR, e2e for one app on demand
```

## Commands

The full table is in `CLAUDE.md`. The ones you use daily:

| Command | What it does |
|---|---|
| `npm run test -w apps/<app>` | The app's tests, standard profile |
| `npm run test:watch -w apps/<app>` | Playwright UI Mode |
| `npm run auth -w apps/<app>` | Log every persona in, save sessions |
| `npm run report -w apps/<app>` | Serve the last HTML report |
| `npm run commands -w apps/<app> -- <spec>` | Verify and record per-test run commands |
| `npm run check` | Pre-PR checks against `origin/main` |

## Further reading

- `CLAUDE.md`: working rules for Claude Code in this repository.
- `ARCHITECTURE.md`: how apps, layers, config, auth, logging and records fit together.
- `.claude/skills/qa-playwright/references/`: setup, spec conventions, nav-map format, pre-PR
  review, engineering rules.
