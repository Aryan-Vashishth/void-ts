# Framework architecture map

Where things live and which way dependencies point. Read before adding a file under `core/`
or a new kind of action, query or locator strategy. Details per area: `ARCHITECTURE.md` (open
only the section you need); decisions: `docs/decisions/`; the element API itself:
`docs/element-api.md`.

## Layers

```
tests/  (specs)          fixtures/pageFixtures.ts  ->  test, expect, app, page objects
   |
   +-- element API ----> pages/elements/<area>/<Page>.ts   (definePage trees: descriptions)
   |                     pages/locators/<Page>/locators.properties  (values; .json generated)
   |
   +-- page objects ---> pages/appPages/*.ts extends pages/BasePage.ts  (this.ui)
                                  |
core/                             v
  elements/   UIElement, capabilities (clickable, typeable, ...), definePage, roles
                 | creates
                 v
  actions/    Action, ElementAction, concrete actions, NavigateAction, queries, flow()
                 | perform(context) / read(context)
                 v
  runtime/    VoidApp (run, read, navigate, locate), PlaywrightHelper (the one gateway
              to the browser, logging every interaction)
                 | resolves through
                 v
  locators/   registry (locators.json lookup), strategy (value -> Playwright locator),
              properties + sync (registry files), discover + ariaTree (ARIA snapshot to
              verified values), maskSecrets
  errors.ts   VoidError and its subclasses

utils/        app-agnostic helpers that are not part of the core: waits, timeouts,
              ariaSnapshot (debug aid), safely, faker, auth, otp,
              manual/ (ScreenManual, ScreenLegend: generated screen manuals)
scripts/      CLIs and Node tooling (env, personas, locators, discover, run-recorder, check,
              nav-map.cjs: the one reader of the nav map's index + sub-map layout)
docs/         nav-map.md (index) + nav-map/ (per-area sub-maps, screens/), decisions/ (ADRs)
```

Dependency rules (tested in `tests/unit/architecture.spec.ts`): `core/` imports nothing
outside `core/`; `elements` never imports `runtime`; `locators` never imports `runtime` or
`actions`; `actions` imports element and runtime types only.

## How a step runs

```
spec:  await app.run(LoginForm.Buttons.LOGIN_BUTTON.click())
  1. clickable().click()            -> new ClickAction(element)          (core/elements)
  2. VoidApp.run(action)            -> debug "[run] click Login Button"   (core/runtime)
  3. action.perform(app)            -> app.locate(element)               (core/actions)
  4. VoidApp.locate                 -> registry.value -> parseLocator -> toLocator
  5. PlaywrightHelper.click(loc)    -> info.click "Click: Login", debug locator, click
  on failure: error.failed "Failed: click Login Button", rethrown unchanged
```

## Adding things

| To add | Do this | Not this |
|---|---|---|
| An element on a page | Add it to the page's `definePage` tree, `npm run locators`, then discovery fills the value | A locator in code |
| An action | A class extending `ElementAction` (or `Action`) in `core/actions/` with its own `perform`; a capability method that constructs it; a unit test with `RecordingContext` | A `case` in `VoidApp` |
| A query | A class extending `Query<T>` in `core/actions/queries.ts` with `readFrom`; override `loggable` if the value can be secret | A `switch` on a query kind |
| A capability | A class extending `UIElement` with its roles, action methods and `with()`, plus an overloaded factory in `capabilities.ts`; pin it in `tests/types/element-api.typecheck.ts` | Policy (waits, retries) on the capability |
| A locator strategy | A `LocatorStep` subclass with `apply`, a `LocatorStrategy` that parses it, and its place in `STRATEGIES` (CSS stays last) | A branch in `toLocator` |
| A framework error | A `VoidError` subclass in `core/errors.ts` | `throw new Error` in `core/` |
| An interaction primitive | A method on `PlaywrightHelper` that logs with the right category at info and the locator at debug | Calling `locator.click()` from an action |
| A boundary | A rule in `tests/unit/architecture.spec.ts`, shown to catch a synthetic violation | A comment asking people to remember |
| A decision | `docs/decisions/NNNN-*.md` and its index row | A paragraph in a PR body only |
| What an element does | `.describedAs('...')` on it in the page definition (feeds screen manuals) | A hand-edited legend |
| A screen manual | A `@manual` spec calling `new ScreenManual(app).capture(Page, { screen })`, `npm run manuals`, link it from the area sub-map | A hand-annotated screenshot |
| A nav-map area | `docs/nav-map/<area>.md` plus its row in the `docs/nav-map.md` index | New flows appended to the index |
