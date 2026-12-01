# Engineering rules (framework and test code)

Read before changing anything under `frameworks/web-automation/`, and at SKILL.md step 10. These are
the rules a reviewer checks. Each cites its decision in `docs/decisions/`; the reason is there.
Framework paths below are relative to `frameworks/web-automation/`.

## OOP, strict [0004, 0005]

1. **Behaviour lives on classes.** Behaviour that varies by kind is a method on a class
   hierarchy, chosen by polymorphism. NEVER pick behaviour with a `switch`, an `if` chain or a
   lookup on a kind, type, strategy or layer string.
   - Wrong: `switch (action.kind) { case 'click': ... }`
   - Right: `class ClickAction extends ElementAction { perform(ctx) { ... } }`
2. **Extension is a new class or table entry, not an edit.** A new action, query, locator
   strategy, test layer or CLI command is a new class or one entry in its list (`STRATEGIES`
   in `core/locators/strategy.ts`, `TestLayer.LAYERS` in `config/TestLayer.ts`, `COMMANDS` in
   `bin/void.cjs`). If adding a kind forces an edit to the runtime, the design is wrong.
3. **Describe, then execute.** Elements and capabilities only describe and construct values.
   They NEVER execute, NEVER import `core/runtime/`, and NEVER carry execution policy (waits,
   retries).
4. **Metadata never drives behaviour.** `capability`, roles and names are for logs, reports and
   registry keys. A `switch` over plain data values (capability to ARIA roles) is allowed; one
   that chooses what code runs is not.
5. **Template method for shared lifecycles.** A base class owns the sequence; subclasses fill
   in only what differs.
6. **Immutable values.** Actions, queries, steps and parsed files are created complete and
   never mutated. `with(...)` returns a bound copy.
7. **Small interfaces at boundaries.** A collaborator depends on the narrowest interface it
   needs (`ActionContext`: `ui` and `locate`; `LoginForm` for the login flow).
8. **Composition over flags.** Two classes, not one class with a behaviour-switching boolean,
   unless the boolean is the data itself (`SetCheckedAction(checked)`).
9. **No god objects.** `VoidApp` exposes session operations (`run`, `read`, `navigate`,
   `locate`); element operations stay on elements.

## Boundaries [0003, 0006, 0016, 0017]

Enforced by `tests/unit/architecture.spec.ts`:

- `core/` NEVER imports `utils/`, `pages/`, `fixtures/`, `tests/`, `scripts/`, `auth/` or
  `config/`.
- `core/elements/` NEVER imports `core/runtime/`. `core/locators/` NEVER imports `core/runtime/`
  or `core/actions/`. `core/actions/` imports element and runtime types only.
- The framework NEVER imports `apps/`, `templates/` or an `@apps/` package.
- An app imports the framework only as `@void-ts/web-automation/...` and NEVER imports another app.
- API specs NEVER import the app's `pages/` or `fixtures/ui`, or the framework's
  `fixtures/ui`, `core/runtime`, `core/elements`, `pages`; NEVER use `page`, `app` or `context`.
  UI specs NEVER import the app's `fixtures/api`.
- Every element API step goes through `app.run()` or `app.read()`. `app.locate()` is the one
  escape hatch (retrying `expect`).
- `AppContext` (`core/app/AppContext.cjs`) is the only code that knows an app's layout. NEVER
  build an app path any other way.
- A new boundary gets a rule in `architecture.spec.ts` in the same change, first shown to catch
  a synthetic violation. NEVER relax a rule to make a change pass.

## Readability [0013]

- Names say what a thing is in the domain. No `Manager`, `Util`, `Helper2`, `data`, `obj`.
- One concept per word: `profile` is the run profile (`QA_PROFILE`); per-action execution
  settings would be a **policy**; `layer` is a test layer (`ui`, `api`, `manuals`).
- Small classes and functions with one reason to change. Comments explain why, not what.
- Public API first, private helpers after.
- No dead code, no commented-out code, no deprecated shim without a deletion trigger.

## Nothing hardcoded [0013]

- URLs, users, records and search terms come from `requireEnv` through the app's
  `fixtures/envData.ts`: no literal, no fallback. A new key goes into every
  `apps/<app>/env/env.*.example` in the same change.
- Locators live only in element-page registries or page objects: NEVER in specs, NEVER in
  framework code. No app-specific selector or wait in `frameworks/web-automation/`.
- Timeouts and limits are named constants (`utils/timeouts.ts`) or config.
- Test data comes from `utils/generators/fakerUtils.ts`.

## Errors [0008]

- Framework failures throw a `VoidError` subclass (`core/errors.ts`); a new failure family is
  a new subclass.
- The message names the file, the key and the command that fixes it. Keep the original as
  `cause`.
- NEVER swallow, cache or convert a failure into a default (`false`, `''`, "not found"). A
  `catch` is allowed only for best-effort cosmetics (highlight, breadcrumb), commented as such.

## Logging [0012]

- `@void.01/advanced-logger` only; `console.*` fails the architecture test.
- Use the category that names the act: `info.click`, `info.input`, `info.checkbox`,
  `info.clear`, `info.dropdown`, `info.navigate`, `info.result`, `error.failed`.
- `debug`: mechanics (resolved locator, step start, file loaded). `info`: what the user did and
  what was read. `warn`: degraded but continuing. `error`: a failure naming the step, before it
  propagates.
- Interactions log through `PlaywrightHelper`; `VoidApp` logs steps and failures. Secret values
  are masked before any level (`core/locators/maskSecrets.ts`, `SECRET_FIELD`,
  `TextQuery.loggable`).
- If the logger lacks something, add it in the advanced-logger repo, publish, and bump the
  pinned version in `frameworks/web-automation/package.json` and every app's `package.json`.

## Secrets [0009]

- Anything written to disk from the page goes through `readAriaSnapshot()` and writes `masked`.
- NEVER log a typed value at info; `describe()` shows lengths, not text.

## Tests [0010, 0013]

- New framework behaviour ships with unit tests in `tests/unit/`: offline, no browser, no app,
  run with `npm run test:unit` from the root.
- One behaviour per test; the title states it. Fakes are small named classes
  (`RecordingContext`, `FakeLocator`), never inline mocks.
- Test the contract (return values, calls made, error types and messages), not private details.
- Feature specs follow `writing-specs.md`. NEVER weaken an assertion to get green.

## Packages [0013, 0016]

- npm workspaces with the committed `package-lock.json`; CI uses `npm ci`. Node version in
  `engines`.
- Runtime dependencies pinned exactly; dev tooling caret-ranged and locked. Every dependency in
  active use.
- Shared code between repositories is a published package (like advanced-logger), never a copy.
- App-specific code lives in its app; code two apps need moves into the framework.

## Every change

1. `npm run typecheck`, `npm run locators:check` and `npm run test:unit` pass.
2. Every relative link in a doc you wrote or moved resolves to an existing file;
   `tests/unit/docLinks.spec.ts` (in `npm run test:unit`) fails otherwise for every app's
   `docs/` and `templates/app/docs/`. Screen links are `screens/<screen>/page.md`.
3. READMEs, enforced by `tests/unit/readmes.spec.ts` (in `npm run test:unit`: a required
   README missing, or a broken relative link in one, fails):
   - A new package, framework folder (`frameworks/web-automation/<folder>/`), `core/` folder
     (`frameworks/web-automation/core/<folder>/`) or app (`apps/<app>/`) MUST get a `README.md` in the
     same change: what it is for, a table of what it contains, and its MUST/NEVER rules. Every
     app's `docs/nav-map/` has one too (`npm run new-app` copies the template's).
   - A change that adds, removes or renames a file listed in a README MUST update that README
     in the same change.
4. A decision that shapes the code has an ADR (`docs/decisions/`, template in its README) and
   its index row, in the same change.
5. `ARCHITECTURE.md`, the `qa-playwright` skill (this file and `framework-architecture.md`
   included) are updated in the same change when it alters layout, layers or rules.
6. A change that alters how the platform is used (a command, a layout, a rule, a fixed bug a
   user could hit) MUST add one line to `CHANGELOG.md` under `## [Unreleased]`, in the right
   group (Added, Changed, Fixed, Removed), naming its decision record when it has one. Test-only
   and internal refactors that change nothing for a user add no line.
