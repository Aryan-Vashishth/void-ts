# Changelog

Every notable change to VOID-ts. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/). The version is the root
`package.json` `version`; the framework package carries the same one.

Each entry links the decision record (`docs/decisions/NNNN`) that explains it. A change that
alters how the platform is used MUST add a line here in the same commit, under `Unreleased`.

## [Unreleased]

### Added
- **SauceDemo workflow** (`.github/workflows/saucedemo.yml`): the example app's tests and screen
  manuals on every push to `main` and every pull request, with a README badge.

## [0.1.0] - 2026-12-01

First release.

### Added
- **The `qa-playwright` workflow for Claude Code and ChatGPT Codex** (`CLAUDE.md`,
  `AGENTS.md`): a Jira ticket to a confirmed test plan, specs, verified run commands and a
  coverage record; "test this application" scaffolds, maps, documents and tests a new app.
- **One package per application** (`apps/<app>/`) on a shared framework,
  `frameworks/web-automation/` (`@void-ts/web-automation`); `npm run new-app` scaffolds an app
  from `templates/app/`. 0016, 0021.
- **Isolated test layers**: `ui`, `api` (never a browser) and `manuals` (opt-in), one Playwright
  project per layer and persona. 0017.
- **Element API.** Pages as typed element trees (`definePage`, capability factories); actions,
  queries and flows as values run through one path (`app.run`, `app.read`), navigation included;
  capability and parameter mistakes are compile errors. New screens are element pages; only
  the sign-in screen is a page object. 0004, 0005, 0006, 0020.
- **Locator registry** per page (`locators.properties` to `locators.json`, `npm run locators`
  with `--prune`, `--print`, `--check`). Comments above a key survive a sync; an unknown value
  prefix is an error, never silently CSS. 0007, 0011.
- **Locator discovery**: registry values generated from a page's accessibility tree and verified
  unique on the live page (`npm run locators:discover`, fill or scaffold). Saved snapshots are
  masked: no password reaches a report. 0009.
- **Screen manuals**: annotated screenshots with `#id` callouts and a `page.md` per screen,
  generated from `describedAs()` (`npm run manuals`). 0015, 0019.
- **Verified run commands**: `npm run commands` records, per test, a copy-paste command it ran
  and saw pass (`docs/run-commands.md`). 0018.
- **Nav map** per app: an index and per-area sub-maps, growing with every session. 0014.
- **The `void` CLI** (`test`, `locators`, `discover`, `codegen`, `commands`, `dashboard`,
  `check`, `new-app`). `void test` keeps the Windows drive-letter case consistent, so
  `@playwright/test` loads once. 0016.
- **Runtime core**: `TEST_ENV` resolution, personas, sign-in with optional one-time codes,
  run records, the pre-PR check (`npm run check`), the QA dashboard.
- **Named framework errors** (`VoidError` and subclasses) naming the file, key and fix. 0008.
- **Architecture tests** for import boundaries, app isolation and layer isolation; offline
  framework unit tests (`npm run test:unit`). 0003, 0010.
- **CI**: offline framework checks on every push to `main` and every pull request (the README's
  live badge), e2e for one app on demand with secrets from the GitHub Environment
  `<app>-<test_env>`.
- **SauceDemo** example app: shop and cart tests, screen manuals, verified commands.
- Decision records 0001 to 0021, a README in every package and folder, `LICENSE` (MIT).

[Unreleased]: https://github.com/Aryan-Vashishth/void-ts/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Aryan-Vashishth/void-ts/releases/tag/v0.1.0
