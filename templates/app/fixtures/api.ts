import { apiTest } from '@void-ts/web-automation/fixtures/api';

/**
 * The API layer's test for this app (tests/api/): the framework's API base (`request` with the
 * persona's session and baseURL, logger tagging). No page and no page objects: API projects
 * never launch a browser.
 *
 * Add this app's API clients here as fixtures, one class per resource, so specs read as intent:
 *
 *   export const test = apiTest.extend<{ orders: OrdersApi }>({
 *     orders: async ({ request }, use) => use(new OrdersApi(request)),
 *   });
 */
export const test = apiTest;

export { expect } from '@void-ts/web-automation/fixtures/api';
