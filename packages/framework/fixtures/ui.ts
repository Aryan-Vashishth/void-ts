import { test as base } from '@void.01/advanced-logger/playwright';
import { VoidApp } from '../core/runtime/VoidApp';

/**
 * The base test of the UI layer (tests/ui/, tests/manuals/): a browser page, the element API
 * runtime (`app`) and the logger's per-test tagging, banners and log attachment. An app's own
 * fixtures/ui.ts extends it with its page objects:
 *
 *   export const test = uiTest.extend<{ homePage: HomePage }>({
 *     homePage: async ({ page }, use) => use(new HomePage(page)),
 *   });
 *
 * API specs never import this (docs/decisions/0017): they use fixtures/api.ts.
 */
export type UiFixtures = {
  /** Element API runtime for the test's page: app.run(EL.click()), app.read(EL.getText()), app.locate(EL). */
  app: VoidApp;
};

/**
 * Hosts whose requests are aborted for the whole browser context: third-party widgets (product
 * tours, chat bubbles, analytics) that overlay the page and intercept clicks. Comma-separated
 * regex sources in QA_BLOCK_HOSTS (the app's env file), e.g. QA_BLOCK_HOSTS=intercom,hotjar.
 */
function blockedHosts(): RegExp[] {
  return (process.env.QA_BLOCK_HOSTS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => new RegExp(s, 'i'));
}

export const uiTest = base.extend<UiFixtures>({
  context: async ({ context }, use) => {
    for (const host of blockedHosts()) await context.route(host, (route) => route.abort());
    await use(context);
  },
  app: async ({ page }, use) => {
    await use(new VoidApp(page));
  },
});

export { expect } from '@playwright/test';
