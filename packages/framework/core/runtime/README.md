# core/runtime/

Executes against the browser.

| File | What it is |
|---|---|
| `VoidApp.ts` | The `app` fixture: `run()` actions, `read()` queries, `navigate()`, `locate()` (the one escape hatch, for retrying `expect`). Logs every step; names a failed step at error. |
| `PlaywrightHelper.ts` | The ONLY gateway to the browser for user-style interactions (`this.ui` in page objects). Logs each one with the logger category that names it; masks secrets. |

Rule: every element-API step goes through `VoidApp.run` or `VoidApp.read`. Page objects act only
through `PlaywrightHelper`.
