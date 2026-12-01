# helpers/

This app's own logic that specs share: flows (sequences of actions as values, e.g.
`class OrderFlows { static createOrder(...): Action[] }`) and API clients (one class per
resource, taking a `request`). Never locators (they live in `pages/`), never test data literals
(use `fixtures/envData.ts` or the framework's faker utils).
