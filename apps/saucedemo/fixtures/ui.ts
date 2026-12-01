import { uiTest } from '@void-ts/web-automation/fixtures/ui';

/**
 * The UI layer's test for SauceDemo. Its screens are element-API pages (pages/elements/), used
 * through the framework's `app` fixture, so there are no page objects to add here yet.
 */
export const test = uiTest;

export { expect } from '@void-ts/web-automation/fixtures/ui';
