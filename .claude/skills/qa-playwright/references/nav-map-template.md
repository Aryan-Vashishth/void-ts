# Nav map: format and rules

The nav map lives in the **test repo**. This file is the format and the rules; the map itself
is living, committed data that grows every session.

## Layout: an index and one file per area

The map is split so a reader opens only what it needs, never the whole map
(`docs/decisions/0014-nav-map-is-an-index.md`):

```
docs/nav-map.md                 the index: statuses, lookup, one row per sub-map. Read it first.
docs/nav-map/_environment.md    environment-wide quirks
docs/nav-map/_auth.md           login, OTP, sessions
docs/nav-map/_api.md            API endpoints
docs/nav-map/<area>.md          the flows of one app area (orders.md, user-admin.md)
docs/nav-map/screens/           screen manuals: <screen>.png + <screen>.md (generated)
```

- **Finding a flow:** read the index, open the one area file, or grep the folder for
  `#### flow: <name>`, a route or a label. Read only the matching entry.
- **A new area:** create `docs/nav-map/<area>.md` (kebab-case, named after the app's own
  section), start it with `# Nav map: <Area>` and a line on what it covers, and add its row to
  the index in the same change. A test fails while a sub-map is missing from the index.
- **A flow lives in exactly one file.** Moving it between files is fine; defining it twice
  fails `npm run check`.
- **Keep each sub-map under 400 lines.** Past that, `npm run check` warns: split the area into
  narrower ones (`orders.md` into `orders-create.md` and `orders-fulfilment.md`) and update the
  index.
- **Link the area's screens** (below) under a `## Screens` heading in the area file.

## Why it exists

Product writes **outcomes** ("when a user creates an order...") and the map translates each
outcome into the actual click path, once, centrally. Without it, either product writes
click-by-click steps in every ticket, or every spec re-derives the path and they silently
drift apart.

**The map is the single source of truth for how to get somewhere in the app.** Specs
reference flows by name. When the app changes, the map changes, and every spec using that
flow keeps working.

It is also the team's shared memory. One engineer captures a flow once; everyone else
inherits it. That only holds if entries get committed and pushed.

## The two-state rule

Every flow carries a status:

- **`unverified`**: captured from the app but no passing test uses it yet. Usable, but
  treat it as a hypothesis.
- **`verified`**: a test using this flow has passed. Trustworthy.

Anything written into the map propagates to every future run and every other engineer, so a
capture that has not been exercised must be visibly unverified. Promote it to `verified`
only after a test using it actually passes, and cite the run:

```
**Status:** verified (2026-11-18, dev, docs/runs/2026-11-18T09-57-58.046Z.json)
**Status:** unverified (explored 2026-11-18, staging, PROJ-123)
```

- The date is the run's date, not the day you wrote the entry. Name the env. If only some
  personas passed, name them.
- The cited record is committed on the same branch, ran the code you are pushing, and shows
  every test that uses this flow passing. A record of an earlier commit, or one where this
  flow's test failed, does not verify it.
- A flow can't be `verified` while **Used by** is empty: nothing has run it.
- When code that uses a flow changes, re-stamp it with a new run, or mark the changed part
  unverified in Notes.

## Capturing a flow

```bash
npm run codegen -- --load-storage=user
```

(`node scripts/codegen.mjs` under the hood: resolves `BASE_URL` from `env/.env.<TEST_ENV>`
and the storage-state slot to `playwright/.auth/<TEST_ENV>/user.json` automatically.)

Click the flow as a user would; codegen writes the locators as it goes. For one dialog or
grid, `saveAriaSnapshot(region, name)` (`utils/helpers/ariaSnapshot.ts`) gives its roles and
names without a full-page dump. Then:

1. Take the **locators**, not the generated test: the generated code is raw material.
2. Prefer `getByRole` / `getByLabel` over anything CSS-based.
3. If codegen falls back to a CSS or nth-child selector, the element needs a `data-testid`
   in the app. Record that in the entry's Notes and raise it with the dev team. It is a
   two-line change that makes the test permanent instead of fragile.
4. Write the entry, `status: unverified`, and commit.

## Entry format

Use this shape exactly, so specs and future sessions can rely on it.

````markdown
#### flow: <kebab-case-name>
**Status:** unverified (explored <date>, <env>, <ticket>) | verified (<date>, <env>, docs/runs/<stamp>.json)
**Persona:** user | admin | any
**Route:** <path relative to baseURL>
**Preconditions:** <data that must exist first, or "none">
**Steps:**
1. <action>: `<locator>`
**Success signal:** <the specific thing that proves it worked>
**Teardown:** <how to clean up, or "none needed">
**Used by:** <spec files and page objects referencing this flow>
**Notes:** <gotchas, known flakiness, data-testid requests, related flows>
````

Name flows after the **outcome**, not the buttons. `create-order`, not
`click-new-then-save`.

Environment-wide gotchas (an overlay that intercepts clicks, a short session lifetime, a
host that differs per environment) go in `docs/nav-map/_environment.md`, each as a `####`
entry with **Added**, **Affects**, **Symptom**, **Fix** and **Used by**.

## Screen manuals

A screen manual is a product-manual page for one screen: a screenshot with a numbered badge on
each component and a legend saying what each number does
(`docs/decisions/0015-screen-manuals.md`). It is generated from the element API's page
definitions, so it is regenerated, never edited:

1. Give each element its purpose where it is declared:
   `SAVE_BUTTON: clickable().describedAs('Saves the order and opens its summary')`.
2. Write a manual spec, tagged `@manual`, that brings the screen to the state worth showing and
   captures it:

   ```ts
   test('order form @manual', async ({ app }) => {
     await app.navigate('/orders/new');
     await new ScreenManual(app).capture(OrderFormPage, { screen: 'order-form', title: 'New order' });
   });
   ```

   `{ region: app.locate(...) }` captures one dialog or panel instead of the full page.
3. `npm run manuals` writes `docs/nav-map/screens/order-form.png` and `order-form.md`.
4. Link it from the area file: `- [New order](screens/order-form.md)`, and commit both files.

Elements of the page that are not on the screen are listed in the legend with the reason. A
missing description shows as a prompt: fix it in the page definition and rerun. Capture the
screens people need, not every state: screenshots are binary files in git.

## Maintenance rules

- A flow that no longer matches the app gets fixed **in the map**, in the same session it
  was found broken, not patched in the one spec that failed.
- When a flow is fixed, note what changed. The next person debugging a related failure will
  want it.
- `Used by` is what lets you judge blast radius before changing an entry. Keep it current.
- Keep Steps, Used by and Notes in line with the code and with each other. Fill
  Preconditions and Teardown for any flow that changes data.
- Before adding a flow or an API row, grep for it: extend the existing entry instead of
  adding a second one.
- After merging main, `git diff origin/main -- docs/nav-map.md docs/nav-map` must show only
  your own additions and edits. Never resolve a nav-map conflict by taking your side
  wholesale: it deletes other people's flows (`npm run check` fails a lost flow).
- Commit and push at the end of any session that touched the map.

## Starter skeleton

This repo ships `docs/nav-map.md` (the index) and `docs/nav-map/_environment.md`, `_auth.md`
and `_api.md` already in shape. **Nothing in them is filled in for your app**: routes and
selectors must be captured from the running app, never guessed. Fill flows in the order the
team actually needs them. Three accurate flows beat a complete map of guesses.

A new area file starts like this:

````markdown
# Nav map: Orders

Creating, editing and cancelling orders (`/orders/...`).

## Screens

- [New order](screens/order-form.md)

#### flow: create-order
**Status:** unverified (explored <date>, <env>, <ticket>)
...
````

and gets its row in the index:

```markdown
| [`orders.md`](nav-map/orders.md) | Creating, editing and cancelling orders |
```

API endpoints go in `docs/nav-map/_api.md`. Get real paths from the network panel of a codegen
session or from the dev team. Do not infer them from route names.
