import { test as base } from '@void.01/advanced-logger/playwright';
import { HomePage } from '../pages/appPages/HomePage';
import { VoidApp } from '../core/runtime/VoidApp';

/**
 * Fixture wiring for the page objects in pages/appPages/. Built on the logger's `test` (its
 * auto fixture tags log lines with the test title, prints start/end banners and attaches the
 * log on failure), so specs get that from here and don't merge it in themselves.
 *
 * Add one entry per page object that operates on the test's own `page`. A page object that
 * wraps a popup or a second tab can't be a fixture (it doesn't exist until the flow opens
 * it): instantiate it in the spec from the Page that flow returns.
 */
type Pages = {
  homePage: HomePage;
  /** Element API runtime for the test's page: app.run(EL.click()), app.read(EL.getText()), app.locate(EL). */
  app: VoidApp;
};

/**
 * Hosts whose requests are aborted for the whole browser context: third-party widgets
 * (product tours, chat bubbles, analytics) that overlay the page and intercept clicks, and
 * that nothing under test depends on. Comma-separated regex sources in QA_BLOCK_HOSTS, e.g.
 * QA_BLOCK_HOSTS=intercom,hotjar. Empty by default.
 */
const BLOCKED_HOSTS = (process.env.QA_BLOCK_HOSTS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => new RegExp(s, 'i'));

export const test = base.extend<Pages>({
  context: async ({ context }, use) => {
    for (const host of BLOCKED_HOSTS) await context.route(host, (route) => route.abort());
    await use(context);
  },

  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
  app: async ({ page }, use) => {
    await use(new VoidApp(page));
  },
});

export { expect } from '@playwright/test';
