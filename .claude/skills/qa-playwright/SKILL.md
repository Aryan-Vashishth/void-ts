---
name: qa-playwright
description: >-
  Turn a Jira ticket, story or epic into runnable Playwright tests against the configured QA
  environment, then report which acceptance criteria are covered by automation and which
  still need a human. Use this whenever someone gives a Jira ticket key and asks to test, QA,
  verify, or regression-check it; asks to write, update, or extend tests for a feature; asks
  to re-test after a dev fix; or asks what still needs manual testing. Also use it whenever
  the request touches Playwright, test plans, test cases, test coverage, traces, navigation
  paths, or QA of a feature in the application under test, even if Playwright is never
  mentioned by name.
---

# QA: Playwright runner

Takes a Jira ticket, produces or extends a Playwright spec, runs it against the configured QA
environment (`TEST_ENV`), and hands back a coverage table telling QA exactly what is left to
do by hand.

## What this is for, and what it is not

This exists to remove the repetitive part of QA (clicking the same regression paths every
sprint) so the team spends its time on exploratory testing, integration edge cases, and
judgement calls.

It does **not** decide whether a ticket passes. A green run is evidence, not a verdict. The
QA engineer reads the report and decides. Never write "ticket can be closed."

It does not build or run the application. Tests execute against a deployed environment.
There is no local app build and no database involved. That is deliberate, and reintroducing
any of it defeats the purpose.

Red-green (deliberately breaking the code to prove a test catches it) is a **developer**
discipline in the app repo. QA's equivalent signal is the same test failing when the
feature is broken.

## Working agreement

**One Claude Code session per ticket, one QA engineer, start to finish.** Plan, write, run,
dev fixes, re-run, close: all in that session. This is what makes test cases get
*maintained* rather than recreated each sprint, which is the core problem this solves.

Run the session from the **test repo**, not an application repo. If the working directory is
an application repo, stop and say so: that is the wrong place and nothing here works
correctly from it.

If a session runs long and context fills, write everything durable back to the repo
first (specs, nav map entries, and a short note on the ticket) so a fresh session can
resume without losing ground. Never carry undocumented state in conversation.

## Before you start

Check: `playwright.config.ts` exists, `playwright/.auth/<TEST_ENV>/` has saved session
files, and `env/.env.<TEST_ENV>` has `BASE_URL` and persona credentials.

If any of that is missing, stop and point at `references/setup.md`. Do not improvise an
environment: a half-configured run produces failures that look like bugs and burns the
team's trust in the whole approach.

## Engineering rules

The platform must stay clean and readable for years, tests included. Before changing anything
under `core/`, `pages/`, `utils/`, `fixtures/`, `scripts/` or `tests/unit/`, read
`references/engineering-rules.md` (the rules) and `references/framework-architecture.md` (where
things live). The ones broken most often:

- **Strict OOP.** Behaviour that varies by kind is a method on a class, chosen by
  polymorphism: never a `switch`/`if` chain on a kind or type string. A new action, query or
  locator strategy is a new class; the runtime does not change. Elements describe, actions
  execute; no execution policy on a capability.
- **Nothing hardcoded.** Env data through `requireEnv`, locators only in registries or page
  objects, no app-specific selector or wait in framework code, named constants for tunables.
- **Logging at every level** through `@void.01/advanced-logger` with the category that names the
  act (`info.checkbox`, `error.failed`, ...): debug for mechanics, info for what the user did,
  warn for degraded, error naming the failed step. Never `console.*`.
- **Unit tests** for every framework change, offline (`npm run test:unit`).
- **Decisions are recorded** in `docs/decisions/` (ADR) in the same change, and this skill and
  `ARCHITECTURE.md` are updated when layout, layers or rules change.

---

## Workflow

### 1. Gather the full ticket context

Fetch the issue with the Atlassian tools (`getJiraIssue`). Then, before reading anything
into it, walk the tree:

- **If it is an Epic**: find its children (`searchJiraIssuesUsingJql` with
  `parent = <KEY>`, and check `"Epic Link" = <KEY>` for older-style links). Plan across the
  whole epic, but run per story. An epic-wide single run produces a report nobody can act
  on.
- **If it is a Story or Task**: fetch its subtasks and any linked issues. A
  "blocks" or "relates to" link often carries a constraint the AC omits.
- **Always read the comments.** They carry the real detail: a developer explaining what
  actually changed, a previous QA round's finding, a scope cut nobody updated the
  description for.
- **Read a `## Notes` section if present.** It holds rationale and background attached to
  the ticket that isn't itself a testable criterion (a compliance citation, why a limit is
  set where it is): useful context, not something to turn into a test.

State what you found before planning: "PROJ-123 is a story with 3 subtasks; subtask 2 is
back-end only, so it has no UI criteria."

#### Attachments and references

If the description, AC, or comments say **"see attached"**, "as per design", "refer to the
mockup", or point at a screenshot, Figma frame, or document, **get it before planning.**

Try the issue's attachment metadata and fetch what you can. If an attachment cannot be
retrieved or rendered (a binary, a Figma link behind auth, an image you cannot see),
**stop and ask the QA engineer to drop it into the chat.**

Do not infer what a design shows. A test written against a guessed layout asserts the wrong
thing and passes, which is worse than no test because it hides the bug it was meant to
catch. Say plainly: "AC2 references an attached mockup I can't open. Paste it in and I'll
continue."

#### When the ticket has no proper acceptance criteria

Older tickets often predate any AC template, so expect prose descriptions, or a title and
nothing else. Handle it like this:

1. Reconstruct candidate criteria from whatever exists: description, comments, subtask
   titles, linked PR if referenced.
2. Present them as **inferred**, clearly labelled, and ask the engineer to confirm, correct,
   or fill gaps: "No structured AC on this one. Here's what I read from the description
   and comments. Confirm before I write anything."
3. Name the ambiguities explicitly rather than resolving them silently. "The description
   says the status updates, but not which status field."
4. If the ticket is too thin to reconstruct anything defensible, say so and ask for the AC.
   Do not fill the gap with plausible-sounding guesses.

Once confirmed, offer to paste the reconstructed AC back onto the ticket as a comment
(`addCommentToJiraIssue`); ask first. It turns a one-off reconstruction into a permanent
record, and it shows the team what the template is for.

For new tickets, `references/acceptance-criteria-template.md` is the format product is asked
to use. Point at it when what you got falls short.

### 2. Build the test plan and get it confirmed

Turn each criterion into one or more scenarios. For each, state:

- the persona it runs as
- the precondition (what data must exist)
- the action
- the observable outcome
- **the layer**: API, UI, or manual-only

Present it as a short table and ask the engineer to confirm or correct it. This is the
cheapest place in the whole process to catch a misread. Do not skip it.

Decide the preconditions here, by "Test data", "Environment data" and "Shared data writes"
in `references/writing-specs.md`: which records the test creates, which shared ones it reads
from env keys, and whether it changes anything shared (and so needs an opt-in flag and a
restore). Changing that after the spec is written means rewriting it.

### 3. Search for existing coverage before writing anything new

This step is the point of the skill. The usual failure of QA automation is that test cases
get rewritten from scratch each sprint instead of maintained, so coverage never accumulates
and nobody trusts the suite.

Search the repo for specs touching the same feature area, persona, or route. Grep for the
route path, the nav map flow name, and key field labels.

Then decide, and say which you chose and why:

- **Extend an existing spec**: the default when the feature area already has one.
- **Update an existing test**: when behaviour genuinely changed. Update the assertion;
  never leave the old one behind as a duplicate.
- **New spec file**: only when this is a genuinely new feature area.

If an existing test now contradicts the ticket's AC, surface it: either the ticket is a
breaking change nobody flagged, or the old test encoded a bug. Raise it rather than silently
overwriting.

### 4. Pick the cheapest layer that proves the criterion

1. **API test**: no browser, no login flow, fast and stable. Use the `request` fixture.
   Anything that is really "given this input, does the system store or return the right
   thing" belongs here: status transitions, validation, permissions, calculations.
2. **UI test**: only for criteria genuinely about the user journey: does the field appear,
   is the button enabled, does the tab show for this role.
3. **Manual**: visual polish, exploratory paths, anything needing a real third-party system
   on the other end, anything email-dependent beyond a test-inbox check.

Say which criteria you are pushing to manual and why. That list is half the value.

If an AC is already tagged `[manual-only: reason]` on the ticket, take that at face value
instead of re-deriving it: product flagged it as in-scope but not inline-automatable (a
long wait, an external system, a config check). Still sanity-check the reason before
accepting it; it saves the re-derivation, not the judgement call.

### 5. Resolve the click path from the nav map, and write back what you learn

The nav map lives in the **test repo**, not in this skill. It is living, committed, shared
data; the skill carries only the format and the rules (`references/nav-map-template.md`).

It is an index plus one file per app area. Read `docs/nav-map.md` (the index, short), then
open only the area file you need under `docs/nav-map/`, or grep that folder for
`#### flow: <name>` (or a route or label). Read only the matching entry and use the named
flow. Never read every sub-map. Do not invent selectors or URLs. Quirks, login and API
endpoints have their own files (`_environment.md`, `_auth.md`, `_api.md`), and an area's
screen manuals (`docs/nav-map/screens/<screen>.md`: annotated screenshot, numbered
components, what each does) show what is on a screen before you explore it live.

**If the flow is missing, capture it and write it back.** This is not optional: it is how
the map becomes shared knowledge instead of one person's notes:

```bash
npm run codegen -- --load-storage=<persona>
```

(resolves `BASE_URL` from `env/.env.<TEST_ENV>` and the storage-state slot to
`playwright/.auth/<TEST_ENV>/<persona>.json` automatically; see `references/setup.md`.)

For a single region you need locators from, `saveAriaSnapshot(region, name)`
(`utils/helpers/ariaSnapshot.ts`) on just that dialog or grid is cheaper than a full-page
dump.

Walk the flow, take the locators, and add an entry to the area's file under `docs/nav-map/`
in the documented format (a new area gets its own file and a row in the `docs/nav-map.md`
index). Mark it `unverified` until a test using it passes, then flip it to `verified` citing
that run: `verified (<date>, <env>, docs/runs/<stamp>.json)` (see
`references/nav-map-template.md`).

That two-state rule carries real weight. Anything written into the map propagates to every
future run and every other engineer, so an unverified capture must be visibly unverified
rather than quietly treated as truth.

**If a flow in the map no longer matches the app, fix the map in the same session**, not
just the one spec that broke. A stale map degrades every future run, and fixing it once is
the entire return on having a map.

Prefer role- and label-based locators. If codegen falls back to a CSS or nth-child selector,
that element needs a `data-testid` in the app. Note it in the flow entry and raise it with
the dev team; it is a two-line change that makes the test permanent.

At the end of any session that touched the map, tell the engineer to commit and push it. The
learning only compounds if it is shared.

### 6. Write the spec

Follow `references/writing-specs.md`. The rules that matter most:

- Role- and label-based locators over CSS. Generated class names churn; accessible names
  mostly don't.
- No fixed waits. Playwright auto-waits; `waitForTimeout` is how a suite becomes flaky and
  how QA stops believing it.
- Prefer data the test creates. A shared QA environment changes under you at any time, so
  never assert on a pre-existing row. A shared record you can't avoid comes from an env key
  through `fixtures/envData.ts` (`requireEnv`), added to every `env/env.*.example` file.
- Every assertion must be able to fail on the bug: the action changes something, a list is
  non-empty before `every()`, absence waits for a positive signal first. See "Assertions
  that can fail" in `references/writing-specs.md`.
- Page Object Model for every new or touched spec: screen interactions live in
  `pages/appPages/` (each extends `pages/BasePage.ts`), specs get them from
  `fixtures/pageFixtures.ts`, locators are declared in the page object's constructor, and
  assertions stay in the spec. No inline locators in specs. See
  "Page objects" in `references/writing-specs.md`.
- Log through `@void.01/advanced-logger`, and use all of it. See "Logging" below.

#### Logging

Every line goes through `@void.01/advanced-logger` (0.6.0+, a dependency in `package.json`), in
specs, page objects, helpers, fixtures, scripts (CLIs like `pr-check` and `dashboard` included),
config and CI steps, bootstrap lines included (`[env]`, `[personas]`, `[otp]`, ...). Never
`console.*` or `process.stdout.write`: they aren't tagged to a test, aren't attached on failure,
and never reach `partial-trace`/`debug-trace`/`full-trace`/`jsonl`. The repo has none today;
keep it that way. A module skips the import only when it has nothing to report (pure data or
formatting helpers such as `utils/dates.ts`, `utils/generators/fakerUtils.ts`), and a page
object logs through `this.ui` instead of importing the logger for actions. Waits, cleanups and
data lookups do log: a wait announces itself (`info.wait`) and its outcome (`resolved` /
`timeout`), `safely()` logs a failed cleanup (`error.failed`), and `requireEnv` logs the missing
key (`error.validation`) before throwing.

The aim is a log a QA engineer can read on its own to follow what happened and why a test
failed, without opening the trace. Use the logger's structure for that, not long `info.log`
strings.

**Where `test` comes from.** In specs, take `test` and `expect` from `fixtures/pageFixtures.ts`.
It is built on the logger's `test`, so per-test tagging, the `TEST START`/`TEST END` banners and
the log attached on failure come with it. Don't merge the logger's `test` in again.

**User actions go through `this.ui`** (`core/runtime/PlaywrightHelper.ts`) in page objects:
`click`, `openDropdown`, `selectOption`, `selectNativeOption`, `fill`, `typeSequentially`,
`press`, `navigate`. Each one logs the action at INFO under its own label (`CLICK [>]`,
`INPUT`, `DROPDOWN`, `NAVIGATE [=>]`), the locator and full value at DEBUG, masks passwords,
and logs the breadcrumb when it changes (when `QA_BREADCRUMB_SELECTOR` is set). Pass
`{ label }` when the locator has no readable text, so the line doesn't say "unnamed
element". Only when you genuinely can't use `this.ui` (a dispatched click, a hover-opened
menu, `mouse.wheel`), log that action yourself with the matching method below.

**Pick the action that says what the line is.** Each has its own label and color, so the log
reads at a glance:

| Kind | Use for | Methods |
|---|---|---|
| Interaction | anything `this.ui` doesn't cover | `click`, `hover`, `checkbox`, `toggle`, `dropdown`, `input`, `text`, `clear`, `key`, `upload`, `password` |
| Navigation | where the test went | `navigate`, `tab`, `frame`, `breadcrumb` |
| Observation | waiting on the app, and what it returned | `wait` (a long wait starting), `search`, `result` (an API response, a computed value) |
| Verification | right before each assertion | `verifying` ("rows (9507) = records (9507)") |
| Data | grid and table contents | `grid`, `table`, `row` |
| Outcome | how a step ended | `success`, `complete`, `resolved` / `failed`, `error`, `timeout`, `validation`, `fallback`, `skip` |

Plain `info.log` / `warn.log` is for narration that fits none of these.

**One event, one call: heading plus fields.** Every action takes a heading and then fields
(an object, a `Map`, or `fields('k', v, ...)` pairs), and logs them as a tree under that
action's label. Don't build long strings, and don't split one event over several lines:

```ts
info.success('Export downloaded', { records: 9507, rows: 9507, MB: 0.9, seconds: 35 });
error.failed('Export', fields('endpoint', '/api/orders/export', 'code', 500, 'message', msg));
info.result('Export job start', { code, message });
warn.skip('Orders: the grid has no data, export skipped');
```

**Tables for rows of data.** `info.table(rows, 'Title')` (the title is required) prints the
table and also writes it to `logs/<date>/attachments/csv|json/`, uncut. Use it for grid
contents, API result sets, anything you'd otherwise print row by row.
`info.result('Search hits', rows)` does the same under a result heading.

**Choose the level on purpose.**
- `info`: steps a reader needs, outcomes, and what each assertion checks.
- `warn`: something off that doesn't fail the test: a retry, a fallback, an empty grid,
  a 429, a value still pending.
- `error`: the failure itself, with the details (`failed`, `timeout`, `validation`).
- `debug`: high-volume or low-level detail (each poll, each loader wait, raw locators,
  full payloads). It goes only to `debug-trace` and `full-trace`, so use it freely.

**Secrets.** Put values in fields, not in message text: fields are redacted by key at any
depth (`redactKeys` in `logger.config.ts`), while free-text masking is pattern-based. Use
`info.password(value)` when a secret must be shown as present. Never log credentials or OTP
codes in message text. Never log a raw API response body or whole object: log an allowlisted
set of fields. Existing API clients may log raw bodies internally; remove or suppress that
logging before making a call whose response could contain secrets, since key-based redaction
misses names like `privateKey` or `certificate`. `this.ui.fill` keeps a secret out of
Playwright's own records (the HTML report's step title, the trace's action list) when the
input is `type=password` or its name matches `SECRET_FIELD` in `PlaywrightHelper.ts`
(password, secret, token, OTP). For any other field that takes a secret, call
`fillSecret(locator, value)` from the same file, with a comment saying why; never a raw
`locator.fill()`, which puts the value in the report even with trace, screenshot and video
off. Turn those off too (a top-level `test.use`) when the page renders the secret.

**Long lines.** INFO lines over `infoLogsCharLimit` (500 here) are cut on the console and in
`partial-trace`, while `debug-trace` and `full-trace` keep the full text. If a line keeps
hitting the limit, make it a tree or a table rather than raising the limit.

**Config.** `logger.config.ts` lists every option with its type and default (written by
`npx @void.01/advanced-logger init`). Change values there, or for one run with `VOID_LOG_*`
env vars (e.g. `VOID_LOG_LEVEL=debug` to see debug lines on the console). Don't call
`configure()` in specs.

### 7. Run it

Default to the **standard** profile (headless, traces on, video on failure). Mention the
alternatives once, then stop asking:

```bash
npx playwright test <spec-path> --project=<persona> --retries=0 --max-failures=1   # one spec, one persona, while debugging
npm test -- <spec-path> --project=<persona>   # standard: the default
npm run test:watch                            # UI Mode, for watching it happen
npm run test:fast                             # big regression sweeps
npm run report                                # serve the HTML report on localhost
```

Always pass `--project`: every persona project collects every spec, so without it each
persona's setup login runs too. Never pass `--reporter`: it replaces the config's reporters
and drops the HTML report and the `docs/runs/` record.

If the engineer says nothing about run mode, use standard. Ask only when the ticket is
clearly one where watching matters (a complex multi-step form, or a bug nobody can
reproduce). One question maximum, never per test.

**`env/settings.env` is shared and committed: do not leave edits to it in a commit or PR.**
It holds the team-wide `TEST_ENV`, `QA_PROFILE`, `QA_BROWSER` and `QA_SLOWMO`, and a change
to it changes everyone's next run, so it is changed deliberately, not as a side effect of
one person's run:

- To change a setting for one run, set it in the shell instead, in the cross-platform form
  the npm scripts use (for example `npx cross-env QA_BROWSER=edge npm test`, or
  `npx cross-env TEST_ENV=staging npm test`; works in PowerShell, cmd.exe and bash). A shell
  value always wins, so the file never needs editing.
- If you edited `env/settings.env` locally to try something, revert it before committing:
  `git checkout -- env/settings.env`. Before every commit or PR, check `git status` for it.
- Claude: before committing or raising a PR, if `env/settings.env` is modified, say so and
  revert it unless the engineer confirms the change is meant for the whole team.

`references/playwright-capabilities.md` has the full option set if they want to change
defaults.

### 8. Triage every failure before reporting it

A red test means one of three things. Work out which, and say which:

- **The feature is broken**: a bug. Draft repro steps for the Jira comment and attach the
  trace.
- **The test is wrong**: bad selector, wrong assertion, stale nav map. Fix it, and fix the
  map if that was the cause.
- **The environment is wrong**: expired session, missing seed data, the environment
  mid-deploy. Fix setup, re-run.

Read the error message first. `error-context.md` is a full-page snapshot; open it only if the
error doesn't explain the failure, and search it rather than reading it whole.

**Never make a test pass by weakening it.** Do not loosen an assertion, add a `skip`, or
delete a failing case to get a green board. If a test cannot pass honestly, report it red and
explain why. Use `test.fixme` for a confirmed bug so it stays visible as outstanding work
rather than vanishing. A suite that is green because it stopped checking is worse than no
suite, and it will destroy the team's trust the first time a bug ships behind it.

### 9. Hand off the coverage table

End every run with this, and nothing more elaborate:

```
Ticket: <KEY>: <summary>
Ran against: <env> at <timestamp>

| AC | Scenario | Layer | Result |
|----|----------|-------|--------|

Automated and passing: <n> of <m> criteria
Failing (likely bugs): <list, with repro steps>
Still needs manual testing: <list, with the reason for each>
Report: http://localhost:<port>
Specs touched: <files, extended or new>
Nav map: <flows added or updated; commit these>
```

The "still needs manual testing" column is the most important line. It is what lets the
engineer finish the ticket instead of wondering what they missed.

#### Write the coverage record

Immediately after presenting the table above, write `docs/coverage/<TICKET>.json`. This
feeds the QA dashboard (`npm run dashboard`), which is otherwise blind to everything this
session just did. Schema and rationale: `docs/coverage/README.md`. Overwrite any existing
file for this ticket rather than creating a second one.

```json
{
  "ticket": "<KEY>",
  "date": "<YYYY-MM-DD of the newest run the counts rest on>",
  "engineer": "<whoever ran this session>",
  "ac_total": <m>,
  "ac_automated": <n>,
  "ac_manual": <m - n>,
  "tests": [
    { "layer": "api" | "ui", "file": "<path, relative to repo root>" }
  ],
  "notes": "<optional: the manual ACs and why, in one or two sentences>"
}
```

Take `ac_total`/`ac_automated`/`ac_manual` straight from the coverage table you just wrote;
don't recompute them. An AC counts as automated only if a passing test asserts all of it, as
the persona it names, and would fail if the behaviour broke. A `test.fixme`, a skipped test,
a proxy check, or an AC with an unchecked part (a DB value, a visual, a persona that wasn't
run) is manual. `tests` is every spec file this session touched or added for this ticket,
each tagged with the layer chosen in step 4. Commit this file with the rest of the session's
changes; it is not optional and not something to defer to "later."

### 10. Before you open or update a PR

Run this after the last code change, and again after every merge from main. Reviewers check
each of these on every PR; finding them yourself saves a review round. Fix what fails
before pushing.

1. **`npm run check`** (`scripts/pr-check.mjs`), after committing; add `-- --body <file>`
   when the PR description isn't posted yet. It compares the committed branch with
   `origin/main` and reports: an env key missing from one of the `env/env.*.example` files,
   or a new `requireEnv` key missing from any of them; run records committed but not cited,
   cited but not committed, or deleted while still cited; a changed spec whose newest run
   has a failure, or whose code (the spec, the page objects, helpers and fixtures it runs)
   changed after that run, judged from the record's `commit` and the blob of each
   `uncommitted` path; shared code under `pages/`, `utils/` or `fixtures/` changed with no
   run of the specs that use it; a `#### flow:` heading gone from the nav map; a
   ticket-named spec; coverage counts that don't add up, a record listing a spec the branch
   deleted, or a `date` older than the newest run of that record's tests; a prod record; an
   address in code. Fix every ERROR. For each WARN you leave, say why in the PR.
   `npm run check -- --uses <spec>` shows what it thinks a spec depends on.
2. **Specs act through page objects.** Both of these print nothing. The `^\+` anchor
   limits each to added lines, so replacing an old violation with the `this.ui` call
   doesn't fail the check:
   `git diff origin/main -- tests | grep -E "^\+.*(\.(click|fill|press)\(|page\.(goto|locator|getBy|keyboard)|waitForTimeout|console\.)"`
   `git diff origin/main -- pages | grep -E "^\+.*(this\.page\.(keyboard|mouse|goto)|waitForTimeout|console\.)"`
   And no `console.*` anywhere else (everything logs through `@void.01/advanced-logger`):
   `git diff origin/main -- utils fixtures scripts playwright.config.ts global-setup.ts | grep -E "^\+.*(console\.|process\.std(out|err)\.write)"`
3. **The three that need judgement** (marked with a dagger in
   `references/pre-pr-self-review.md`): the run evidence covers every env and persona the
   PR claims, with nothing it ran changed since; `docs/coverage/<KEY>.json` matches step
   9's rule for "automated"; changed shared code ran where it's used, or moved to its own
   PR from main. The checker narrows these (it names the stale files and the specs not
   run); it doesn't settle them.
4. **The words match the code.** Re-read the PR body, the spec header and the doc comments
   of changed page-object methods against `git diff origin/main --stat`: test counts
   (`auth.setup` is not a test), the fixme list, env keys, what the spec changes on shared
   data, and which env each run used. A record without a `commit` field can't be checked
   mechanically: state the head you ran on.

5. **Framework changes meet the engineering rules.** When the PR touches `core/`, `pages/`,
   `utils/`, `fixtures/` or `scripts/`: `npm run typecheck`, `npm run locators -- --check` and
   `npm run test:unit` pass (the architecture rules run there); new behaviour has unit tests;
   no new `switch` on a kind; a decision that shapes the code has an ADR in
   `docs/decisions/` with its index row; `ARCHITECTURE.md` and the skill's
   `framework-architecture.md` match the new layout. Checklist:
   `references/engineering-rules.md`, "Every change".

Report the five answers to the engineer before the PR goes up.

### 11. Re-test in the same session after a fix

When the engineer says the dev pushed a fix:

- re-read the Jira comments for what actually changed
- add a scenario if the fix revealed a gap the original plan missed
- re-run and diff against the previous result
- name any test that went green **without** a code change: that is usually flakiness or
  environment drift, and it is worth knowing about

---

## App-specific rules

List the domain rules of the application under test here: the facts about how the product
behaves that, if gotten wrong, produce tests that look right and assert nonsense. Keep each
one short and testable. Replace the generic examples below with your own as you learn them.

- **Post-login landing may vary.** If routing after login depends on account config, assert
  only that login left the login page, then navigate explicitly to the route under test.
- **Status fields that look alike are asserted separately.** If a record carries more than
  one status (for example an internal status and an external one joined by a mapping),
  never treat one as a proxy for the other.
- **A super-admin is not a substitute persona.** Testing user-facing behaviour as a
  super-admin often bypasses the permission and visibility logic under test, so it passes
  where the real user would fail. Use it only when the criterion is about admin behaviour.
- **No real customer data.** Never put real customer names, emails, or values in fixtures.
  Use Faker (`utils/generators/fakerUtils.ts`) and a catch-all test inbox for any address a
  test needs to receive mail at.

If a ticket turns on product behaviour you are unsure of, consult the product docs or a
knowledge-base skill if one exists, rather than guessing.

## Credentials

**Never ask for, accept, or write down a password in the conversation.** If an engineer
offers to paste one, decline and point them at the ad-hoc login:

```bash
npm run auth:adhoc
```

That opens a real browser, the engineer signs in themselves, and Playwright saves only the
session to `playwright/.auth/<TEST_ENV>/adhoc.json`. The password never enters the
transcript, a file, or the repo.

Standing persona credentials live in each engineer's local `env/.env.<TEST_ENV>`, sourced
from the team's shared secret store. Never in the repo, never in chat.

## Reference files

- `references/setup.md`: one-time repo and persona setup. Read when the environment check
  fails.
- `references/writing-specs.md`: Playwright conventions for this codebase. Read at step 2
  for the data sections, and in full at step 6.
- `references/pre-pr-self-review.md`: how to check the three judgement items in step 10.
  Read at step 10, before every PR.
- `references/engineering-rules.md`: strict OOP, boundaries, readability, nothing hardcoded,
  errors, logging levels, tests, packages. Read before any framework change and at step 10.
- `references/framework-architecture.md`: the layer map, how a step runs, and where each new
  thing goes. Read before adding a file under `core/`.
- `docs/decisions/`: the architecture decision records (why the code is shaped as it is). Read
  the one a rule cites before arguing with the rule; add one for a new decision.
- `references/playwright-capabilities.md`: full option set and the three run profiles. Read
  when someone asks to change how runs behave.
- `references/acceptance-criteria-template.md`: the format product writes AC in. Point at it
  when a ticket is too thin, and use it as the shape for reconstructed AC.
- `references/nav-map-template.md`: layout (index plus per-area sub-maps), entry format,
  screen manuals and rules for the nav map in the test repo.
  Read when creating the map, adding a flow, or marking one verified.
- `docs/coverage/README.md`: schema for the per-ticket coverage record written in step 9.
  Read before writing one for the first time.
- `ARCHITECTURE.md`: how config, auth, projects, logging and the run recorder fit together.
  Open only the section you need.
- [`@void.01/advanced-logger`](https://www.npmjs.com/package/@void.01/advanced-logger):
  the logger itself (see "Logging" under step 6: always this, never `console.log`). Its own
  README covers the two entry points (`info`/`warn`/`error`/`debug`/`fields`/`configure` for
  page objects and helpers; the `/playwright` entry's `test`/`expect`, merged into the page
  fixtures' `test` in specs), every action and its heading-plus-fields form, tables and their
  CSV/JSON attachments, `logger.config.ts` layering, the `init`/`backups`/`restore` CLI, and
  output targets (console, `partial-trace`/`debug-trace`/`full-trace` as `PT-`/`DT-`/`FT-`
  files, JSONL). `ARCHITECTURE.md` ships inside the npm package for the internals (dispatch
  pipeline, sinks, caller resolution, the Playwright fixture) if the README alone doesn't
  answer it.
