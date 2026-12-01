# Nav map: authentication

SauceDemo's accounts are public demo accounts, printed on its own sign-in page, so the app
declares no personas (app.config.cjs) and there is no `setup` project or saved session. Specs
sign in through the `sign-in` flow in [`shop.md`](shop.md), with the account from
`env/.env.<TEST_ENV>` (`SAUCE_STANDARD_USER`, `SAUCE_PASSWORD`).
