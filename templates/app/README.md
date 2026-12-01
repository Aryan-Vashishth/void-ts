# Application under test

One application tested by this repository. Its name is in `app.config.cjs`; it is the folder
name under `apps/`. Created from `templates/app/` by `npm run new-app -- <name>`.

| Path | What it is |
|---|---|
| `app.config.cjs` | The app's name and personas |
| `playwright.config.ts` | `defineAppConfig({ root: __dirname })`: projects per layer and persona |
| `env/` | `settings.env` (committed run settings), `env.<env>.example` (templates; copy to `.env.<env>`, gitignored), `secrets.env.example` |
| `pages/appPages/` | Page objects (`LoginPage` implements the framework's `LoginForm`) |
| `pages/elements/`, `pages/locators/` | Element-API pages and their locator registries, created by `npm run locators:discover -- --url <path> --scaffold <Page> --dir <area>` |
| `fixtures/` | `ui.ts` and `api.ts` (one test base per layer), `envData.ts` (per-environment data accessors) |
| `helpers/` | App-specific logic: flows, API clients |
| `tests/auth.setup.ts` | Signs each persona in and saves the session |
| `tests/ui/`, `tests/api/` | One folder per test layer; add `tests/manuals/` for screen manuals |
| [`docs/nav-map.md`](docs/nav-map.md) | Nav map index; sub-maps and screen manuals in `docs/nav-map/` |
| `docs/coverage/`, `docs/test-plans/`, `docs/runs/` | Coverage records, test plans, run records |
| `docs/run-commands.md` | Verified copy-paste commands for every test, created by `npm run commands` |

## Rules

- This app imports the framework only as `@void-ts/web-automation/...` and NEVER imports another app.
- `tests/api/` NEVER imports page objects or `fixtures/ui.ts` and NEVER uses `page`/`app`.
- Every test run goes through this app's npm scripts (`npm run <script> -w apps/<name>`).
