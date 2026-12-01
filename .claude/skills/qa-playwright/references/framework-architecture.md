# Framework architecture map

Where things live and which way dependencies point. Read before adding a file under
`frameworks/web-automation/`. Details per area: `ARCHITECTURE.md` (open only the section you need);
decisions: `docs/decisions/`; the element API: `docs/element-api.md`.

## Layers

```
apps/<app>/tests/{ui,manuals}/   test, expect from apps/<app>/fixtures/ui.ts   (extends uiTest)
apps/<app>/tests/api/            test, expect from apps/<app>/fixtures/api.ts  (extends apiTest)
   |
   +-- element API ----> apps/<app>/pages/elements/<area>/<Page>.ts      (definePage trees)
   |                     apps/<app>/pages/locators/<Page>/locators.properties (.json generated)
   +-- page objects ---> apps/<app>/pages/appPages/*.ts extends BasePage (this.ui)
   +-- flows, clients -> apps/<app>/helpers/
                                  |
frameworks/web-automation/               v
  config/     defineAppConfig (one app's Playwright config), TestLayer (ui, api, manuals)
  fixtures/   ui.ts (uiTest: page, app), api.ts (apiTest: request), envData.ts (requireEnv)
  auth/       LoginForm, defineAuthSetup, login, otp/otpFetcher
  pages/      BasePage
  core/
    app/        AppContext (the app's layout), Environment (TEST_ENV, env files), PersonaStatus
    elements/   UIElement, capabilities, definePage, roles
                   | creates
                   v
    actions/    Action, ElementAction, concrete actions, NavigateAction, queries, flow()
                   | perform(context) / read(context)
                   v
    runtime/    VoidApp (run, read, navigate, locate), PlaywrightHelper (the one gateway to
                the browser, logging every interaction)
                   | resolves through
                   v
    locators/   registry, strategy, properties + sync, discover + ariaTree, maskSecrets
    errors.ts   VoidError and its subclasses
  utils/      manual/ (ScreenManual, CalloutIds, CalloutLayout, ScreenPage), commands/
              (RunCommandRegistry), scaffold/ (AppScaffolder), helpers/ (ariaSnapshot,
              safely), wait/, generators/fakerUtils, timeouts
  scripts/    the CLIs behind `void <command>`, run-recorder, nav-map.cjs, redact-artifacts
  bin/void.cjs  the `void` CLI
```

Dependency rules are tested in `frameworks/web-automation/tests/unit/architecture.spec.ts`
(`engineering-rules.md`, "Boundaries").

## How a step runs

```
spec:  await app.run(LoginForm.Buttons.LOGIN_BUTTON.click())
  1. clickable().click()            -> new ClickAction(element)          (core/elements)
  2. VoidApp.run(action)            -> debug "[run] click Login Button"   (core/runtime)
  3. action.perform(app)            -> app.locate(element)               (core/actions)
  4. VoidApp.locate                 -> registry value -> parsed steps -> Playwright Locator
  5. PlaywrightHelper.click(loc)    -> info.click, debug locator, click
  on failure: error.failed naming the step, rethrown unchanged
```

## Adding things

| To add | Do this | Never this |
|---|---|---|
| An element on a page | Add it to the page's `definePage` tree with `describedAs()`, `npm run locators -w apps/<app>`, fill it with discovery | A locator in code |
| An action | A class extending `ElementAction` (or `Action`) in `core/actions/` with its own `perform`; a capability method that constructs it; a unit test with `RecordingContext` | A `case` in `VoidApp` |
| A query | A class extending `Query<T>` in `core/actions/queries.ts`; override `loggable` if the value can be secret | A `switch` on a query kind |
| A capability | A class extending `UIElement` with its roles, action methods and `with()`, plus an overloaded factory in `core/elements/capabilities.ts`; pin it in `tests/types/element-api.typecheck.ts` | Policy (waits, retries) on the capability |
| A locator strategy | A `LocatorStep` subclass, a `LocatorStrategy` that parses it, its place in `STRATEGIES` (CSS stays last) | A branch in the resolver |
| A framework error | A `VoidError` subclass in `core/errors.ts` | `throw new Error` in `core/` |
| An interaction primitive | A method on `PlaywrightHelper` logging the right category at info and the locator at debug | `locator.click()` from an action |
| A test layer | One entry in `TestLayer.LAYERS`, an npm script in `templates/app/package.json`, layer rules in `architecture.spec.ts` | A layer check in `defineAppConfig` |
| A `void` command | A script in `scripts/` and one `Command` entry in `bin/void.cjs` | A path-based `node` call in an app script |
| An app path | A getter on `AppContext` | A path joined anywhere else |
| A boundary | A rule in `tests/unit/architecture.spec.ts`, shown to catch a synthetic violation | A comment asking people to remember |
| A decision | `docs/decisions/NNNN-*.md` and its index row | A paragraph in a PR body only |
| What an element does | `.describedAs('...')` in the page definition | A hand-edited page.md |
| A screen manual | A test in `apps/<app>/tests/manuals/` calling `new ScreenManual(app).capture(Page, { screen, title })`, `npm run manuals -w apps/<app>`, a `screens/<screen>/page.md` link in the area file | A hand-annotated screenshot |
| A nav-map area | `apps/<app>/docs/nav-map/<area>.md` plus its row in `apps/<app>/docs/nav-map.md` | Flows appended to the index |
| An app | `npm run new-app -- <name>` | Copying another app's folder |
