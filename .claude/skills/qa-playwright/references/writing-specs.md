# Writing specs

Conventions for Playwright tests in this repo. The goal is a suite the QA team trusts,
which means: stable, readable, and honest about what it checks. How the pieces wire together
(config, auth, projects, the interaction layer) is in `ARCHITECTURE.md`; this file is what a
spec author needs.

## Layout

```
tests/
├── ui/               # UI specs, one file per feature area
├── api/              # API-layer specs, grouped by feature area like UI specs
└── auth.setup.ts     # runs once per persona, always logs in fresh

pages/
├── BasePage.ts       # base class: holds page and this.ui
└── appPages/         # one page object per screen (LoginPage.ts ships as the example)

fixtures/
├── pageFixtures.ts   # wires page objects into `test`/`expect`
└── envData.ts        # requireEnv(key) for per-environment data, see "Environment data"

utils/
├── helpers/          # safely, ariaSnapshot (PlaywrightHelper, `this.ui`, is core/runtime/)
├── wait/wait.ts      # loader/overlay/toast waits, see "Waiting"
├── timeouts.ts       # scaled() and shared timeout constants
├── generators/       # fakerUtils: synthetic names, emails, phones
├── auth/, otp/
```

`fixtures/pageFixtures.ts` and the folders themselves are the source of truth for what
exists; this tree only shows where things go.

One spec file per feature area, not per ticket. Ticket-named files are how a suite ends up
with five overlapping copies of the same test. Shared helpers next to specs are named `*.ts`,
never `*.spec.ts`: a `.spec.ts` file is collected as tests, and importing it from another spec
re-registers its `describe` blocks.

**There is no per-project `testMatch` scoping.** Every persona project collects every spec
under `testDir`, so `admin` running a user-facing spec is normal, not a bug. Every
persona-specific spec skips itself on the wrong persona; see "Personas" below.

## Page objects

**Rule: every new or touched spec uses the Page Object Model.** Page objects live in
`pages/appPages/` (extending `pages/BasePage.ts`), specs get them from
`fixtures/pageFixtures.ts`, and a spec contains no locators and no raw
`click`/`fill`/`press`/`page.goto`; those live in page-object methods. Don't mix both styles
in one spec.

Conventions every page object follows:

- **Locators are declared as `readonly` fields and assigned in the constructor**, not
  rebuilt inline inside methods. Parameterised locators (a tile by id, a row by name) are
  small methods that return a `Locator`.
- **Feature assertions belong in the spec.** A method may `expect` only its own landmark
  after an action (a heading, a URL, the dialog it opened) so it returns in a usable state.
  A method that opens a dialog returns the dialog and leaves the checks to the caller.
- **Act through `this.ui`** (`core/runtime/PlaywrightHelper.ts`): `this.ui.click`,
  `fill`, `press`, `scrollIntoView`, `openDropdown`, `selectOption`, `navigate`. It logs
  every action and masks secrets. `this.page.keyboard`, `locator.press()` and `page.goto()`
  in a page object bypass both. A secret going into a field `this.ui.fill` won't recognise
  as secret (not `type=password`, name not matching `SECRET_FIELD`) goes through
  `fillSecret` from the same helper file, never a raw `fill()`; see "Secrets" in SKILL.md.
- **Doc-comment the screen** with its nav-map flow name and sub-map file, and note any locator
  that is a CSS fallback because the element has no accessible name or test id.

**Adding a page object:** create `pages/appPages/<Screen>Page.ts` extending `BasePage`; if it
works on the test's own `page`, add it to the `Pages` type and `base.extend` in
`fixtures/pageFixtures.ts`; import `test`/`expect` from `fixtures/pageFixtures` in the spec.
A page object for a popup can't be a fixture, since the page doesn't exist until the flow
opens it: construct it from the `Page` the flow returns.

## Locators

In order of preference:

```ts
page.getByRole('button', { name: 'Save and continue' })
page.getByLabel('Customer name')
page.getByTestId('order-submit')        // when the app has a data-testid
page.locator('.form-field-input')       // last resort
```

Generated class names change between builds. Accessible names mostly don't. When an element
has no accessible name and no test id, use the CSS fallback, comment why role fails, and note
it in the nav-map flow as wanting a `data-testid`.

- **Match names that come from data exactly**: `{ exact: true }`, or an anchored regex
  with the value escaped. "Acme" also matches "Acme Global".
- **Scope before you search.** Find the dialog, row or tile first, then the role inside it.
  Name dialogs by their heading:
  `page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Edit item' }) })`.
- **`.first()` and `.nth()` need a comment saying why the match is unambiguous.** Used to
  silence a strict-mode error, they hide the bug where the locator matches the wrong row.
- **Grid columns by header text**, never by position: a column added upstream shifts every
  index.
- **Component libraries often render a hidden native input** (checkboxes, switches, radios).
  Read state from the input, but click the visible label or host element.

Not every panel that looks like a dialog has `role="dialog"`. Filter a broader role by its
contents before reaching for CSS.

## Waiting

Playwright auto-waits on every locator action and on `expect`. So:

```ts
// good: waits for the condition
await expect(page.getByText('Order saved')).toBeVisible();

// never
await page.waitForTimeout(3000);
```

A fixed wait is either too short (flaky) or too long (slow suite). If something genuinely
needs waiting on, wait on the *condition*: `waitForResponse`, `waitForURL`, or an `expect`
with a longer timeout. Raw timeouts over 10 s go through `scaled()` from `utils/timeouts.ts`,
so the `watch` profile and `QA_TIMEOUT_SCALE` stretch them on slow environments.

For a loading overlay, a modal disappearing, or a toast, use `utils/wait/wait.ts`:

```ts
import { waitForLoaderToClear, waitForLocatorToDisappear, waitForMessage } from '../../utils/wait/wait';

await waitForLoaderToClear(page.locator('<your app loader>'));   // after an action that triggers it
await waitForLocatorToDisappear(dialog);
// resolves on the success text, throws at once (naming the text) on an error text
await waitForMessage(page.getByRole('status'), { expectedText: 'Saved', errorTexts: ['Save failed'] });
```

Traps reviewers keep finding:

- **`waitForLoaderToClear` only *after* an action known to trigger the loader, never as a
  guard before one.** If the loader hasn't appeared yet, the wait resolves as a no-op and
  the overlay then intercepts the real click. Give the action a generous timeout instead.
- **`isVisible()` and `count()` are snapshots, not waits.** `if (await x.isVisible())` right
  after navigation reads false because nothing has rendered yet. For an element that may or
  may not appear, race the alternatives with `a.or(b)` and branch on which one showed.
  `toBeHidden()` passes before anything renders, so it proves nothing on its own.
- **A swallowed wait is a fixed sleep.** `await x.waitFor({ timeout }).catch(() => {})` in a
  page object or helper burns the timeout and carries on as if it succeeded. Use it only for
  best-effort cleanup, never on the path to an assertion.
- **Arm a response wait before the click that triggers it**, filtered on method and
  endpoint, and await both together so a failed click doesn't leave a rejected waiter:
  `const [res] = await Promise.all([page.waitForResponse(isSaveCall), this.ui.click(save)]);`
  Then assert `res.status()`.

## Assertions that can fail

An assertion that can't fail on the bug is worse than none: it reports green on broken code.
Before writing each one, check these four:

1. **The action must change something.** Read the current value first and pick a target
   that differs, or assert the expected state is false before the action. Saving "Active"
   over "Active" proves nothing.
2. **Collections must be non-empty.** Before `every()`, a loop, or "no row has X", assert the
   response status, that the payload is an array, and that it has at least one item. Check
   each per-item call's status too. `every()` on an empty list is `true`.
3. **Absence needs a positive signal first.** Before asserting a row, toast or error is
   gone, wait for the thing that proves the page settled: the response landed, the empty
   state showed, the old toast cleared. Otherwise the check passes before the change.
4. **Compare full, independent values.** Compare the whole string, not a prefix, against a
   value captured separately (the grid, an env key, the request you sent), not one derived
   from the same output you're checking.

Fields that look alike (two status columns, a display name and a stored name) are asserted
**separately**. One combined assertion passes when the mapping between them is wrong.

Never assert on shared state the test didn't set: who holds which access level, which
record is first, a count on a shared grid. Anyone can change those at any time. Check them
as a precondition (skip with the reason, and log the live value) instead.

## Test data

A shared QA environment changes under you: anyone can change anything at any time. Prefer
data the test creates, and assert only on what it created. Generate every name, email, phone
and password with `utils/generators/fakerUtils.ts` (extend it when you need a new kind of
value); don't hand-roll `QA-`/`Test`/timestamp markers.

Never assert on a pre-existing row ("the first order in the list"). It will pass today and
fail next week for reasons unrelated to your feature. When a shared record is unavoidable (a
customer account, a configured plan, a user with a given role), it comes from an env key
(next section), the spec header names it and says what the test does to it, and the test
asserts its precondition before relying on it.

Use a catch-all test inbox for anything that receives email. No real customer names, emails
or values in fixtures, and no teammates' addresses in committed files.

## Environment data

Records, users and search terms differ between environments, so they never live in a spec.
Add a getter to `fixtures/envData.ts`:

```ts
export function orderExportData() {
  return {
    customer: requireEnv('QA_EXPORT_CUSTOMER'),
    plan: requireEnv('QA_EXPORT_PLAN'),
  };
}
```

- **Call it inside the test or `beforeEach`, after the persona skip**, never at module
  level. A missing key then fails that test with a message naming the key, instead of
  breaking collection of every spec in every project.
- **No fallback.** `process.env.X || 'Acme'` silently runs one environment's data on
  another. `requireEnv` throws instead.
- **Add every new key to every `env/env.*.example` file in the same change.** Give each env's
  value, or a comment saying what record it must point at and how to find one. List the new
  keys in the PR description so reviewers can add them locally.
- Values that are the same on every environment, and test rules (limits, tolerances), can
  stay spec constants.

## Shared data writes

Prefer read-only checks. A test that changes a shared record must:

- **Be opt-in** through its own env flag (`QA_<AREA>_WRITES=1`), checked with `test.skip`
  before any login, unless it restores everything it changes.
- **Say so in the spec header**: what it changes, on which record, and how it restores it.
- **Capture the baseline once, before the first change**, and keep it across retries.
- **Set its cleanup flag before the mutating click**, and clear it only after the restore
  or delete has been checked.
- **Restore in `afterEach` or `finally`** through `safely()` (`utils/helpers/safely.ts`),
  each target independently, and read the value back to confirm it. `safely` records a
  failed restore without hiding the original error.
- **Guard irreversible actions on the live `BASE_URL`**, against an allow-list of QA hosts,
  not on the `TEST_ENV` name. Never bypass the production block in `scripts/env.cjs`.

In negative tests, block the save with `page.route(..., r => r.abort())` instead of letting
it go through. Never email real people, and never clean up by name prefix: delete only what
this run created. Writing a side effect down in the nav map does not make it safe.

## Concurrency

Tests run in parallel across files (`fullyParallel: true`). `test.describe.configure({ mode:
'serial' })` orders tests within one file only. Two specs that write or compare the same
shared record will race; give each its own record, or keep them in one serial file.

## Personas

Never hardcode credentials in a spec. Personas are projects in `playwright.config.ts`
(`user`, `admin`, plus `adhoc` when its session exists), each pointing at a saved session
under `playwright/.auth/<TEST_ENV>/<persona>.json`. Since every project collects every spec,
**every persona-specific spec guards itself**:

```ts
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'admin', 'Admin-only flow, see the nav map.');
});
```

A guard in `beforeEach` does not protect a `beforeAll`. If the file has a `beforeAll` that
logs in or touches data, put the guard at file or describe level, before it.

The persona set is fixed infrastructure: one account per role, credentials in each
engineer's local `env/.env.<TEST_ENV>`, never the repo or chat. Per-person ad-hoc sessions
(`npm run auth:adhoc`) are for manual exploration and never appear in the automated suite.

A slow screen needs a generous test timeout: use the constants in `utils/timeouts.ts` or
`testInfo.setTimeout(scaled(60_000))`. A shared helper may raise a test's timeout, never
lower it: `testInfo.setTimeout(Math.max(ms, testInfo.timeout))`.

## Skip and fixme

- **`test.skip` is for "this test can't apply here"**: the wrong persona, the wrong
  environment, an opt-in flag that isn't set, or a precondition the test can't create.
  Always with a reason. Never skip because the test fails, or because a read came back
  empty (wait for the data or assert the precondition instead).
- **A confirmed product bug is `test.fixme`**, with the ticket key in the reason, so the
  rest of the suite stays green and the bug stays visible as outstanding work. Never a
  weakened assertion, and never a deleted case.
- **A fixme'd or skipped AC counts as manual** in the coverage record.

## Environments

`TEST_ENV` picks which app environment a run targets (default `dev`); `QA_PROFILE` picks how
it runs (`watch`/`standard`/`fast`). A spec never reads `TEST_ENV` to change *what* it
asserts, only to skip a check that is genuinely environment-specific. Setup and precedence
rules: `references/setup.md`.

## Nav map

Every spec that walks a real UI flow names the flows it uses in its header comment:
`// See docs/nav-map/profile.md, flow: edit-profile.` The map is the single source of truth for how
to get somewhere in the app; a spec that silently re-derives its own click path drifts from
every other spec using the same flow. Entry format and the Status rules:
`references/nav-map-template.md`. If a flow no longer matches the app, fix the map in the
same session, not just the spec that broke. Grep for `#### flow: <name>` and read that
section; never read the whole file.

## API tests

Most criteria belong here when the app exposes a usable API. No browser, no login flow, no
flakiness. API specs live in `tests/api/`, grouped by feature area, and use the same
fixtures as UI specs:

```ts
import { test, expect } from '../../fixtures/pageFixtures';

test('PROJ-123: rejects an order with no customer', async ({ request }) => {
  const res = await request.post('/api/orders', {
    data: { items: [] },   // deliberately incomplete
  });
  expect(res.status()).toBe(400);
});
```

The `request` fixture inherits `baseURL` and the persona's saved session from the project.
For a call made as another user, build a small API client under `utils/`. Log allowlisted
fields of a response, never the raw body: a body under test may be the very leak you're
checking for.

## Traces

Retained on every run in the `standard` profile, on failure only in `fast`:

```bash
npm run report
```

The trace shows every step, DOM snapshots, console output and network calls; it is the
artifact QA attaches to a bug in Jira. A failed or flaky run's raw artifacts are archived to
`test-results-archive/<run-timestamp>/`, matching that run's `docs/runs/<timestamp>.json`.

## Worked example

Persona guard, env data, page objects only, nav-map reference, specific assertions,
read-only against a shared record. (`ProfilePage` is illustrative; build your own.)

```ts
import { test, expect } from '../../fixtures/pageFixtures';
import { requireEnv } from '../../fixtures/envData';

/**
 * See docs/nav-map/profile.md, flow: edit-profile.
 *
 * Read-only: opens the Edit Profile dialog and asserts on it, never clicks Save.
 * The account comes from QA_PROFILE_ACCOUNT.
 */
test.describe('Profile: edit dialog', () => {
  let account: string;

  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'user', 'User-only flow, see the nav map.');
    account = requireEnv('QA_PROFILE_ACCOUNT');   // after the skip, so other personas never need the key
  });

  test('PROJ-123: the edit dialog shows the renamed "Display name" field', async ({ profilePage }) => {
    await profilePage.goto();
    const dialog = await profilePage.openEditDialog();
    await expect(profilePage.accountNameInput(dialog)).toHaveValue(account);
    await expect(profilePage.displayNameInput(dialog)).toBeVisible();
    await expect(profilePage.nicknameInput(dialog)).toHaveCount(0);
    await profilePage.cancelEdit(dialog);
  });
});
```

## What not to do

- Do not weaken an assertion or add `test.skip` to get a green run. Report it red; see
  "Skip and fixme".
- Do not put the ticket key in the file name. Put it in the test title:
  `test('PROJ-123: a read-only user cannot delete an order', ...)`.
- Do not chain tests so test 2 depends on test 1's leftovers. Tests run in parallel and in
  arbitrary order.
- Do not assert on the post-login landing page unless the criterion is about it; specs don't
  touch the login flow directly.
- Do not use `console.log`; log through the logger (see "Logging" in SKILL.md).
- Do not read `TEST_ENV` to change a test's assertions, only to skip a genuinely
  environment-specific check.
- Do not leave a browser or context open on a failure path: anything a helper opens, it
  closes in `finally`, or a fixture owns it.
