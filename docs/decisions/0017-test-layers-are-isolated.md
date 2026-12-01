# 0017. Test layers are isolated

**Status:** Accepted (2026-12-01)

## Context
UI, API and documentation tests have different needs: a browser or not, page objects or API
clients, run on every change or only on request. In one undifferentiated `tests/` folder, an API
test can quietly open a page, and a slow UI dependency leaks into API runs.

## Decision
- Each layer is a folder under the app's `tests/`, with its own Playwright projects
  (`<layer>:<persona>`, or `<layer>` for an app without personas) and its own test base:

  | Layer | Folder | Test base | Browser | Runs |
  |---|---|---|---|---|
  | ui | `tests/ui/` | `fixtures/ui.ts` (page, `app`, page objects) | yes | `npm run test`, `test:ui` |
  | api | `tests/api/` | `fixtures/api.ts` (`request` only) | never | `npm run test`, `test:api` |
  | manuals | `tests/manuals/` | `fixtures/ui.ts` | yes | only `npm run manuals` (`QA_MANUALS=1`) |

- A layer registers only when its folder exists. `TestLayer` (`packages/framework/config/`)
  declares each layer once: folder, browser use, opt-in flag, npm script.
- API specs never import page objects, element pages, the UI test base or the framework's UI
  side, and never use the `page`, `app` or `context` fixtures. UI specs never import the API
  test base. API clients for seeding live in the app's `helpers/` and take a `request`.

Enforced by `packages/framework/tests/unit/architecture.spec.ts` (layer rules, per app).

## Consequences
`npm run test:api` never starts a browser. A new layer is one `TestLayer` entry and a folder.
