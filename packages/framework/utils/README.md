# utils/

App-agnostic helpers.

| Path | What it is |
|---|---|
| `wait/wait.ts` | Waits on a condition: a loader clearing, a toast. Never a fixed sleep. |
| `timeouts.ts` | Named timeout constants and `scaled()` (`QA_TIMEOUT_SCALE`) |
| `generators/fakerUtils.ts` | All synthetic test data (names, emails, phones, passwords) |
| `dates.ts` | Date helpers for tests |
| `helpers/` | `ariaSnapshot.ts` (save one region's accessibility tree, masked), `safely.ts` (cleanup that never hides the original error) |
| `manual/` | Screen manuals: `ScreenManual`, `CalloutIds`, `CalloutLayout`, `ScreenPage` |
| `commands/` | `RunCommandRegistry`: verified per-test run commands |
| `scaffold/` | `AppScaffolder`: `npm run new-app` |
