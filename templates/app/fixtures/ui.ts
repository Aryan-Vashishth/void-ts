import { uiTest } from '@void-ts/web-automation/fixtures/ui';
import { HomePage } from '../pages/appPages/HomePage';

/**
 * The UI layer's test for this app (tests/ui/, tests/manuals/): the framework's UI base (`page`,
 * the element API's `app`, logger tagging) plus this app's page objects.
 *
 * Add one entry per page object that operates on the test's own `page`. A page object that wraps
 * a popup or a second tab can't be a fixture (it doesn't exist until the flow opens it):
 * instantiate it in the spec from the Page that flow returns.
 */
type Pages = {
  homePage: HomePage;
};

export const test = uiTest.extend<Pages>({
  homePage: async ({ page }, use) => {
    await use(new HomePage(page));
  },
});

export { expect } from '@void-ts/web-automation/fixtures/ui';
