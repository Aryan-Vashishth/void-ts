# Nav map

The team's shared memory of how to navigate the app. Specs reference flows by name, not raw
selectors: when the app changes, fix the flow here and every spec using it keeps working.

Format and rules: `.claude/skills/qa-playwright/references/nav-map-template.md`.

Every flow carries a status:

- **`unverified`**: captured from the app but no passing test uses it yet. Usable, but
  treat it as a hypothesis.
- **`verified`**: a test using this flow has passed, citing the run record. Trustworthy.

Routes and selectors must be captured from the running app (`npm run codegen`, or
`saveAriaSnapshot` on one region), never guessed. This file grows large: grep for
`#### flow: <name>` and read only that section.

---

### Environment quirks

Environment-wide gotchas that affect many flows: an overlay or third-party widget that
intercepts clicks, a short session lifetime, a link that points at a different host on one
environment, a component library quirk. One `####` entry each, in this shape:

```markdown
#### <short name>
**Added:** <date>, <ticket>
**Affects:** <environments, personas, routes>
**Symptom:** <what a failing run shows>
**Fix:** <what the code does about it, and where>
**Used by:** <files that rely on the fix>
```

(none recorded yet)

### Auth

How login works on this app: the login route (`LOGIN_PATH`), whether an OTP page follows
(`OTP_URL_PATTERN`), where the code arrives, and anything that varies per environment (an
extra SSO button, a consent banner). Login is handled by `tests/auth.setup.ts` through
`utils/auth/login.ts` and `pages/appPages/LoginPage.ts`; specs do not touch it directly.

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

---

### API endpoints

Most coverage should live here. Record endpoints as they get used. Get real paths from the
network panel of a codegen session or from the dev team; do not infer them from route names.

| Purpose | Method | Path | Auth | Notes |
|---|---|---|---|---|
| | | | | |
