/**
 * EXAMPLE API spec: no page objects, no browser UI, just the `request` fixture, which shares
 * the persona project's saved session (cookies) and baseURL. API is the cheapest layer that
 * proves a criterion; prefer it for "given this input, does the system store/return X".
 *
 * Set HEALTH_PATH in env/.env.<TEST_ENV> to an endpoint your app exposes (default "/").
 * Personas: any
 * Shared data changed: none
 */
import { info } from '@void.01/advanced-logger';
import { test, expect } from '../../fixtures/pageFixtures';

test('the app answers on its health endpoint @smoke', async ({ request }) => {
  const path = process.env.HEALTH_PATH || '/';
  const response = await request.get(path);
  info.result('Health check', { path, status: response.status() });
  expect(response.status(), `GET ${path}`).toBeLessThan(400);
});
