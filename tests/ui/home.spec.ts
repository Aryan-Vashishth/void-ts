/**
 * EXAMPLE spec: the signed-in home page. Shows the shape every spec follows; replace it with
 * your app's first real feature area (one spec file per feature area, not per ticket).
 *
 * Nav-map flows: login, home
 * Personas: any (runs in every persona project; pin one with --project=<persona>)
 * Shared data changed: none
 */
import { info } from '@void.01/advanced-logger';
import { test, expect } from '../../fixtures/pageFixtures';

test.describe('Home', () => {
  test('a signed-in user lands on a page with main navigation @smoke', async ({ homePage }) => {
    await homePage.open();

    const links = await homePage.navLinkNames();
    info.verifying('main navigation has links', { count: links.length });
    // Non-empty first: an assertion over an empty list proves nothing.
    expect(links.length).toBeGreaterThan(0);
  });
});
