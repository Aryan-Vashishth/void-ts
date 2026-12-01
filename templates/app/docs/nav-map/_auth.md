# Nav map: authentication

How login works on this app: the login route (`LOGIN_PATH`), whether an OTP page follows
(`OTP_URL_PATTERN`), where the code arrives, and anything that varies per environment (an
extra SSO button, a consent banner). Login is handled by `tests/auth.setup.ts` through the
framework's login flow (`@void-ts/web-automation/auth/`) and this app's `pages/appPages/LoginPage.ts`;
specs do not touch it directly.

(fill in once captured)

#### flow: login
**Status:** unverified (example entry: replace with your app's real capture)
**Persona:** any
**Route:** `/login` (`LOGIN_PATH`)
**Preconditions:** a persona with credentials in `env/.env.<TEST_ENV>`
**Steps:**
1. Fill email: `getByLabel('Email')`
2. Fill password: `getByLabel('Password')`
3. Submit: `getByRole('button', { name: 'Sign in' })`
4. If the URL matches `OTP_URL_PATTERN`: fill the code `getByLabel('Verification code')`, then
   `getByRole('button', { name: 'Verify' })`
**Success signal:** the URL no longer matches `LOGIN_PATH` or `OTP_URL_PATTERN`
**Teardown:** none needed
**Used by:** `tests/auth.setup.ts`, `pages/appPages/LoginPage.ts`
**Notes:** Locators above are placeholders. If post-login routing depends on account config,
never assert on where login lands: land, then navigate explicitly to the route under test.
