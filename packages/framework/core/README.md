# core/

The engine of the element API. Imports nothing from the rest of the framework.

| Folder | What it is |
|---|---|
| [`app/`](app/README.md) | `AppContext` (where an app's files live), its environment and personas |
| [`elements/`](elements/README.md) | `definePage()`, `UIElement` and the capabilities: descriptions of screens |
| [`actions/`](actions/README.md) | Actions and queries: one class each, each performs or reads itself |
| [`locators/`](locators/README.md) | The locator registry, the value grammar, sync, discovery |
| [`runtime/`](runtime/README.md) | `VoidApp` (the `app` fixture) and `PlaywrightHelper` |
| `errors.ts` | `VoidError` and its subclasses |

Dependency direction: elements -> actions -> runtime -> locators. `elements/` NEVER imports
`runtime/`; `locators/` NEVER imports `runtime/` or `actions/`.
