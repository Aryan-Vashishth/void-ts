# scripts/

Node tooling. Apps reach these through `void <command>` (their npm scripts); the repository root
reaches `check` and `new-app` through its own npm scripts.

| File | Run as | What it does |
|---|---|---|
| `locators.ts` | `npm run locators -w apps/<app>` | Syncs or checks the app's locator registry |
| `discover.ts` | `npm run locators:discover -w apps/<app>` | Fills registry values from a live page |
| `codegen.mjs` | `npm run codegen -w apps/<app>` | Playwright codegen against the app's `BASE_URL` |
| `commands.ts` | `npm run commands -w apps/<app>` | Verifies and records per-test run commands |
| `dashboard.mjs` | `npm run dashboard -w apps/<app>` | The app's QA dashboard |
| `new-app.ts` | `npm run new-app -- <name>` | Scaffolds `apps/<name>` from `templates/app` |
| `pr-check.mjs` | `npm run check` | The pre-PR check, for every app |
| `run-recorder.mjs` | (reporter) | Writes `<app>/docs/runs/<stamp>.json` after every run |
| `redact-artifacts.mjs` | (CI) | Scrubs an app's secrets from its artifacts before upload |
| `nav-map.cjs` | (library) | The nav map's layout, for `check` and `dashboard` |
| `secretForms.mjs`, `zipTraceRedact.mjs` | (library) | Secret forms and trace-zip redaction |
