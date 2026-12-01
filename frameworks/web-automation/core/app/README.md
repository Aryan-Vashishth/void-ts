# core/app/

The application under test, as the framework sees it. CommonJS so TypeScript, `.mjs` scripts and
the Playwright config all load it.

| File | What it is |
|---|---|
| `AppContext.cjs` | The current app (from `VOID_APP_ROOT` or the nearest `app.config.cjs`) and every path inside it. The ONLY code that knows an app's layout. |
| `environment.cjs` | `TEST_ENV` resolution and the app's env files (`env/settings.env`, `env/.env.<env>`, `env/secrets.env`); run knobs; OTP mode |
| `personas.cjs` | Which of the app's personas can run (credentials set, or a saved ad-hoc session) |

Rule: NEVER build an app path anywhere else; add a getter to `AppContext` instead.
