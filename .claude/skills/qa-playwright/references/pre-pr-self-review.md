# Pre-PR self-review: the judgement items

SKILL.md step 10 is the checklist. `npm run check` does the mechanical part; this file
covers the three items that need judgement (marked with a dagger there), which the checker narrows but
can't settle. Read it at step 10, before every PR and after every merge from main.

## 1. Is the run evidence current?

A run record proves only what it ran. It is current when **no change to the code it ran
landed after it**. That code is the spec, its page objects, and the helpers and fixtures
they call.

- A record made before your last review fix does not cover that fix, even if the fix "only
  touched a locator". Re-run the affected tests and cite the new record.
- A merge from main that changes nothing your tests call needs no re-run. Say so in the PR
  ("merged main at <sha>; it touches nothing under <paths>, so the run of <stamp> stands").
  A merge whose conflict you fixed in code needs one.
- The record must cover every env and persona the PR claims. "Passes on dev and staging"
  needs a record from each. Cite each record by the `testEnv` it actually recorded.
- A record with a failed test does not verify that test's AC or flow, even when the rest
  passed. Cite the run where it passed, or say it's open.
- If you can't re-run (no env keys, an environment down), don't cite an older record as if it
  were current. Write "not re-run since <sha>, because <reason>" and leave the nav-map flow
  at its previous Status.

Run records store `commit` (HEAD when the run started) and `uncommitted` (each locally
edited path with the blob hash of what ran), and `npm run check` compares them with the
code being pushed: it names the stale files, and WARNs when a record ran with edits it
didn't hash. A record without `commit` can only be
checked by comparing its `timestamp` with `git log` on the files it ran; say so, and state
the head you ran on in the PR body.

## 2. Do the coverage counts match the tests?

Go through the ACs one by one and ask: **if this behaviour broke tomorrow, would a test in
`tests` fail?**

- Yes, for the whole AC, as the persona it names: automated.
- Only for part of it (the UI half of a "UI and DB" AC, one of two personas, one of three
  modules): manual, with the missing part named in `notes`.
- The test is `test.fixme` (or carries any `test.fail` annotation), was skipped in the cited
  run (an opt-in flag that wasn't set, a missing env key on the envs you ran), or checks a
  stand-in (a toast instead of the saved value): manual. An opt-in test that the cited run
  enabled and passed is automated; what matters is the run, not the default. Check
  annotations and actual assertion outcomes: the run recorder labels expected failures as
  `passed`, which does not verify the AC or flow.
- The AC was checked by hand during the session: manual. The coverage record is about
  automation.

Then check the record itself: `ac_automated + ac_manual = ac_total`; `tests` lists every
spec for the ticket, API and UI; `date` is the newest cited run's date; `notes` describes
the current state in one or two sentences, not the session's history.

## 3. Changed shared code: who else uses it?

A change to a page object, helper or fixture changes every spec that uses it, including ones
nobody on this ticket is looking at.

1. `npm run check` lists, for each changed file under `pages/`, `utils/` or `fixtures/`,
   the specs whose import closure reaches it (imports, re-exports, fixture setup chains,
   opt-in suites included) and which of them no run on the branch executed.
   `npm run check -- --uses <spec>` shows the closure for one spec. If a consumer reaches
   the file some other way (a dynamic import, a string-built path), add it by hand:
   `git grep -l "<ClassName>\|<functionName>" -- tests pages utils fixtures`.
2. A handful of specs: run them, and cite the record in the PR.
3. Many specs, or ones you can't run (env keys you don't have, an environment that's down): pick
   one of these and say which in the PR.
   - Move the shared change to its own PR from main, with its own runs. This is the usual
     choice for `BasePage`, login, `pageFixtures` and `PlaywrightHelper`.
   - Keep existing callers on the old behaviour: add an option only your code path sets,
     defaulting to what main does today.
4. A type check (`npx tsc --noEmit`) shows the code compiles. It is not a run.

Update the doc comment of any method whose behaviour changed, and the **Used by** line of
any nav-map flow whose page object changed.
