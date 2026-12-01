# 0006. One execution path: run and read

**Status:** Accepted (2026-11-30). Open question settled by 0020.

## Context
void's facade methods (navigate, URL, title) bypassed its pipeline, so hooks and tracing never
saw them, until ADR-022 routed them back. Its architecture audit (C5/C7, D7/D15) found three
separate owners of locator resolution, a finding still open after two initiatives. In void-ts,
`app.navigate()` called the helper directly, outside `run()`.

## Decision
- Every element API step goes through `VoidApp.run()` (actions) or `VoidApp.read()`
  (queries). Both log the step at debug and name a failed step at error before rethrowing.
- Navigation is an action (`NavigateAction`, `navigateTo(url)`); `app.navigate(url)` is a
  shorthand for `run(navigateTo(url))`.
- Locator resolution has one owner: `VoidApp.locate()`, through the registry.
- `app.locate(element)` is the one public escape hatch, because Playwright's retrying
  `expect` needs a `Locator`. This departs from void's ADR-011 (its facade must never expose
  resolution) on purpose: a one-shot `read()` cannot replace a retrying assertion.
- `app.page` and `app.ui` stay public for fixtures and one-off diagnostics only; specs act
  through elements or page objects.

**Open:** page objects (`pages/appPages/`, through `this.ui`) and the element API
(`pages/elements/`, through `app`) coexist. Which becomes canonical for new specs is a team
decision, to be recorded when made. Until then neither calls into the other.

## Consequences
Anything added later around steps (hooks, tracing, timing) applies to every step, navigation
included. The escape hatch is named here, so a new one needs its own record.
