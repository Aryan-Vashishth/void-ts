# 0016. One package per application under test

**Status:** Accepted (2026-12-01). Framework location and name superseded by 0021. Supersedes the repository-root paths in 0010 (offline unit
tests now run from the framework package) and 0014 (the nav map now lives inside each app).

## Context
One repository must test several applications. With one root `env/`, `pages/`, `tests/` and
`docs/nav-map/`, every app's personas, locators, flows and run records mix, and a helper written
for one app silently becomes available to all of them.

## Decision
- npm workspaces. `packages/framework/` is the framework package, `@void-ts/framework`.
  `apps/<app>/` is one package per application under test, `@apps/<app>`.
  `templates/app/` is the skeleton `npm run new-app -- <name>` copies; it is never run.
- Each app owns everything app-specific: `app.config.cjs` (name, personas), `env/`, `pages/`
  (elements, locators, page objects), `fixtures/`, `helpers/`, `tests/`, and `docs/` (nav map,
  screens, coverage, test plans, run records, run commands). Its `playwright.config.ts` is
  `defineAppConfig({ root: __dirname })`.
- `AppContext` (`packages/framework/core/app/AppContext.cjs`) is the only code that knows an
  app's layout. Every app path in the framework comes from it.
- An app imports the framework only by package name (`@void-ts/framework/...`), never by relative
  path, and never imports another app. The framework never imports an app.
- Every test run goes through `void test` (the app's npm scripts). It aligns the Windows
  drive-letter case with the framework link, which otherwise loads `@playwright/test` twice.
- CI: a `framework` job on every pull request (offline), and an `e2e` job per app on demand,
  with the app's env file taken verbatim from the `ENV_FILE` secret of the GitHub Environment
  `<app>-<test_env>`.

Enforced by `packages/framework/tests/unit/architecture.spec.ts` (imports) and
`defineAppConfig` (drive-letter case).

## Consequences
Each app runs, reports, records and fails on its own. Adding an app is `npm run new-app`; it
needs no framework change. Framework changes affect every app, so `npm run check` treats a
framework change as used by every app's specs.
