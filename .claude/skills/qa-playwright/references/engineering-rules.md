# Engineering rules (framework and test code)

Read before changing anything under `core/`, `pages/`, `utils/`, `fixtures/`, `scripts/` or
`tests/unit/`, and before step 10. These are the rules a reviewer checks. Each traces to a
decision in `docs/decisions/` (the number in brackets); the reason is there, not here.

## OOP (strict) [0004, 0005]

1. **Behaviour lives on classes.** A behaviour that varies by kind is a method on a class
   hierarchy, chosen by polymorphism. Never pick behaviour with a `switch`, an `if` chain or a
   lookup on a kind, type or strategy string.
   - Wrong: `switch (action.kind) { case 'click': ... }`
   - Right: `class ClickAction extends ElementAction { perform(ctx) { ... } }`
2. **Extension is a new class, not an edit.** A new action, query or locator strategy is a new
   class (plus one entry in an ordered list where order matters, like `STRATEGIES`). If adding
   a kind forces an edit to the runtime, the design is wrong.
3. **Describe, then execute.** Elements and capabilities only describe and construct values
   (actions, queries). They never execute, never import `core/runtime/`, and never carry
   execution policy (waits, retries).
4. **Metadata never drives behaviour.** `capability`, roles and names are for logs, reports and
   registry keys. A `switch` over plain data values (capability to ARIA roles) is fine; one that
   chooses what code runs is not.
5. **Template method for shared lifecycles.** A base class owns the sequence (`ElementAction`
   provides `describe()` and the log label); subclasses fill in only what differs.
6. **Immutable values.** Actions, queries, steps and parsed files are created complete and not
   mutated. `with(...)` returns a bound copy.
7. **Small interfaces at boundaries.** A collaborator depends on the narrowest interface it
   needs (`ActionContext`: `ui` and `locate`), so it can be tested with a small fake.
8. **Composition over flags.** Prefer two classes over one class with a boolean that changes
   its behaviour, except where the boolean is the data itself (`SetCheckedAction(checked)`).
9. **No god objects.** The session facade (`VoidApp`) exposes session operations (`run`,
   `read`, `navigate`, `locate`); element operations stay on elements.

## Boundaries [0003, 0006]

- `core/` never imports `utils/`, `pages/`, `fixtures/`, `tests/` or `scripts/`.
- `core/elements/` never imports `core/runtime/`; `core/locators/` never imports
  `core/runtime/` or `core/actions/`. `core/actions/` imports element and runtime **types**
  only.
- Every element API step goes through `app.run()` or `app.read()`. `app.locate()` is the one
  escape hatch (retrying `expect`).
- These are tests (`tests/unit/architecture.spec.ts`). A new boundary gets a rule there in the
  same change, first shown to catch a synthetic violation. Never relax a rule to pass.

## Readability [0013]

- Names say what a thing is in the domain. No `Manager`, `Util`, `Helper2`, `data`, `obj`.
- One concept per word: `profile` is the run profile (`QA_PROFILE`); per-action execution
  settings would be a **policy**.
- Small classes and functions with one reason to change. Comments explain why, not what.
- Read top-down: public API first, private helpers after.
- No dead code, no commented-out code, no deprecated shim without a deletion trigger.

## Nothing hardcoded [0013]

- URLs, users, records and search terms come from `requireEnv` (`fixtures/envData.ts`), never a
  literal, never a fallback default. A new key goes into every `env/env.*.example`.
- Locators live only in registries (element API) or page objects; never in specs, never in
  framework code. No app-specific selector or wait in `core/` or `utils/`.
- Timeouts and limits are named constants (`utils/timeouts.ts`) or config, not magic numbers.
- Test data comes from `utils/generators/fakerUtils.ts`.

## Errors [0008]

- Framework failures throw a `VoidError` subclass from `core/errors.ts`; add a subclass for a
  new failure family.
- The message names the file, the key and the command that fixes it. Keep the original as
  `cause`.
- Never swallow, cache or convert a failure into a default (`false`, `''`, "not found"). A
  `catch` is allowed only for best-effort cosmetics (highlight, breadcrumb), commented as such.

## Logging [0012]

- `@void.01/advanced-logger` only; `console.*` fails the architecture test.
- Use the category that names the act: `info.click`, `info.input`, `info.checkbox`,
  `info.clear`, `info.dropdown`, `info.navigate`, `info.result`, `error.failed`, ...
- `debug`: mechanics (resolved locator, step start, file loaded). `info`: what the user did and
  what was read. `warn`: degraded but continuing. `error`: a failure, naming the step, before
  it propagates.
- Interactions log through `PlaywrightHelper`; `VoidApp` logs steps and failures. Secret values
  are masked before any level (`maskSecrets.ts`, `SECRET_FIELD`, `TextQuery.loggable`).
- If the logger lacks something, add it in the advanced-logger repo, publish, bump the pinned
  version here.

## Secrets [0009]

- Anything written to disk from the page goes through `readAriaSnapshot()` and writes `masked`.
- Never log a typed value at info; `describe()` shows lengths, not text.

## Tests [0010, 0013]

- New framework behaviour ships with unit tests in `tests/unit/`: offline, no browser, no app
  (`npm run test:unit`, `QA_OFFLINE=1`).
- One behaviour per test; the title states it. Fakes are small named classes
  (`RecordingContext`, `FakeLocator`, `RecordingScope`), not inline mocks.
- Test the contract (what a caller sees: return values, calls made, error types and messages),
  not private details.
- Feature specs follow `writing-specs.md`; never weaken an assertion to get green.

## Packages [0013]

- npm with the committed `package-lock.json`; CI uses `npm ci`. Node version in `engines`.
- Runtime dependencies pinned exactly; dev tooling caret-ranged and locked. Every dependency in
  active use; remove one when its last use goes.
- Shared code between repos is a published package (like advanced-logger), not a copy.

## Every change

1. `npm run typecheck`, `npm run locators -- --check`, `npm run test:unit` pass.
2. A decision that shapes the code has an ADR (`docs/decisions/`, template in its README),
   added to the index in the same change.
3. `ARCHITECTURE.md`, this file and `framework-architecture.md` are updated when the change
   alters layout, layers or rules.
