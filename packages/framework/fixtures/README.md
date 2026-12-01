# fixtures/

The test bases an app's own `fixtures/` extend, one per layer.

| File | Layer | Gives a test |
|---|---|---|
| `ui.ts` | ui, manuals | `page`, `app` (element API), logger tagging, blocked third-party hosts (`QA_BLOCK_HOSTS`) |
| `api.ts` | api | `request` (the persona's session and `baseURL`), logger tagging. No page. |
| `envData.ts` | any | `requireEnv(key)`: a per-environment value from the app's env file, no fallback |

Rules: API specs import only an `api.ts` base and NEVER use `page`, `app` or `context`. UI specs
NEVER import an `api.ts` base.
