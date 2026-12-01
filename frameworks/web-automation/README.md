# @void-ts/web-automation

The framework every application under test uses: the element API, the locator registry, the
runtime, layer fixtures, login, screen manuals, and the `void` command-line tools. It knows
nothing about any one app. Each app is its own package under `apps/` and imports this one by
name (`@void-ts/web-automation/...`).

| Folder | What it is |
|---|---|
| [`core/`](core/README.md) | The engine: elements, actions, locators, runtime, the app context, named errors |
| [`config/`](config/README.md) | `defineAppConfig()` and test layers: every app's Playwright config |
| [`fixtures/`](fixtures/README.md) | Test bases per layer (`ui.ts`, `api.ts`) and `requireEnv` |
| [`auth/`](auth/README.md) | The shared login flow (sessions, OTP) behind the `LoginForm` interface |
| [`pages/`](pages/README.md) | `BasePage`, the base class of page objects |
| [`utils/`](utils/README.md) | Helpers: waits, timeouts, test data, screen manuals, run commands, scaffolding |
| [`scripts/`](scripts/README.md) | The tools behind `void <command>`, the run recorder, the pre-PR check |
| [`bin/`](bin/README.md) | `void`, the command apps call |
| [`tests/`](tests/README.md) | The framework's own unit and type tests |

## Rules

- The framework NEVER imports an app or the template. `core/` NEVER imports another folder of
  the framework. Enforced by `tests/unit/architecture.spec.ts`.
- Every framework change ships with unit tests and passes `npm run test:unit` (repository root).
- Decisions: [`docs/decisions/`](../../docs/decisions/README.md). Architecture:
  [`ARCHITECTURE.md`](../../ARCHITECTURE.md).
