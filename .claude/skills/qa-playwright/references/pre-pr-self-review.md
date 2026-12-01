# Pre-PR self-review: the judgement items

SKILL.md step 10 is the checklist. `npm run check` does the mechanical part per app; this file
covers the three items it narrows but cannot settle. Read it at step 10, before every PR and
after every merge from main. Run records are `apps/<app>/docs/runs/<stamp>.json`.

## 1. Is the run evidence current?

A run record proves only what it ran: the spec, its element pages or page objects, the helpers
and fixtures it uses, the app's config, and the framework. It is current when no change to that
code landed after it.

- A record made before your last fix does not cover the fix. Re-run the affected tests and cite
  the new record.
- A merge from main that touches nothing your tests use needs no re-run. Say so in the PR
  ("merged main at <sha>; it touches nothing under <paths>, so the run of <stamp> stands"). A
  merge whose conflict you fixed in code needs one.
- The records MUST cover every env and persona the PR claims. Cite each by the `testEnv` it
  recorded.
- A record with a failed test does not verify that test's AC or flow. Cite the run where it
  passed, or say it is open.
- If you cannot re-run (no env keys, environment down), NEVER cite an older record as current.
  Write "not re-run since <sha>, because <reason>" and leave the flow at its previous status.

Records store `commit` (HEAD at run start) and `uncommitted` (each locally edited path with the
blob hash of what ran). `npm run check` compares them with the pushed code, names stale files,
and warns when a record ran with edits it did not hash. For a record without `commit`, compare
its `timestamp` with `git log` on the files it ran and state the head you ran on in the PR.

## 2. Do the coverage counts match the tests?

For each AC ask: if this behaviour broke tomorrow, would a test listed in `tests` fail?

| Situation | Counts as |
|---|---|
| Yes, for the whole AC, as the persona it names | automated |
| Only part of it (the UI half of a "UI and DB" AC, one of two personas) | manual, missing part named in `notes` |
| `test.fixme`, any `test.fail` annotation, skipped in the cited run, or a stand-in check | manual |
| An opt-in test the cited run enabled and passed | automated |
| Checked by hand during the session | manual |

The run recorder labels expected failures as `passed`: check annotations and actual assertions.
Then check the record: `ac_automated + ac_manual = ac_total`; `tests` lists every spec for the
ticket with app-relative paths; `date` is the newest cited run's date; `notes` describes the
current state in one or two sentences (`docs/coverage-records.md`).

## 3. Changed shared code: who else uses it?

A change to an element page, page object, helper, fixture or framework file changes every spec
that uses it, in every app for a framework file.

1. `npm run check` lists, per changed shared file, the specs whose import closure reaches it and
   which of them no run on the branch executed. `npm run check -- --uses <repo-relative spec>`
   shows one spec's closure. A consumer reached another way (a dynamic import, a string-built
   path): find it with `git grep -l "<ClassName>" -- apps packages`.
2. A handful of specs: run them through their app's npm scripts and cite the records.
3. Many specs, or ones you cannot run: choose one and say which in the PR.
   - Move the shared change to its own PR from main, with its own runs. Required for
     `BasePage`, `LoginPage`, any `fixtures/` file and anything under `frameworks/web-automation/`.
   - Keep existing callers on the old behaviour: an option only your code path sets, defaulting
     to what main does today.
4. `npm run typecheck` shows the code compiles. It is not a run.

Update the doc comment of any method whose behaviour changed, the **Used by** line of any
nav-map flow whose page or helper changed, and the verified commands of every changed spec
(`npm run commands -w apps/<app> -- <spec>`).
