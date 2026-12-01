# core/elements/

Descriptions of screens. A page is a typed tree made with `definePage()`; each element comes
from a capability factory and allows only that capability's actions.

| File | What it is |
|---|---|
| `definePage.ts` | Declares a page; stamps each element with its page and path (its registry key) |
| `UIElement.ts` | Base of every element: identity, display text, `with()` arguments, `describedAs()` |
| `capabilities.ts` | `clickable`, `typeable`, `readOnly`, `checkable`, `selectable`, `dropdown`, `listable` |
| `roles.ts` | Locator roles: TRIGGER, INPUT, TEXT, LIST, OPTION |

Rules: elements describe, they NEVER execute (no import of `runtime/`). No execution policy
(waits, retries) on a capability. User guide: [`docs/element-api.md`](../../../../docs/element-api.md).
