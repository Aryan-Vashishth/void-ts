# Writing specs

Conventions for the specs of every app. The goal is a suite the QA team trusts: stable,
readable, and honest about what it checks. How the pieces wire together is in
`ARCHITECTURE.md`. Paths are relative to `apps/<app>/` unless they start with `frameworks/`.

## Layout

| Path | Holds |
|---|---|
| `tests/ui/<area>.spec.ts` | UI specs, one file per feature area |
| `tests/api/<area>.spec.ts` | API specs, one file per feature area |
| `tests/manuals/screens.spec.ts` | Screen-manual captures (run only by `npm run manuals`) |
| `tests/auth.setup.ts` | `defineAuthSetup((page) => new LoginPage(page))`; nothing else |
| `pages/elements/<area>/<Page>.ts` | Element pages (`definePage`) |
| `pages/locators/<Page>/locators.properties` | Their registries (`locators.json` is generated) |
| `pages/appPages/<Screen>Page.ts` | Page objects, extending `@void-ts/web-automation/pages/BasePage` |
| `fixtures/ui.ts` | `test`/`expect` for UI and manuals specs: `uiTest` extended with page objects |
| `fixtures/api.ts` | `test`/`expect` for API specs: `apiTest` extended with API clients |
| `fixtures/envData.ts` | Named accessors over `requireEnv` for per-environment data |
| `helpers/` | Reusable flows (`<Area>Flows.ts`) and API clients |

- One spec file per feature area, NEVER per ticket. The ticket key goes in the test title.
- Shared code is `*.ts`, NEVER `*.spec.ts` (a `.spec.ts` is collected as tests).
- Every persona project of a layer collects every spec of that layer (no `testMatch`).
  `ui:admin` running a user-facing spec is normal; persona-specific specs guard themselves
  ("Personas").

## Spec header

Every spec starts with a doc comment naming its nav-map flows, personas and shared-data writes:

```ts
/**
 * Orders: creating and cancelling an order.
 *
 * Nav-map flows (docs/nav-map/orders.md): create-order, cancel-order
 * Personas: user
 * Shared data changed: none
 */
```

## Element pages and page objects

- A new screen MUST be an element page, created and filled with discovery (CLAUDE.md, "Element
  API"). A screen that already has a page object keeps it. NEVER mix both styles in one spec.
- **Element pages.** Specs act only through `app.run(...)` and read through `app.read(...)`;
  retrying assertions use `expect(app.locate(<element>))`. A parameterized element is used as
  `ELEMENT.with(<arg>)`. A sequence used by more than one spec is a static method returning
  `flow(...)` on a class in `helpers/` (example: `apps/saucedemo/helpers/ShopFlows.ts`).
- **Page objects.**
  - Locators are `readonly` fields assigned in the constructor. A parameterized locator is a
    small method returning a `Locator`.
  - Act through `this.ui` (`PlaywrightHelper`): `click`, `fill`, `press`, `scrollIntoView`,
    `openDropdown`, `selectOption`, `selectNativeOption`, `navigate`. NEVER `locator.click()`,
    `locator.fill()`, `this.page.keyboard`, `this.page.mouse` or `page.goto()`.
  - A secret going into a field `this.ui.fill` does not recognise as secret (not
    `type=password`, name not matching `SECRET_FIELD`) goes through `fillSecret`
    (`@void-ts/web-automation/core/runtime/PlaywrightHelper`) with a comment saying why.
  - A method may `expect` only its own landmark after acting. Feature assertions stay in specs.
  - Doc-comment the class with its nav-map flow and sub-map file.
  - A page object working on the test's own `page` is a fixture in `fixtures/ui.ts`. One for a
    popup is constructed from the `Page` the flow returns.
- A spec contains no locator, no `page.locator`/`page.getBy*`, and no `page.goto`.

## Locators

Element pages get values from discovery. A value you write by hand (a list, a `{0}` template)
and page-object locators follow this order:

| Prefer | Registry value | Page object |
|---|---|---|
| 1 | `role=button name="Save"` | `page.getByRole('button', { name: 'Save' })` |
| 2 | `label="Customer name"` | `page.getByLabel('Customer name')` |
| 3 | `testid=order-submit` | `page.getByTestId('order-submit')` |
| 4 (last resort, commented) | `css=.form-field-input` | `page.locator('.form-field-input')` |

- Names that come from data match exactly: `"quoted"` in a registry value, `{ exact: true }` or
  an anchored, escaped regex in a page object.
- Scope before you search: the dialog, row or tile first, then the role inside it (`>>` in a
  registry value).
- `.first()` and `.nth()` need a comment saying why the match is unambiguous.
- Grid columns by header text, NEVER by position.
- Component libraries often render a hidden native input: read state from the input, click the
  visible label (`BasePage.check()` does this).
- A CSS fallback is recorded in the nav-map flow as wanting a `data-testid`.

## Waiting

Playwright auto-waits on every action and on `expect`. NEVER `page.waitForTimeout()`. Wait on a
condition: `expect(...)` with a longer timeout, `waitForResponse`, `waitForURL`. Raw timeouts
over 10 s go through `scaled()` (`@void-ts/web-automation/utils/timeouts`).

For a loader, a disappearing modal or a toast, use `@void-ts/web-automation/utils/wait/wait`:

```ts
import { waitForLoaderToClear, waitForLocatorToDisappear, waitForMessage } from '@void-ts/web-automation/utils/wait/wait';

await waitForLoaderToClear(page.locator('<your app loader>'));   // only after an action that triggers it
await waitForLocatorToDisappear(dialog);
await waitForMessage(page.getByRole('status'), { expectedText: 'Saved', errorTexts: ['Save failed'] });
```

- `waitForLoaderToClear` only after an action known to trigger the loader, NEVER as a guard
  before one.
- `isVisible()` and `count()` are snapshots, not waits. For an element that may or may not
  appear, race the alternatives with `a.or(b)`. `toBeHidden()` alone proves nothing.
- NEVER swallow a wait (`.catch(() => {})`) on the path to an assertion.
- Arm a response wait before the click that triggers it, and await both together:
  `const [res] = await Promise.all([page.waitForResponse(isSaveCall), this.ui.click(save)]);`

## Assertions that can fail

Before writing each assertion, check:

1. **The action changes something.** Read the current value first and pick a different target,
   or assert the expected state is false before the action.
2. **Collections are non-empty.** Before `every()`, a loop, or "no row has X", assert the
   status, that the payload is an array, and that it has at least one item.
3. **Absence follows a positive signal.** Before asserting something is gone, wait for what
   proves the page settled (the response, the empty state).
4. **Full, independent values.** Compare the whole value against one captured separately (an
   env key, the request you sent), never one derived from the output under test.

Fields that look alike are asserted separately. NEVER assert on shared state the test did not
set; check it as a precondition (skip with the reason, log the live value).

## Test data

- Prefer data the test creates, and assert only on what it created. Generate names, emails,
  phones and passwords with `@void-ts/web-automation/utils/generators/fakerUtils` (extend it for a
  new kind of value).
- NEVER assert on a pre-existing row. An unavoidable shared record comes from an env key
  ("Environment data"); the spec header names it and the test asserts its precondition.
- Email goes to a catch-all test inbox. No real customer data, no teammates' addresses.

## Environment data

Add a named accessor to `fixtures/envData.ts`:

```ts
import { requireEnv } from '@void-ts/web-automation/fixtures/envData';

export const envData = {
  /** A customer every QA account can see, with at least one order. */
  exportCustomer: (): string => requireEnv('QA_EXPORT_CUSTOMER'),
};
```

- Call it inside the test or `beforeEach`, after the persona guard, NEVER at module level.
- NEVER a fallback (`process.env.X || 'Acme'`).
- Add the key to every `env/env.*.example` in the same change, with a comment saying what record
  it must point at. List new keys in the PR description.
- Values identical on every environment, and test rules (limits, tolerances), are spec constants.

## Shared data writes

Prefer read-only checks. A test that changes a shared record MUST:

- be opt-in through its own env flag (`QA_<AREA>_WRITES=1`), checked with `test.skip` before any
  login, unless it restores everything it changes;
- say so in the spec header: what it changes, on which record, how it restores it;
- capture the baseline once, before the first change, and keep it across retries;
- set its cleanup flag before the mutating click, and clear it only after the restore is checked;
- restore in `afterEach` or `finally` through `safely()` (`@void-ts/web-automation/utils/helpers/safely`),
  each target independently, reading the value back;
- guard irreversible actions on the live `BASE_URL` against an allow-list of QA hosts, NEVER on
  the `TEST_ENV` name.

Negative tests block the save with `page.route(..., (r) => r.abort())`. NEVER email real people.
NEVER clean up by name prefix: delete only what this run created.

## Concurrency

`fullyParallel: true`. `test.describe.configure({ mode: 'serial' })` orders tests within one
file only. Two specs writing or comparing the same shared record race: give each its own
record, or keep them in one serial file.

## Personas

Projects are `<layer>:<persona>` (section 4 of `ARCHITECTURE.md`). NEVER hardcode credentials.
A persona-specific spec guards itself:

```ts
test.beforeEach(({}, testInfo) => {
  test.skip(!testInfo.project.name.endsWith(':admin'), 'Admin-only flow, see docs/nav-map/users.md.');
});
```

A guard in `beforeEach` does not protect a `beforeAll`: put it at file or describe level before
the `beforeAll`. Ad-hoc sessions (`npm run auth:adhoc`) are for manual exploration and NEVER
appear in the automated suite. A slow screen raises the timeout with
`testInfo.setTimeout(scaled(60_000))`; a shared helper may raise a timeout, never lower it.

## API tests

API specs live in `tests/api/` and take `test`/`expect` from `../../fixtures/api`. They NEVER
import `pages/`, `fixtures/ui` or the framework's UI side, and NEVER use `page`, `app` or
`context` (`architecture.spec.ts` fails them).

```ts
/**
 * Orders API: validation.
 *
 * Nav-map: docs/nav-map/_api.md (POST /api/orders)
 * Personas: any
 * Shared data changed: none
 */
import { info } from '@void.01/advanced-logger';
import { test, expect } from '../../fixtures/api';

test('PROJ-123: an order with no items is rejected', async ({ request }) => {
  const res = await request.post('/api/orders', { data: { items: [] } });
  info.result('Create order', { status: res.status() });
  expect(res.status()).toBe(400);
});
```

`request` carries the project's `baseURL` and the persona's session. A client used by more than
one spec is a class in `helpers/` taking a `request`, wired as a fixture in `fixtures/api.ts`.
Log allowlisted fields of a response, NEVER the raw body.

## Skip and fixme

- `test.skip` is for "cannot apply here" (wrong persona, wrong environment, opt-in flag unset,
  a precondition the test cannot create), always with a reason. NEVER skip because the test
  fails or a read came back empty.
- A confirmed product bug is `test.fixme` with the ticket key in the reason. NEVER a weakened
  assertion, NEVER a deleted case.
- A fixme'd or skipped AC counts as manual in the coverage record.

## Environments

A spec NEVER reads `TEST_ENV` to change what it asserts, only to skip a check that is genuinely
environment-specific.

## After a spec passes

1. Flip the flows it uses to `verified` in the nav map, citing the run record.
2. `npm run commands -w apps/<app> -- <spec>` and commit `docs/run-commands.md` and
   `docs/run-commands.json`.

## Traces

Retained on every test in the `standard` profile, on failure only in `fast`. Serve them with
`npm run report -w apps/<app>`. A failed or flaky run's artifacts are archived to
`apps/<app>/test-results-archive/<stamp>/`, matching `apps/<app>/docs/runs/<stamp>.json`.

## Never

- Weaken an assertion or add `test.skip` to get green.
- Put a ticket key in a file name.
- Chain tests so one depends on another's leftovers.
- Assert on the post-login landing page unless the criterion is about it.
- Use `console.*`.
- Leave a browser or context open on a failure path: a helper closes what it opens in `finally`,
  or a fixture owns it.
