# 0018. Every recorded run command is verified

**Status:** Accepted (2026-12-01)

## Context
People need to rerun one test quickly, and a command typed from memory often fails (wrong
folder, wrong project name, a script whose option swallows the spec path). A list of commands
nobody ran is worse than none.

## Decision
- `npm run commands -w apps/<app> [-- <spec>...]` lists the app's tests, builds for each spec
  file and each test the command that runs only it, from the repository root, runs exactly that
  command, and records it only if it passed.
- A command that fails removes the test's existing record. The registry never lists a command
  that does not work.
- Data: `apps/<app>/docs/run-commands.json`. Rendered: `apps/<app>/docs/run-commands.md`: an
  index table, then per spec the whole-file command and one command per test, each in a
  fenced copy-paste block with what it runs and when it was verified. Both are generated, never
  edited.
- Each layer's commands use its npm script (`TestLayer.npmScript`): `test:fast` for ui and api,
  `manuals` for manuals.
- Verification runs set `VOID_RUN_RECORD=off`, so they add no run record. Nothing else differs
  from the recorded command.

## Consequences
Rerun the generator after a test changes. Its line numbers move, and the old command would
run a different test.
