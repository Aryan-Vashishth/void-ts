import { test as base } from '@void.01/advanced-logger/playwright';

/**
 * The base test of the API layer (tests/api/): the logger's per-test tagging and Playwright's
 * `request` fixture, which carries the persona project's saved session (cookies) and baseURL.
 * No page, no page objects, no element API: API projects never launch a browser
 * (docs/decisions/0017), and tests/unit/architecture.spec.ts fails an API spec that reaches for
 * the UI. An app's own fixtures/api.ts extends it with its API clients:
 *
 *   export const test = apiTest.extend<{ orders: OrdersApi }>({
 *     orders: async ({ request }, use) => use(new OrdersApi(request)),
 *   });
 */
export const apiTest = base;

export { expect } from '@playwright/test';
