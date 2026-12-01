# pages/

`BasePage.ts`: the base class of every app's page objects (`apps/<app>/pages/appPages/`). It
gives each page object `this.ui` (`PlaywrightHelper`), the only way page objects act on the
browser. It holds no post-action wait: each page object waits for its own condition.
