# Nav map: format and rules

Each app keeps its own nav map, committed, growing every session. This file is the format and
the rules. Paths below are relative to `apps/<app>/`.

## Layout: an index and one file per area (0014, 0016)

```
docs/nav-map.md                              the index: statuses, lookup, one row per sub-map. Read it first.
docs/nav-map/README.md                       what the folder holds. Not a sub-map (NavMap ignores it).
docs/nav-map/_environment.md                 environment-wide quirks
docs/nav-map/_auth.md                        login, OTP, sessions
docs/nav-map/_api.md                         API endpoints
docs/nav-map/<area>.md                       the flows of one app area (orders.md, user-admin.md)
docs/nav-map/screens/<screen>/page.md        a generated screen manual
docs/nav-map/screens/<screen>/images/<screen>.png
```

| Rule | Enforced by |
|---|---|
| Find a flow by reading the index and opening one area file, or by grepping `docs/nav-map/` for `#### flow: <name>`, a route or a label. Read only the matching entry. NEVER read every sub-map. | review |
| A new area is `docs/nav-map/<area>.md` (kebab-case, named after the app's own section), starting with `# Nav map: <Area>` and one line on what it covers, plus its row in the index in the same change. | `tests/unit/navMap.spec.ts` |
| A flow lives in exactly one file. Moving it is allowed; defining it twice is not. | `npm run check`, `navMap.spec.ts` |
| A sub-map stays under 400 lines. Past that, split the area (`orders.md` into `orders-create.md` and `orders-fulfilment.md`) and update the index. | `npm run check` (WARN), `navMap.spec.ts` |
| A flow MUST NOT disappear in a merge. | `npm run check` (ERROR) |
| A screen link MUST be `screens/<screen>/page.md`, NEVER `screens/<screen>.md`. | `tests/unit/docLinks.spec.ts` |
| Every relative link in `docs/` MUST resolve to an existing file. Run `npm run test:unit` after writing or moving any doc. | `tests/unit/docLinks.spec.ts` |
| `docs/nav-map/README.md` is not a sub-map: it gets no index row and holds no flows. | `scripts/nav-map.cjs` ignores it |

## Why it exists

Product writes outcomes ("when a user creates an order"); the map translates each outcome into
the click path once, centrally. Specs reference flows by name, so when the app changes the map
changes and every spec using the flow keeps working. It is the team's shared memory only if
entries are committed and pushed.

## The two-state rule

Every flow carries a status:

- **`unverified`**: captured from the app; no passing test uses it yet. A hypothesis.
- **`verified`**: a test using this flow passed, and the run is cited.

```
**Status:** verified (2026-11-18, dev, docs/runs/2026-11-18T09-57-58.046Z.json)
**Status:** unverified (explored 2026-11-18, staging, PROJ-123)
```

- The date is the run's date. Name the env. If only some personas passed, name them.
- The cited record (`apps/<app>/docs/runs/<stamp>.json`) is committed on the same branch, ran
  the code being pushed, and shows every test using this flow passing.
- A flow with an empty **Used by** cannot be `verified`.
- When code that uses a flow changes, re-stamp it with a new run, or mark the changed part
  unverified in Notes.

## Capturing a flow

Element-API screens: create or fill the page with discovery (CLAUDE.md, "Element API"); the
flow's steps then name elements (`LoginPage.LoginForm.Buttons.LOGIN_BUTTON`). Page-object
screens and the login:

```bash
npm run codegen -w apps/<app> -- --load-storage=<persona>
```

It opens `BASE_URL` from `env/.env.<TEST_ENV>` with the session in
`playwright/.auth/<TEST_ENV>/<persona>.json`. For one dialog or grid, use `saveAriaSnapshot`
(CLAUDE.md, "Inspecting the UI").

1. Take the locators, not the generated test.
2. `getByRole` / `getByLabel` (or `role=` / `label=` values) before anything CSS-based.
3. A CSS or nth-child fallback means the element needs a `data-testid`: record it in Notes and
   raise it with the dev team.
4. Write the entry with `Status: unverified` and commit.

## Entry format

Use this shape exactly:

````markdown
#### flow: <kebab-case-name>
**Status:** unverified (explored <date>, <env>, <ticket>) | verified (<date>, <env>, docs/runs/<stamp>.json)
**Persona:** <persona> | any | none
**Route:** <path relative to BASE_URL>
**Preconditions:** <data that must exist first, or "none">
**Steps:**
1. <action>: `<element or locator>`
**Success signal:** <the specific thing that proves it worked>
**Teardown:** <how to clean up, or "none needed">
**Used by:** <spec, helper and page files using this flow, app-relative>
**Notes:** <gotchas, known flakiness, data-testid requests, related flows>
````

Name flows after the outcome (`create-order`), never the buttons (`click-new-then-save`).

Environment-wide gotchas go in `docs/nav-map/_environment.md`, one `####` entry each with
**Added**, **Affects**, **Symptom**, **Fix** and **Used by**.

## Screen manuals (0015, 0019)

Generated from element pages; NEVER edited.

1. Give each element its purpose where it is declared:
   `SAVE_BUTTON: clickable().describedAs('Saves the order and opens its summary')`.
2. In `apps/<app>/tests/manuals/screens.spec.ts`, one test per screen brings it to the state
   worth showing and captures it:

   ```ts
   import { ScreenManual } from '@void-ts/web-automation/utils/manual/ScreenManual';
   import { test } from '../../fixtures/ui';
   import { OrderFormPage } from '../../pages/elements/orders/OrderFormPage';

   test('order form', async ({ app }) => {
     await app.navigate('/orders/new');
     await new ScreenManual(app).capture(OrderFormPage, { screen: 'order-form', title: 'New order' });
   });
   ```

   `{ region: app.locate(<element>) }` captures one dialog or panel instead of the full page.
3. `npm run manuals -w apps/<app>` writes `docs/nav-map/screens/order-form/page.md` and
   `docs/nav-map/screens/order-form/images/order-form.png`.
4. Link it from the area file under `## Screens`: `- [New order](screens/order-form/page.md)`.
   Commit both files.

page.md lists each callout's `#id` (`#save-button`), element, type and description, then the
elements not on the screen and why. A missing description renders as **MISSING**: fix it in the
page definition and rerun. Cite elements by `#id` in tickets and flow notes. Capture the screens
people need, not every state: screenshots are binary files in git.

## Maintenance rules

- A flow that no longer matches the app is fixed in the map in the same session, not patched in
  the one spec that failed. Note what changed.
- Keep **Used by**, Steps and Notes in line with the code. Fill Preconditions and Teardown for
  any flow that changes data.
- Grep before adding a flow or an API row; extend the existing entry.
- After merging main, `git diff origin/main -- apps/<app>/docs/nav-map.md apps/<app>/docs/nav-map`
  shows only your own changes. NEVER resolve a nav-map conflict by taking your side wholesale.
- Commit and push at the end of any session that touched the map.

## Starting an area

`npm run new-app` ships `docs/nav-map.md`, `docs/nav-map/README.md`, `_environment.md`,
`_auth.md` and `_api.md`, with nothing filled in for the app. Routes and locators are captured
from the running app, never guessed. A new area file:

````markdown
# Nav map: Orders

Creating, editing and cancelling orders (`/orders/...`).

## Screens

- [New order](screens/order-form/page.md)

#### flow: create-order
**Status:** unverified (explored <date>, <env>, <ticket>)
...
````

and its row in `docs/nav-map.md`:

```markdown
| [`orders.md`](nav-map/orders.md) | Creating, editing and cancelling orders |
```

API endpoints go in `docs/nav-map/_api.md`, from the network panel of a codegen session or from
the dev team. NEVER infer them from route names.
