# Changelog

Every notable change to VOID-ts. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versions follow [Semantic Versioning](https://semver.org/). The version is the root
`package.json` `version`; the framework package carries the same one.

Each entry links the decision record (`docs/decisions/NNNN`) that explains it. A change that
alters how the platform is used MUST add a line here in the same commit, under `Unreleased`.

## [Unreleased]

### Added
- **Element API.** Pages as typed element trees (`definePage`, capability factories), actions and
  queries as values run by the `app` fixture, compile-time capability and parameter checks
  (`tests/types/element-api.typecheck.ts`). Decisions 0004, 0005, 0006.
- **Locator registry.** `locators.properties` to `locators.json` per page, `npm run locators`
  (sync, `--prune`, `--print`, `--check`); comments above a key survive a sync. 0007, 0011.
- **Locator discovery.** Registry values generated from a page's accessibility tree and verified
  unique on the live page (`npm run locators:discover`: fill or scaffold).
- **Named framework errors** (`VoidError` and subclasses) naming the file, key and fix. 0008.
- **Architecture tests** for import boundaries, app isolation and layer isolation. 0003, 0016,
  0017.
- **One package per application** (`apps/<app>/`) on a shared framework, `npm run new-app` to
  scaffold one from `templates/app/`. 0016.
- **Isolated test layers**: `ui`, `api` (never a browser) and `manuals` (opt-in), one Playwright
  project per layer and persona. 0017.
- **Screen manuals**: annotated screenshots with `#id` callouts and a `page.md` per screen,
  generated from `describedAs()` (`npm run manuals`). 0015, 0019.
- **Verified run commands**: `npm run commands` records, per test, a copy-paste command it ran
  and saw pass (`docs/run-commands.md`). 0018.
- **Nav map** split into an index and per-area sub-maps, per app. 0014.
- **The `void` CLI** (`test`, `locators`, `discover`, `codegen`, `commands`, `dashboard`,
  `check`, `new-app`).
- **Exploration workflow** in the `qa-playwright` skill: "test this application" scaffolds,
  maps, documents and tests a new app.
- **CI** per app: offline framework checks on every pull request, e2e for one app on demand,
  secrets from the GitHub Environment `<app>-<test_env>`.
- A README in every package and framework folder; `LICENSE`; this changelog.
- ChatGPT Codex (and any agent reading `AGENTS.md`) follows the same rules and skill as
  Claude Code.
- SauceDemo cart page and test, built exactly as the README's manual-automation steps show.
- Decision records 0001 to 0021 (`docs/decisions/`).

### Changed
- The framework lives in `frameworks/web-automation/` as `@void-ts/web-automation`. 0021.
- Actions, queries and locator strategies are classes; nothing switches on a kind. 0004.
- Navigation runs through `app.run()` like every other step. 0006.
- New screens are element pages; only the sign-in screen is a page object. 0020.
- `settings.env` defaults: `QA_PROFILE=watch`, `QA_SLOWMO=0`.
- Each package declares exactly the dependencies it uses.
- The framework CI job also runs on every push to `main`; the README CI badge shows its live
  pass/fail status on `main`.

### Fixed
- Locator discovery wrote unmasked snapshots (passwords included) into its report. 0009.
- A mistyped locator prefix (`testId=`) silently became CSS. 0007.
- A malformed `locators.json` failed with a bare `SyntaxError`; it now names the file. 0008.
- Unit tests needed an env file. 0010.
- Windows: a drive-letter case mismatch loaded `@playwright/test` twice ("did not expect
  test.describe() to be called here"); `void test` aligns it. 0016.

## [0.1.0]

### Added
- Runtime core: environment resolution (`TEST_ENV`), personas, login with optional one-time
  codes, page objects through `PlaywrightHelper`, helpers.
- Run records, the pre-PR check, the QA dashboard and the CI workflow.
- The LLM-driven QA workflow: the `qa-playwright` skill, `CLAUDE.md`, the nav map and docs.

[Unreleased]: https://github.com/Aryan-Vashishth/void-ts/compare/main...element-api
[0.1.0]: https://github.com/Aryan-Vashishth/void-ts/tree/main
