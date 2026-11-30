# Nav map: format and rules

The nav map lives in the **test repo** at `docs/nav-map.md`. This file is the format and the
rules; the map itself is living, committed data that grows every session.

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
host that differs per environment) go under `### Environment quirks` at the top of the map,
each as a `####` entry with **Added**, **Affects**, **Symptom**, **Fix** and **Used by**.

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
- After merging main, `git diff origin/main -- docs/nav-map.md` must show only your own
  additions and edits. Never resolve a nav-map conflict by taking your side wholesale: it
  deletes other people's flows.
- Commit and push at the end of any session that touched the map.

## Starter skeleton for `docs/nav-map.md`

This repo ships `docs/nav-map.md` already in this shape. **Nothing in it is filled in for your
app**: routes and selectors must be captured from the running app, never guessed. Fill flows
in the order the team actually needs them. Three accurate flows beat a complete map of
guesses.

````markdown
# Nav map

### Environment quirks

(none recorded yet)

### Auth

#### flow: login
**Status:** unverified
**Persona:** any
**Route:** `/login` (LOGIN_PATH)
**Notes:** Handled by `tests/auth.setup.ts`; specs should not touch this flow directly.
If post-login routing depends on account config, never assert on where login lands you:
land, then navigate explicitly to the route under test.

### <Feature area>

#### flow: <outcome-name>
**Status:** unverified
...

### API endpoints

Most coverage should live here. Record endpoints as they get used.

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| | | | | |
````

Get real API paths from the network panel of a codegen session or from the dev team. Do not
infer them from route names.
